import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getAccessibleProjectIds, isTeamMember } from "@/lib/access";
import { query, queryOne, withTransaction, pgUuidArray } from "@/db";

const createProjectSchema = z.object({
  teamId: z.string().uuid("Valid team is required"),
  name: z.string().trim().min(2, "Project name must be at least 2 characters").max(120),
  description: z.string().trim().max(1000).default(""),
  status: z.enum(["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED"]).default("ACTIVE"),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().min(1, "End date is required"),
  managerId: z.string().uuid("Project manager is required"),
  memberIds: z.array(z.string().uuid()).default([]),
});

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const teamIdFilter = url.searchParams.get("teamId");
  const statusFilter = url.searchParams.get("status");

  const accessible = await getAccessibleProjectIds(user);
  if (Array.isArray(accessible) && accessible.length === 0) {
    return NextResponse.json({ projects: [] });
  }

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (accessible !== "ALL") {
    params.push(pgUuidArray(accessible));
    conditions.push(`p.id = ANY($${params.length}::uuid[])`);
  }
  if (teamIdFilter) {
    params.push(teamIdFilter);
    conditions.push(`p.team_id = $${params.length}`);
  }
  if (statusFilter) {
    params.push(statusFilter);
    conditions.push(`p.status = $${params.length}::project_status`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const res = await query<{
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
    managerColor: string;
    managerAvatarUrl: string;
    createdAt: Date;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    memberCount: number;
  }>(
    `SELECT
       p.id,
       p.team_id AS "teamId",
       tm.name AS "teamName",
       p.name,
       p.description,
       p.status,
       p.start_date AS "startDate",
       p.end_date AS "endDate",
       p.manager_id AS "managerId",
       m.name AS "managerName",
       m.avatar_color AS "managerColor",
       m.avatar_url AS "managerAvatarUrl",
       p.created_at AS "createdAt",
       count(DISTINCT tk.id)::int AS "totalTasks",
       count(DISTINCT tk.id) FILTER (WHERE tk.status = 'COMPLETED')::int AS "completedTasks",
       count(DISTINCT tk.id) FILTER (WHERE tk.status <> 'COMPLETED' AND tk.due_date IS NOT NULL AND tk.due_date < NOW())::int AS "overdueTasks",
       count(DISTINCT pm.user_id)::int AS "memberCount"
     FROM projects p
     INNER JOIN teams tm ON tm.id = p.team_id
     INNER JOIN users m ON m.id = p.manager_id
     LEFT JOIN tasks tk ON tk.project_id = p.id
     LEFT JOIN project_members pm ON pm.project_id = p.id
     ${whereClause}
     GROUP BY p.id, tm.name, m.name, m.avatar_color, m.avatar_url
     ORDER BY p.created_at DESC`,
    params
  );

  return NextResponse.json({
    projects: res.rows.map((p) => ({
      ...p,
      progress:
        p.totalTasks > 0 ? Math.round((p.completedTasks / p.totalTasks) * 100) : 0,
    })),
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasPermission(user.role, "projects:create")) {
    return NextResponse.json(
      { error: "Only Admins and Managers can create projects" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid project data" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const start = new Date(data.startDate);
  const end = new Date(data.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return NextResponse.json({ error: "Invalid project dates" }, { status: 400 });
  }
  if (end < start) {
    return NextResponse.json(
      { error: "End date must be on or after the start date" },
      { status: 400 }
    );
  }

  if (!(await isTeamMember(user, data.teamId))) {
    return NextResponse.json(
      { error: "You must belong to the selected team to create a project in it" },
      { status: 403 }
    );
  }

  const managerUser = await queryOne<{ id: string }>(
    `SELECT id FROM users WHERE id = $1 LIMIT 1`,
    [data.managerId]
  );
  if (!managerUser) {
    return NextResponse.json(
      { error: "Selected project manager not found" },
      { status: 404 }
    );
  }

  const uniqueMemberIds = Array.from(
    new Set([user.id, data.managerId, ...data.memberIds])
  );

  const project = await withTransaction(async (conn) => {
    const res = await conn.query<{ id: string; name: string }>(
      `INSERT INTO projects (team_id, name, description, status, start_date, end_date, manager_id, created_by_id)
       VALUES ($1, $2, $3, $4::project_status, $5, $6, $7, $8)
       RETURNING id, name`,
      [
        data.teamId,
        data.name,
        data.description,
        data.status,
        start,
        end,
        data.managerId,
        user.id,
      ]
    );
    const created = res.rows[0];

    for (const memberId of uniqueMemberIds) {
      await conn.query(
        `INSERT INTO project_members (project_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (project_id, user_id) DO NOTHING`,
        [created.id, memberId]
      );
      if (memberId !== user.id) {
        await conn.query(
          `INSERT INTO notifications (user_id, type, title, message, link)
           VALUES ($1, 'PROJECT_INVITATION', $2, $3, $4)`,
          [
            memberId,
            `Added to Project: ${created.name}`,
            `${user.name} added you to the project "${created.name}".`,
            `/projects/${created.id}`,
          ]
        );
      }
    }

    return created;
  });

  return NextResponse.json({ project }, { status: 201 });
}
