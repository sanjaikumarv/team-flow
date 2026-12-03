import { NextResponse } from "next/server";
import { z } from "zod";
import { queryOne, query } from "@/db";
import { hashPassword, createSessionToken, setSessionCookie } from "@/lib/auth";
import { UserRole } from "@/lib/rbac";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(128),
  role: z.enum(["ADMIN", "MANAGER", "MEMBER"]).optional(),
  jobTitle: z.string().trim().max(100).optional(),
});

const AVATAR_COLORS = [
  "#4f46e5",
  "#0284c7",
  "#059669",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#db2777",
];

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Invalid registration input",
        },
        { status: 400 },
      );
    }

    const { name, email, password, jobTitle } = parsed.data;

    const existing = await queryOne<{ id: string }>(
      `SELECT id FROM users WHERE email = $1 LIMIT 1`,
      [email],
    );
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 },
      );
    }

    const countRow = await queryOne<{ cnt: number }>(
      `SELECT count(*)::int AS cnt FROM users`,
    );
    const assignedRole: UserRole =
      parsed.data.role ?? (countRow && countRow.cnt === 0 ? "ADMIN" : "MEMBER");

    const passwordHash = await hashPassword(password);
    const avatarColor =
      AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

    const created = await queryOne<{
      id: string;
      name: string;
      email: string;
      role: UserRole;
      jobTitle: string;
      avatarColor: string;
      avatarUrl: string;
    }>(
      `INSERT INTO users (name, email, password_hash, role, job_title, avatar_color)
       VALUES ($1, $2, $3, $4::user_role, $5, $6)
       RETURNING id, name, email, role, job_title AS "jobTitle", avatar_color AS "avatarColor", avatar_url AS "avatarUrl"`,
      [name, email, passwordHash, assignedRole, jobTitle || "", avatarColor],
    );

    if (!created) {
      return NextResponse.json(
        { error: "Failed to create user" },
        { status: 500 },
      );
    }

    // Welcome notification
    await query(
      `INSERT INTO notifications (user_id, type, title, message, link)
       VALUES ($1, 'PROJECT_INVITATION', $2, $3, '/dashboard')`,
      [
        created.id,
        "Welcome to TeamFlow!",
        `Your ${created.role} account is ready. Explore your dashboard, teams, and projects.`,
      ],
    );

    const token = await createSessionToken({
      userId: created.id,
      role: created.role,
    });
    await setSessionCookie(token);

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json(
      { error: "Internal server error during registration" },
      { status: 500 },
    );
  }
}
