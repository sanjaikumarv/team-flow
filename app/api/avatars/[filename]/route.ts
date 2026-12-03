import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";

const AVATAR_DIR = path.join(process.cwd(), "storage", "avatars");

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const match = /^[a-f0-9-]+-\d+\.(png|jpg|gif|webp)$/i.exec(filename);
  if (!match) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ext = match[1].toLowerCase();
  const contentType = MIME_BY_EXT[ext] || "application/octet-stream";

  try {
    const data = await fs.readFile(path.join(AVATAR_DIR, filename));
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "Avatar not found" }, { status: 404 });
  }
}
