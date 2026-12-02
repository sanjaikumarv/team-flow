import { queryOne, query } from "@/db";
import { SessionUser } from "./auth";

export async function isTeamOwner(user: SessionUser, teamId: string): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  const row = await queryOne<{ ok: number }>(
    `SELECT 1 AS ok
     FROM teams t
     LEFT JOIN team_members tm ON tm.team_id = t.id AND tm.user_id = $2
     WHERE t.id = $1 AND (t.owner_id = $2 OR tm.team_role = 'OWNER')
     LIMIT 1`,
    [teamId, user.id]
  );
  return Boolean(row);
}

export async function isTeamMember(user: SessionUser, teamId: string): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  const row = await queryOne<{ ok: number }>(
    `SELECT 1 AS ok FROM team_members WHERE team_id = $1 AND user_id = $2 LIMIT 1`,
    [teamId, user.id]
  );
  return Boolean(row);
}

export async function getAccessibleProjectIds(user: SessionUser): Promise<string[] | "ALL"> {
  if (user.role === "ADMIN") return "ALL";
  const res = await query<{ id: string }>(
    `SELECT DISTINCT p.id
     FROM projects p
     LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $1
     LEFT JOIN team_members tm ON tm.team_id = p.team_id AND tm.user_id = $1
     WHERE p.manager_id = $1
        OR p.created_by_id = $1
        OR pm.user_id IS NOT NULL
        OR ($2 = 'MANAGER' AND tm.user_id IS NOT NULL)`,
    [user.id, user.role]
  );
  return res.rows.map((r) => r.id);
}

export async function canAccessProject(user: SessionUser, projectId: string): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  const row = await queryOne<{ ok: number }>(
    `SELECT 1 AS ok
     FROM projects p
     LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $2
     LEFT JOIN team_members tm ON tm.team_id = p.team_id AND tm.user_id = $2
     WHERE p.id = $1
       AND (
         p.manager_id = $2
         OR p.created_by_id = $2
         OR pm.user_id IS NOT NULL
         OR ($3 = 'MANAGER' AND tm.user_id IS NOT NULL)
       )
     LIMIT 1`,
    [projectId, user.id, user.role]
  );
  return Boolean(row);
}

export async function canManageProject(user: SessionUser, projectId: string): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  if (user.role === "MEMBER") return false;
  const row = await queryOne<{ ok: number }>(
    `SELECT 1 AS ok
     FROM projects p
     INNER JOIN teams t ON t.id = p.team_id
     LEFT JOIN team_members tm ON tm.team_id = t.id AND tm.user_id = $2
     WHERE p.id = $1
       AND (p.manager_id = $2 OR p.created_by_id = $2 OR t.owner_id = $2 OR tm.team_role = 'OWNER')
     LIMIT 1`,
    [projectId, user.id]
  );
  return Boolean(row);
}

export async function getTaskWithAccess(user: SessionUser, taskId: string) {
  const task = await queryOne<{
    id: string;
    projectId: string;
    title: string;
    description: string;
    priority: "LOW" | "MEDIUM" | "HIGH";
    status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
    dueDate: Date | null;
    assigneeId: string | null;
    createdById: string;
    updatedById: string;
    createdAt: Date;
    updatedAt: Date;
  }>(
    `SELECT id, project_id AS "projectId", title, description, priority, status,
            due_date AS "dueDate", assignee_id AS "assigneeId",
            created_by_id AS "createdById", updated_by_id AS "updatedById",
            created_at AS "createdAt", updated_at AS "updatedAt"
     FROM tasks WHERE id = $1 LIMIT 1`,
    [taskId]
  );
  if (!task) return null;
  const allowed = await canAccessProject(user, task.projectId);
  if (!allowed) return "FORBIDDEN" as const;
  return task;
}

export async function canEditTask(
  user: SessionUser,
  task: { projectId: string; assigneeId: string | null; createdById: string }
): Promise<boolean> {
  if (await canManageProject(user, task.projectId)) return true;
  return task.assigneeId === user.id || task.createdById === user.id;
}

export async function canDeleteTask(
  user: SessionUser,
  task: { projectId: string; createdById: string }
): Promise<boolean> {
  if (await canManageProject(user, task.projectId)) return true;
  return task.createdById === user.id;
}
