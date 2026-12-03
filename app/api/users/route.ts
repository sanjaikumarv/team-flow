import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { query } from "@/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await query(
    `SELECT id, name, email, role, job_title AS "jobTitle", avatar_color AS "avatarColor", avatar_url AS "avatarUrl", created_at AS "createdAt"
     FROM users
     ORDER BY name ASC`
  );

  return NextResponse.json({ users: res.rows });
}
