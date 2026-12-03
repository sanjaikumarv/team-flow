import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { queryOne } from "@/db";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  jobTitle: z.string().trim().max(100).default(""),
  bio: z.string().trim().max(500).default(""),
  avatarColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Invalid color hex")
    .default("#4f46e5"),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ user });
}

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid profile input" },
        { status: 400 }
      );
    }

    const { name, email, jobTitle, bio, avatarColor } = parsed.data;

    if (email !== user.email) {
      const taken = await queryOne<{ id: string }>(
        `SELECT id FROM users WHERE email = $1 AND id <> $2 LIMIT 1`,
        [email, user.id]
      );
      if (taken) {
        return NextResponse.json(
          { error: "That email is already used by another account" },
          { status: 409 }
        );
      }
    }

    const updated = await queryOne(
      `UPDATE users
       SET name = $1, email = $2, job_title = $3, bio = $4, avatar_color = $5, updated_at = NOW()
       WHERE id = $6
       RETURNING id, name, email, role, job_title AS "jobTitle", bio, avatar_color AS "avatarColor",
                 avatar_url AS "avatarUrl", created_at AS "createdAt", updated_at AS "updatedAt"`,
      [name, email, jobTitle, bio, avatarColor, user.id]
    );

    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error("Profile update error:", err);
    return NextResponse.json(
      { error: "Failed to update profile" },
      { status: 500 }
    );
  }
}
