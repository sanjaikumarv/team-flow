import { query, pgUuidArray } from "@/db";

export async function buildAnalyticsData(
  accessible: string[] | "ALL",
  projectIdFilter?: string | null
) {
  if (Array.isArray(accessible) && accessible.length === 0) {
    return {
      overview: {
        totalProjects: 0,
        totalTasks: 0,
        pendingTasks: 0,
        inProgressTasks: 0,
        completedTasks: 0,
        overdueTasks: 0,
        completionRate: 0,
        highPriorityTasks: 0,
        mediumPriorityTasks: 0,
        lowPriorityTasks: 0,
      },
      projectProgress: [],
      memberWorkload: [],
      overdueAndPending: [],
    };
  }

  let scopedIds: string[] | "ALL" = accessible;
  if (projectIdFilter) {
    if (accessible === "ALL") {
      scopedIds = [projectIdFilter];
    } else if (accessible.includes(projectIdFilter)) {
      scopedIds = [projectIdFilter];
    } else {
      scopedIds = [];
    }
  }

  if (Array.isArray(scopedIds) && scopedIds.length === 0) {
    return {
      overview: {
        totalProjects: 0,
        totalTasks: 0,
        pendingTasks: 0,
        inProgressTasks: 0,
        completedTasks: 0,
        overdueTasks: 0,
        completionRate: 0,
        highPriorityTasks: 0,
        mediumPriorityTasks: 0,
        lowPriorityTasks: 0,
      },
      projectProgress: [],
      memberWorkload: [],
      overdueAndPending: [],
    };
  }

  const pFilter = scopedIds === "ALL" ? "TRUE" : "p.id = ANY($1::uuid[])";
  const tFilter = scopedIds === "ALL" ? "TRUE" : "t.project_id = ANY($1::uuid[])";
  const params = scopedIds === "ALL" ? [] : [pgUuidArray(scopedIds)];

  const overviewRes = await query<{
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    overdueTasks: number;
    highPriorityTasks: number;
    mediumPriorityTasks: number;
    lowPriorityTasks: number;
  }>(
    `SELECT
       count(*)::int AS "totalTasks",
       count(*) FILTER (WHERE t.status = 'PENDING')::int AS "pendingTasks",
       count(*) FILTER (WHERE t.status = 'IN_PROGRESS')::int AS "inProgressTasks",
       count(*) FILTER (WHERE t.status = 'COMPLETED')::int AS "completedTasks",
       count(*) FILTER (WHERE t.status <> 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date < NOW())::int AS "overdueTasks",
       count(*) FILTER (WHERE t.priority = 'HIGH')::int AS "highPriorityTasks",
       count(*) FILTER (WHERE t.priority = 'MEDIUM')::int AS "mediumPriorityTasks",
       count(*) FILTER (WHERE t.priority = 'LOW')::int AS "lowPriorityTasks"
     FROM tasks t
     WHERE ${tFilter}`,
    params
  );

  const projectProgressRes = await query<{
    id: string;
    name: string;
    teamName: string;
    managerName: string;
    status: string;
    startDate: Date;
    endDate: Date;
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    overdueTasks: number;
  }>(
    `SELECT
       p.id,
       p.name,
       tm.name AS "teamName",
       m.name AS "managerName",
       p.status,
       p.start_date AS "startDate",
       p.end_date AS "endDate",
       count(t.id)::int AS "totalTasks",
       count(t.id) FILTER (WHERE t.status = 'PENDING')::int AS "pendingTasks",
       count(t.id) FILTER (WHERE t.status = 'IN_PROGRESS')::int AS "inProgressTasks",
       count(t.id) FILTER (WHERE t.status = 'COMPLETED')::int AS "completedTasks",
       count(t.id) FILTER (WHERE t.status <> 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date < NOW())::int AS "overdueTasks"
     FROM projects p
     INNER JOIN teams tm ON tm.id = p.team_id
     INNER JOIN users m ON m.id = p.manager_id
     LEFT JOIN tasks t ON t.project_id = p.id
     WHERE ${pFilter}
     GROUP BY p.id, tm.name, m.name
     ORDER BY p.name ASC`,
    params
  );

  const workloadRes = await query<{
    userId: string;
    name: string;
    email: string;
    role: string;
    avatarColor: string;
    avatarUrl: string;
    assignedTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    pendingTasks: number;
    overdueTasks: number;
  }>(
    `SELECT
       u.id AS "userId",
       u.name,
       u.email,
       u.role,
       u.avatar_color AS "avatarColor",
       u.avatar_url AS "avatarUrl",
       count(t.id)::int AS "assignedTasks",
       count(t.id) FILTER (WHERE t.status = 'COMPLETED')::int AS "completedTasks",
       count(t.id) FILTER (WHERE t.status = 'IN_PROGRESS')::int AS "inProgressTasks",
       count(t.id) FILTER (WHERE t.status = 'PENDING')::int AS "pendingTasks",
       count(t.id) FILTER (WHERE t.status <> 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date < NOW())::int AS "overdueTasks"
     FROM tasks t
     INNER JOIN users u ON u.id = t.assignee_id
     WHERE ${tFilter}
     GROUP BY u.id
     ORDER BY count(t.id) DESC, u.name ASC`,
    params
  );

  const overduePendingRes = await query(
    `SELECT
       t.id,
       t.title,
       t.status,
       t.priority,
       t.due_date AS "dueDate",
       p.id AS "projectId",
       p.name AS "projectName",
       a.name AS "assigneeName",
       (t.status <> 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date < NOW()) AS "isOverdue"
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     LEFT JOIN users a ON a.id = t.assignee_id
     WHERE ${tFilter} AND t.status <> 'COMPLETED'
     ORDER BY "isOverdue" DESC, t.due_date ASC NULLS LAST
     LIMIT 40`,
    params
  );

  const ov = overviewRes.rows[0] || {
    totalTasks: 0,
    pendingTasks: 0,
    inProgressTasks: 0,
    completedTasks: 0,
    overdueTasks: 0,
    highPriorityTasks: 0,
    mediumPriorityTasks: 0,
    lowPriorityTasks: 0,
  };
  const completionRate =
    ov.totalTasks > 0 ? Math.round((ov.completedTasks / ov.totalTasks) * 100) : 0;

  return {
    overview: {
      totalProjects: projectProgressRes.rows.length,
      ...ov,
      completionRate,
    },
    projectProgress: projectProgressRes.rows.map((p) => ({
      ...p,
      progress:
        p.totalTasks > 0 ? Math.round((p.completedTasks / p.totalTasks) * 100) : 0,
    })),
    memberWorkload: workloadRes.rows.map((m) => ({
      ...m,
      completionRate:
        m.assignedTasks > 0
          ? Math.round((m.completedTasks / m.assignedTasks) * 100)
          : 0,
    })),
    overdueAndPending: overduePendingRes.rows,
  };
}
