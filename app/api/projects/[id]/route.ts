import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { canAccessProject, canManageProject } from "@/lib/access";
import { query, queryOne } from "@/db";

const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).default(""),
  status: z.enum(["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED"]),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  managerId: z.string().uuid(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;

  if (!(await canAccessProject(user, id))) {
    return NextResponse.json(
      { error: "You do not have access to this project" },
      { status: 403 }
    );
  }

  const project = await queryOne<{
    id: string;
    teamId: string;
    teamName: string;
    name: string;
    description: string;
    status: string;
    startDate: Date;
    endDate: Date;
    managerId: string;
    managerName: string;
    managerEmail: string;
    createdById: string;
    createdByName: string;
    createdAt: Date;
    updatedAt: Date;
  }>(
    `SELECT p.id, p.team_id AS "teamId", tm.name AS "teamName", p.name, p.description, p.status,
            p.start_date AS "startDate", p.end_date AS "endDate",
            p.manager_id AS "managerId", m.name AS "managerName", m.email AS "managerEmail",
            p.created_by_id AS "createdById", cb.name AS "createdByName",
            p.created_at AS "createdAt", p.updated_at AS "updatedAt"
     FROM projects p
     INNER JOIN teams tm ON tm.id = p.team_id
     INNER JOIN users m ON m.id = p.manager_id
     INNER JOIN users cb ON cb.id = p.created_by_id
     WHERE p.id = $1 LIMIT 1`,
    [id]
  );

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const membersRes = await query(
    `SELECT u.id, u.name, u.email, u.role, u.job_title AS "jobTitle", u.avatar_color AS "avatarColor",
            u.avatar_url AS "avatarUrl", pm.added_at AS "addedAt"
     FROM project_members pm
     INNER JOIN users u ON u.id = pm.user_id
     WHERE pm.project_id = $1
     ORDER BY u.name ASC`,
    [id]
  );

  const teamMembersRes = await query(
    `SELECT u.id, u.name, u.email, u.role, u.avatar_color AS "avatarColor"
     FROM team_members tm
     INNER JOIN users u ON u.id = tm.user_id
     WHERE tm.team_id = $1
     ORDER BY u.name ASC`,
    [project.teamId]
  );

  const tasksRes = await query<{
    id: string;
    title: string;
    description: string;
    priority: string;
    status: string;
    dueDate: Date | null;
    assigneeId: string | null;
    assigneeName: string | null;
    assigneeColor: string | null;
    createdByName: string;
    updatedByName: string;
    updatedAt: Date;
    createdAt: Date;
  }>(
    `SELECT t.id, t.title, t.description, t.priority, t.status, t.due_date AS "dueDate",
            t.assignee_id AS "assigneeId", a.name AS "assigneeName", a.avatar_color AS "assigneeColor",
            cb.name AS "createdByName", ub.name AS "updatedByName",
            t.updated_at AS "updatedAt", t.created_at AS "createdAt"
     FROM tasks t
     LEFT JOIN users a ON a.id = t.assignee_id
     INNER JOIN users cb ON cb.id = t.created_by_id
     INNER JOIN users ub ON ub.id = t.updated_by_id
     WHERE t.project_id = $1
     ORDER BY t.updated_at DESC`,
    [id]
  );

  const totalTasks = tasksRes.rows.length;
  const completedTasks = tasksRes.rows.filter((t) => t.status === "COMPLETED").length;
  const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return NextResponse.json({
    project: {
      ...project,
      totalTasks,
      completedTasks,
      progress,
    },
    canManage: await canManageProject(user, id),
    members: membersRes.rows,
    teamMembers: teamMembersRes.rows,
    tasks: tasksRes.rows,
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;

  if (!(await canManageProject(user, id))) {
    return NextResponse.json(
      { error: "You do not have permission to edit this project" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const start = new Date(parsed.data.startDate);
  const end = new Date(parsed.data.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return NextResponse.json({ error: "Invalid start/end date range" }, { status: 400 });
  }

  const updated = await queryOne(
    `UPDATE projects
     SET name = $1, description = $2, status = $3::project_status,
         start_date = $4, end_date = $5, manager_id = $6, updated_at = NOW()
     WHERE id = $7
     RETURNING id, name, description, status, start_date AS "startDate", end_date AS "endDate", manager_id AS "managerId"`,
    [
      parsed.data.name,
      parsed.data.description,
      parsed.data.status,
      start,
      end,
      parsed.data.managerId,
      id,
    ]
  );

  if (!updated) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  await query(
    `INSERT INTO project_members (project_id, user_id)
     VALUES ($1, $2) ON CONFLICT (project_id, user_id) DO NOTHING`,
    [id, parsed.data.managerId]
  );

  return NextResponse.json({ project: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;

  if (!(await canManageProject(user, id))) {
    return NextResponse.json(
      { error: "You do not have permission to delete this project" },
      { status: 403 }
    );
  }

  const deleted = await queryOne<{ id: string }>(
    `DELETE FROM projects WHERE id = $1 RETURNING id`,
    [id]
  );
  if (!deleted) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
