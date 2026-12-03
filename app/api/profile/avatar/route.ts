import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { getSessionUser } from "@/lib/auth";
import { queryOne } from "@/db";

const AVATAR_DIR = path.join(process.cwd(), "storage", "avatars");

function detectImageType(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  // GIF: GIF87a / GIF89a
  const header6 = buf.subarray(0, 6).toString("ascii");
  if (header6 === "GIF87a" || header6 === "GIF89a") {
    return { ext: "gif", mime: "image/gif" };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }

  return null;
}

async function removePreviousAvatarFile(avatarUrl: string) {
  const prefix = "/api/avatars/";
  if (!avatarUrl.startsWith(prefix)) return;
  const oldName = avatarUrl.slice(prefix.length);
  if (!/^[a-f0-9-]+-\d+\.(png|jpg|gif|webp)$/i.test(oldName)) return;
  try {
    await fs.unlink(path.join(AVATAR_DIR, oldName));
  } catch {
    // ignore missing file
  }
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select an image file to upload" },
        { status: 400 },
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "Uploaded file is empty" },
        { status: 400 },
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const detected = detectImageType(buf);
    if (!detected) {
      return NextResponse.json(
        {
          error:
            "Unsupported image format. Please upload PNG, JPG, WebP, or GIF.",
        },
        { status: 400 },
      );
    }

    await fs.mkdir(AVATAR_DIR, { recursive: true });
    const filename = `${user.id}-${Date.now()}.${detected.ext}`;
    await fs.writeFile(path.join(AVATAR_DIR, filename), buf);

    const avatarUrl = `/api/avatars/${filename}`;
    const updated = await queryOne(
      `UPDATE users
       SET avatar_url = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, name, email, role, job_title AS "jobTitle", bio,
                 avatar_color AS "avatarColor", avatar_url AS "avatarUrl",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [avatarUrl, user.id],
    );

    await removePreviousAvatarFile(user.avatarUrl);

    return NextResponse.json({ user: updated, avatarUrl });
  } catch (err) {
    console.error("Avatar upload error:", err);
    return NextResponse.json(
      { error: "Failed to upload profile image" },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await removePreviousAvatarFile(user.avatarUrl);

    const updated = await queryOne(
      `UPDATE users
       SET avatar_url = '', updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, email, role, job_title AS "jobTitle", bio,
                 avatar_color AS "avatarColor", avatar_url AS "avatarUrl",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [user.id],
    );

    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error("Avatar delete error:", err);
    return NextResponse.json(
      { error: "Failed to remove profile image" },
      { status: 500 },
    );
  }
}
