import { NextResponse } from "next/server";
import { z } from "zod";
import { queryOne } from "@/db";
import {
  verifyPassword,
  createSessionToken,
  setSessionCookie,
} from "@/lib/auth";
import { UserRole } from "@/lib/rbac";

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid credentials" },
        { status: 400 },
      );
    }

    const { email, password } = parsed.data;

    const user = await queryOne<{
      id: string;
      name: string;
      email: string;
      passwordHash: string;
      role: UserRole;
      jobTitle: string;
      bio: string;
      avatarColor: string;
      avatarUrl: string;
    }>(
      `SELECT id, name, email, password_hash AS "passwordHash", role,
              job_title AS "jobTitle", bio, avatar_color AS "avatarColor", avatar_url AS "avatarUrl"
       FROM users WHERE email = $1 LIMIT 1`,
      [email],
    );

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 },
      );
    }

    const token = await createSessionToken({
      userId: user.id,
      role: user.role,
    });
    await setSessionCookie(token);

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        jobTitle: user.jobTitle,
        bio: user.bio,
        avatarColor: user.avatarColor,
        avatarUrl: user.avatarUrl,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Internal server error during login" },
      { status: 500 },
    );
  }
}
