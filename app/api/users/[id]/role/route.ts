import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { queryOne } from "@/db";

const roleSchema = z.object({
  role: z.enum(["ADMIN", "MANAGER", "MEMBER"]),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasPermission(user.role, "users:manage")) {
    return NextResponse.json(
      { error: "Only Admins can manage user roles" },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await req.json();
  const parsed = roleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  }

  if (id === user.id && parsed.data.role !== "ADMIN") {
    return NextResponse.json(
      { error: "You cannot demote your own active Admin account" },
      { status: 400 }
    );
  }

  const updated = await queryOne(
    `UPDATE users SET role = $1::user_role, updated_at = NOW()
     WHERE id = $2
     RETURNING id, name, email, role, job_title AS "jobTitle", avatar_color AS "avatarColor", avatar_url AS "avatarUrl"`,
    [parsed.data.role, id]
  );

  if (!updated) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({ user: updated });
}
