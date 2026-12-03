import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getAccessibleProjectIds } from "@/lib/access";
import { syncTaskRemindersForUser } from "@/lib/reminders";
import { query, pgUuidArray } from "@/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Trigger idempotent due-soon & overdue reminders
  await syncTaskRemindersForUser(user.id);

  const accessible = await getAccessibleProjectIds(user);

  if (Array.isArray(accessible) && accessible.length === 0) {
    return NextResponse.json({
      stats: {
        totalProjects: 0,
        totalTasks: 0,
        pendingTasks: 0,
        inProgressTasks: 0,
        completedTasks: 0,
        overdueTasks: 0,
        completionRate: 0,
      },
      recentProjects: [],
      recentTasks: [],
    });
  }

  const projectFilter =
    accessible === "ALL" ? "TRUE" : "p.id = ANY($1::uuid[])";
  const taskFilter =
    accessible === "ALL" ? "TRUE" : "t.project_id = ANY($1::uuid[])";
  const params = accessible === "ALL" ? [] : [pgUuidArray(accessible)];

  const projectCountRes = await query<{ totalProjects: number }>(
    `SELECT count(*)::int AS "totalProjects" FROM projects p WHERE ${projectFilter}`,
    params
  );

  const taskStatsRes = await query<{
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    overdueTasks: number;
  }>(
    `SELECT
       count(*)::int AS "totalTasks",
       count(*) FILTER (WHERE t.status = 'PENDING')::int AS "pendingTasks",
       count(*) FILTER (WHERE t.status = 'IN_PROGRESS')::int AS "inProgressTasks",
       count(*) FILTER (WHERE t.status = 'COMPLETED')::int AS "completedTasks",
       count(*) FILTER (WHERE t.status <> 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date < NOW())::int AS "overdueTasks"
     FROM tasks t
     WHERE ${taskFilter}`,
    params
  );

  const recentProjectsRes = await query<{
    id: string;
    name: string;
    status: string;
    teamName: string;
    managerName: string;
    startDate: Date;
    endDate: Date;
    totalTasks: number;
    completedTasks: number;
    createdAt: Date;
  }>(
    `SELECT
       p.id,
       p.name,
       p.status,
       tm.name AS "teamName",
       m.name AS "managerName",
       p.start_date AS "startDate",
       p.end_date AS "endDate",
       p.created_at AS "createdAt",
       count(t.id)::int AS "totalTasks",
       count(t.id) FILTER (WHERE t.status = 'COMPLETED')::int AS "completedTasks"
     FROM projects p
     INNER JOIN teams tm ON tm.id = p.team_id
     INNER JOIN users m ON m.id = p.manager_id
     LEFT JOIN tasks t ON t.project_id = p.id
     WHERE ${projectFilter}
     GROUP BY p.id, tm.name, m.name
     ORDER BY p.created_at DESC
     LIMIT 5`,
    params
  );

  const recentTasksRes = await query(
    `SELECT
       t.id,
       t.title,
       t.status,
       t.priority,
       t.due_date AS "dueDate",
       t.updated_at AS "updatedAt",
       p.id AS "projectId",
       p.name AS "projectName",
       a.name AS "assigneeName",
       a.avatar_color AS "assigneeColor",
       a.avatar_url AS "assigneeAvatarUrl",
       u.name AS "updatedByName"
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     LEFT JOIN users a ON a.id = t.assignee_id
     INNER JOIN users u ON u.id = t.updated_by_id
     WHERE ${taskFilter}
     ORDER BY t.updated_at DESC
     LIMIT 8`,
    params
  );

  const ts = taskStatsRes.rows[0] || {
    totalTasks: 0,
    pendingTasks: 0,
    inProgressTasks: 0,
    completedTasks: 0,
    overdueTasks: 0,
  };
  const completionRate =
    ts.totalTasks > 0 ? Math.round((ts.completedTasks / ts.totalTasks) * 100) : 0;

  return NextResponse.json({
    stats: {
      totalProjects: projectCountRes.rows[0]?.totalProjects ?? 0,
      ...ts,
      completionRate,
    },
    recentProjects: recentProjectsRes.rows.map((p) => ({
      ...p,
      progress:
        p.totalTasks > 0 ? Math.round((p.completedTasks / p.totalTasks) * 100) : 0,
    })),
    recentTasks: recentTasksRes.rows,
  });
}
