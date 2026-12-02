import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { canManageProject } from "@/lib/access";
import { query, queryOne } from "@/db";

const addMemberSchema = z.object({
  userId: z.string().uuid("Valid userId is required"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: projectId } = await context.params;

  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      { error: "You do not have permission to manage project members" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = addMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const project = await queryOne<{ id: string; name: string }>(
    `SELECT id, name FROM projects WHERE id = $1 LIMIT 1`,
    [projectId]
  );
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const targetUser = await queryOne<{ id: string }>(
    `SELECT id FROM users WHERE id = $1 LIMIT 1`,
    [parsed.data.userId]
  );
  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  await query(
    `INSERT INTO project_members (project_id, user_id)
     VALUES ($1, $2) ON CONFLICT (project_id, user_id) DO NOTHING`,
    [projectId, targetUser.id]
  );

  if (targetUser.id !== user.id) {
    await query(
      `INSERT INTO notifications (user_id, type, title, message, link)
       VALUES ($1, 'PROJECT_INVITATION', $2, $3, $4)`,
      [
        targetUser.id,
        `Project Invitation: ${project.name}`,
        `${user.name} added you to the project "${project.name}".`,
        `/projects/${projectId}`,
      ]
    );
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
