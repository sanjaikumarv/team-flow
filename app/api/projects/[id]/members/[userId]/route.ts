import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canManageProject } from "@/lib/access";
import { query, queryOne } from "@/db";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string; userId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: projectId, userId } = await context.params;

  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      { error: "You do not have permission to remove project members" },
      { status: 403 }
    );
  }

  const project = await queryOne<{ managerId: string }>(
    `SELECT manager_id AS "managerId" FROM projects WHERE id = $1 LIMIT 1`,
    [projectId]
  );
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  if (project.managerId === userId) {
    return NextResponse.json(
      { error: "Cannot remove the assigned project manager" },
      { status: 400 }
    );
  }

  await query(
    `DELETE FROM project_members WHERE project_id = $1 AND user_id = $2`,
    [projectId, userId]
  );

  return NextResponse.json({ ok: true });
}
