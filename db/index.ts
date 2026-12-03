import { PgPool, PgConnection, QueryResult } from "./pg-client";
import { initializeSchemaAndRoles } from "./schema";

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://teamflow:teamflow_password@localhost:5433/teamflow";

const globalForDb = globalThis as unknown as {
  teamflowPool?: PgPool;
  teamflowSchemaPromise?: Promise<void>;
};

export const pool = globalForDb.teamflowPool ?? new PgPool(connectionString);
if (process.env.NODE_ENV !== "production") {
  globalForDb.teamflowPool = pool;
}

export async function ensureSchema(): Promise<void> {
  if (!globalForDb.teamflowSchemaPromise) {
    globalForDb.teamflowSchemaPromise = initializeSchemaAndRoles(
      (sql, params) => pool.query(sql, params),
    ).catch((err) => {
      globalForDb.teamflowSchemaPromise = undefined;
      throw err;
    });
  }
  return globalForDb.teamflowSchemaPromise;
}

export async function query<T = Record<string, unknown>>(
  sql: string,
  params?: unknown[],
): Promise<QueryResult<T>> {
  await ensureSchema();
  return pool.query<T>(sql, params);
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  params?: unknown[],
): Promise<T | null> {
  const res = await query<T>(sql, params);
  return res.rows[0] ?? null;
}

export async function withTransaction<R>(
  fn: (conn: PgConnection) => Promise<R>,
): Promise<R> {
  await ensureSchema();
  return pool.withTransaction(fn);
}

export function pgUuidArray(ids: string[]): string {
  return `{${ids.join(",")}}`;
}
