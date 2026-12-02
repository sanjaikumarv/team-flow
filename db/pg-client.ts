import net from "node:net";
import crypto from "node:crypto";
import { parse as pgParse, serialize, DatabaseError } from "pg-protocol";
import types from "pg-types";

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
  command: string;
}

interface ParsedDbUrl {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

function parseDatabaseUrl(url: string): ParsedDbUrl {
  const u = new URL(url);
  return {
    host: u.hostname || "localhost",
    port: u.port ? parseInt(u.port, 10) : 5432,
    user: decodeURIComponent(u.username || "postgres"),
    password: decodeURIComponent(u.password || ""),
    database: decodeURIComponent(u.pathname.replace(/^\//, "") || "postgres"),
  };
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function sha256(data: Buffer): Buffer {
  return crypto.createHash("sha256").update(data).digest();
}

function xorBuffers(a: Buffer, b: Buffer): Buffer {
  const res = Buffer.allocUnsafe(a.length);
  for (let i = 0; i < a.length; i++) {
    res[i] = a[i] ^ b[i];
  }
  return res;
}

function parseScramAttributes(msg: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const part of msg.split(",")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      attrs[part.slice(0, idx)] = part.slice(idx + 1);
    }
  }
  return attrs;
}

function encodePgParam(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "number" || typeof val === "bigint") return String(val);
  if (Array.isArray(val)) {
    // Support PostgreSQL array literal or JSON? Keep JSON if objects, array literal if needed via helper
    return JSON.stringify(val);
  }
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export class PgConnection {
  private socket: net.Socket;
  private closed = false;
  private onMessageQueue: Array<(msg: Record<string, unknown>) => void> = [];
  private currentError: Error | null = null;

  private constructor(socket: net.Socket) {
    this.socket = socket;
    pgParse(this.socket, (msg) => {
      const handler = this.onMessageQueue[0];
      if (handler) {
        handler(msg as unknown as Record<string, unknown>);
      }
    }).catch((err) => {
      this.currentError = err as Error;
      this.destroy();
    });
    this.socket.on("error", (err) => {
      this.currentError = err;
      this.closed = true;
    });
    this.socket.on("close", () => {
      this.closed = true;
    });
  }

  get isClosed() {
    return this.closed || this.socket.destroyed;
  }

  static async connect(config: ParsedDbUrl): Promise<PgConnection> {
    const socket = await new Promise<net.Socket>((resolve, reject) => {
      const s = net.createConnection({ host: config.host, port: config.port });
      const onError = (err: Error) => {
        s.destroy();
        reject(err);
      };
      s.once("error", onError);
      s.once("connect", () => {
        s.off("error", onError);
        resolve(s);
      });
    });

    const conn = new PgConnection(socket);
    await conn.authenticate(config);
    return conn;
  }

  private async authenticate(config: ParsedDbUrl): Promise<void> {
    let clientNonce = "";
    let clientFirstBare = "";
    let serverSignatureB64 = "";

    return new Promise((resolve, reject) => {
      const cleanup = () => {
        this.onMessageQueue.shift();
      };

      this.onMessageQueue.push((msg) => {
        try {
          if (msg.name === "error") {
            cleanup();
            reject(
              msg instanceof DatabaseError
                ? msg
                : new Error(String(msg.message || "Auth error"))
            );
            return;
          }

          if (msg.name === "authenticationOk") {
            return;
          }

          if (msg.name === "authenticationCleartextPassword") {
            this.socket.write(serialize.password(config.password));
            return;
          }

          if (msg.name === "authenticationMD5Password") {
            const inner = crypto
              .createHash("md5")
              .update(config.password + config.user)
              .digest("hex");
            const outer = crypto
              .createHash("md5")
              .update(
                Buffer.concat([Buffer.from(inner, "utf8"), msg.salt as Buffer])
              )
              .digest("hex");
            this.socket.write(serialize.password("md5" + outer));
            return;
          }

          if (msg.name === "authenticationSASL") {
            const mechanisms = (msg.mechanisms as string[]) || [];
            if (!mechanisms.includes("SCRAM-SHA-256")) {
              cleanup();
              reject(new Error(`Unsupported SASL mechanisms: ${mechanisms.join(", ")}`));
              return;
            }
            clientNonce = crypto.randomBytes(18).toString("base64");
            clientFirstBare = `n=,r=${clientNonce}`;
            const clientFirst = `n,,${clientFirstBare}`;
            this.socket.write(
              serialize.sendSASLInitialResponseMessage("SCRAM-SHA-256", clientFirst)
            );
            return;
          }

          if (msg.name === "authenticationSASLContinue") {
            const serverFirst = msg.data as string;
            const attrs = parseScramAttributes(serverFirst);
            const serverNonce = attrs.r;
            const salt = Buffer.from(attrs.s, "base64");
            const iterations = parseInt(attrs.i, 10);

            if (!serverNonce || !serverNonce.startsWith(clientNonce)) {
              cleanup();
              reject(new Error("SCRAM server nonce mismatch"));
              return;
            }

            const saltedPassword = crypto.pbkdf2Sync(
              config.password,
              salt,
              iterations,
              32,
              "sha256"
            );
            const clientKey = hmacSha256(saltedPassword, "Client Key");
            const storedKey = sha256(clientKey);
            const clientFinalWithoutProof = `c=biws,r=${serverNonce}`;
            const authMessage = `${clientFirstBare},${serverFirst},${clientFinalWithoutProof}`;
            const clientSignature = hmacSha256(storedKey, authMessage);
            const clientProof = xorBuffers(clientKey, clientSignature).toString("base64");

            const serverKey = hmacSha256(saltedPassword, "Server Key");
            serverSignatureB64 = hmacSha256(serverKey, authMessage).toString("base64");

            const clientFinal = `${clientFinalWithoutProof},p=${clientProof}`;
            this.socket.write(serialize.sendSCRAMClientFinalMessage(clientFinal));
            return;
          }

          if (msg.name === "authenticationSASLFinal") {
            const attrs = parseScramAttributes(msg.data as string);
            if (attrs.v !== serverSignatureB64) {
              cleanup();
              reject(new Error("SCRAM server signature verification failed"));
              return;
            }
            return;
          }

          if (msg.name === "readyForQuery") {
            cleanup();
            resolve();
          }
        } catch (err) {
          cleanup();
          reject(err);
        }
      });

      this.socket.write(
        serialize.startup({
          user: config.user,
          database: config.database,
          client_encoding: "UTF8",
        })
      );
    });
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    if (this.isClosed) {
      throw this.currentError || new Error("PostgreSQL connection closed");
    }

    return new Promise<QueryResult<T>>((resolve, reject) => {
      let fields: Array<{ name: string; dataTypeID: number; format: "text" | "binary" }> = [];
      const rows: T[] = [];
      let command = "";
      let rowCount = 0;
      let queryError: Error | null = null;

      const onMsg = (msg: Record<string, unknown>) => {
        if (msg.name === "error") {
          queryError =
            msg instanceof DatabaseError
              ? msg
              : new Error(String(msg.message || "Query error"));
          return;
        }
        if (msg.name === "rowDescription") {
          fields = msg.fields as Array<{
            name: string;
            dataTypeID: number;
            format: "text" | "binary";
          }>;
          return;
        }
        if (msg.name === "dataRow") {
          const rowFields = msg.fields as Array<string | null | undefined>;
          const obj: Record<string, unknown> = {};
          for (let i = 0; i < fields.length; i++) {
            const f = fields[i];
            const raw = rowFields[i];
            if (raw === null || raw === undefined) {
              obj[f.name] = null;
            } else {
              const parser = types.getTypeParser(f.dataTypeID, f.format);
              obj[f.name] = parser(raw);
            }
          }
          rows.push(obj as T);
          return;
        }
        if (msg.name === "commandComplete") {
          command = String(msg.text || "");
          const parts = command.trim().split(" ");
          const last = parts[parts.length - 1];
          const parsedCount = Number(last);
          if (!Number.isNaN(parsedCount)) {
            rowCount = parsedCount;
          } else {
            rowCount = rows.length;
          }
          return;
        }
        if (msg.name === "readyForQuery") {
          this.onMessageQueue.shift();
          if (queryError) {
            reject(queryError);
          } else {
            resolve({
              rows,
              rowCount: rows.length > 0 ? rows.length : rowCount,
              command,
            });
          }
        }
      };

      this.onMessageQueue.push(onMsg);

      if (!params || params.length === 0) {
        this.socket.write(serialize.query(sql));
      } else {
        const mapped = params.map(encodePgParam);
        const packet = Buffer.concat([
          serialize.parse({ text: sql }),
          serialize.bind({ values: mapped }),
          serialize.describe({ type: "P" }),
          serialize.execute({}),
          serialize.sync(),
        ]);
        this.socket.write(packet);
      }
    });
  }

  destroy() {
    this.closed = true;
    if (!this.socket.destroyed) {
      try {
        this.socket.write(serialize.end());
      } catch {
        // ignore
      }
      this.socket.destroy();
    }
  }
}

export class PgPool {
  private config: ParsedDbUrl;
  private max: number;
  private idle: PgConnection[] = [];
  private activeCount = 0;
  private waiters: Array<(conn: PgConnection) => void> = [];

  constructor(databaseUrl: string, max = 12) {
    this.config = parseDatabaseUrl(databaseUrl);
    this.max = max;
  }

  async acquire(): Promise<PgConnection> {
    while (this.idle.length > 0) {
      const conn = this.idle.pop()!;
      if (!conn.isClosed) {
        return conn;
      }
      this.activeCount = Math.max(0, this.activeCount - 1);
    }

    if (this.activeCount < this.max) {
      this.activeCount++;
      try {
        return await PgConnection.connect(this.config);
      } catch (err) {
        this.activeCount = Math.max(0, this.activeCount - 1);
        throw err;
      }
    }

    return new Promise<PgConnection>((resolve) => {
      this.waiters.push(resolve);
    });
  }

  release(conn: PgConnection) {
    if (conn.isClosed) {
      this.activeCount = Math.max(0, this.activeCount - 1);
      if (this.waiters.length > 0) {
        const next = this.waiters.shift()!;
        this.acquire().then(next).catch(() => {});
      }
      return;
    }

    if (this.waiters.length > 0) {
      const next = this.waiters.shift()!;
      next(conn);
      return;
    }

    this.idle.push(conn);
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    const conn = await this.acquire();
    try {
      return await conn.query<T>(sql, params);
    } catch (err) {
      if (conn.isClosed) {
        conn.destroy();
      }
      throw err;
    } finally {
      this.release(conn);
    }
  }

  async withTransaction<R>(fn: (conn: PgConnection) => Promise<R>): Promise<R> {
    const conn = await this.acquire();
    try {
      await conn.query("BEGIN");
      const result = await fn(conn);
      await conn.query("COMMIT");
      return result;
    } catch (err) {
      try {
        if (!conn.isClosed) {
          await conn.query("ROLLBACK");
        }
      } catch {
        // ignore rollback failure
      }
      throw err;
    } finally {
      this.release(conn);
    }
  }
}
