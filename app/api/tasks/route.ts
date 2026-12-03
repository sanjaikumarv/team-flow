import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import {
  canAccessProject,
  canManageProject,
  getAccessibleProjectIds,
} from "@/lib/access";
import { query, queryOne, withTransaction, pgUuidArray } from "@/db";

const createTaskSchema = z.object({
  projectId: z.string().uuid("Valid project is required"),
  title: z.string().trim().min(2, "Task title must be at least 2 characters").max(160),
  description: z.string().trim().max(2000).default(""),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED"]).default("PENDING"),
  dueDate: z.string().nullable().optional(),
  assigneeId: z.string().uuid().nullable().optional(),
});

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const accessible = await getAccessibleProjectIds(user);
  if (Array.isArray(accessible) && accessible.length === 0) {
    return NextResponse.json({ tasks: [] });
  }

  const url = new URL(req.url);
  const search = url.searchParams.get("search")?.trim() || "";
  const status = url.searchParams.get("status") || "";
  const priority = url.searchParams.get("priority") || "";
  const projectId = url.searchParams.get("projectId") || "";
  const assignedToMe = url.searchParams.get("assignedToMe") === "true";
  const dueFilter = url.searchParams.get("dueFilter") || "";
  const sortBy = url.searchParams.get("sortBy") || "updatedAt";
  const sortDir = url.searchParams.get("sortDir") === "asc" ? "ASC" : "DESC";

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (accessible !== "ALL") {
    params.push(pgUuidArray(accessible));
    conditions.push(`t.project_id = ANY($${params.length}::uuid[])`);
  }
  if (projectId) {
    params.push(projectId);
    conditions.push(`t.project_id = $${params.length}`);
  }
  if (status && ["PENDING", "IN_PROGRESS", "COMPLETED"].includes(status)) {
    params.push(status);
    conditions.push(`t.status = $${params.length}::task_status`);
  }
  if (priority && ["LOW", "MEDIUM", "HIGH"].includes(priority)) {
    params.push(priority);
    conditions.push(`t.priority = $${params.length}::task_priority`);
  }
  if (assignedToMe) {
    params.push(user.id);
    conditions.push(`t.assignee_id = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(
      `(t.title ILIKE $${params.length} OR t.description ILIKE $${params.length})`
    );
  }
  if (dueFilter === "overdue") {
    conditions.push(
      `t.status <> 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date < NOW()`
    );
  } else if (dueFilter === "due_soon") {
    conditions.push(
      `t.status <> 'COMPLETED' AND t.due_date IS NOT NULL AND t.due_date >= NOW() AND t.due_date <= NOW() + INTERVAL '48 hours'`
    );
  } else if (dueFilter === "has_due") {
    conditions.push(`t.due_date IS NOT NULL`);
  } else if (dueFilter === "no_due") {
    conditions.push(`t.due_date IS NULL`);
  }

  const orderMap: Record<string, string> = {
    dueDate: `t.due_date ${sortDir} NULLS LAST`,
    priority: `CASE t.priority WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 ELSE 1 END ${sortDir}`,
    status: `t.status ${sortDir}`,
    createdAt: `t.created_at ${sortDir}`,
    updatedAt: `t.updated_at ${sortDir}`,
  };
  const orderBy = orderMap[sortBy] || `t.updated_at DESC`;
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const res = await query(
    `SELECT
       t.id,
       t.project_id AS "projectId",
       p.name AS "projectName",
       t.title,
       t.description,
       t.priority,
       t.status,
       t.due_date AS "dueDate",
       t.assignee_id AS "assigneeId",
       a.name AS "assigneeName",
       a.email AS "assigneeEmail",
       a.avatar_color AS "assigneeColor",
       a.avatar_url AS "assigneeAvatarUrl",
       t.created_by_id AS "createdById",
       cb.name AS "createdByName",
       t.updated_by_id AS "updatedById",
       ub.name AS "updatedByName",
       t.created_at AS "createdAt",
       t.updated_at AS "updatedAt",
       (SELECT count(*)::int FROM task_comments tc WHERE tc.task_id = t.id) AS "commentCount"
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     LEFT JOIN users a ON a.id = t.assignee_id
     INNER JOIN users cb ON cb.id = t.created_by_id
     INNER JOIN users ub ON ub.id = t.updated_by_id
     ${whereClause}
     ORDER BY ${orderBy}`,
    params
  );

  return NextResponse.json({ tasks: res.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid task input" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (!(await canAccessProject(user, data.projectId))) {
    return NextResponse.json(
      { error: "You do not have access to this project" },
      { status: 403 }
    );
  }

  // Only Admin or Manager of the project can assign tasks to other people
  const isProjectManager = await canManageProject(user, data.projectId);
  if (!isProjectManager && data.assigneeId && data.assigneeId !== user.id) {
    return NextResponse.json(
      { error: "Members can only create tasks assigned to themselves or unassigned" },
      { status: 403 }
    );
  }

  const project = await queryOne<{ id: string; name: string }>(
    `SELECT id, name FROM projects WHERE id = $1 LIMIT 1`,
    [data.projectId]
  );
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  let parsedDueDate: Date | null = null;
  if (data.dueDate) {
    parsedDueDate = new Date(data.dueDate);
    if (Number.isNaN(parsedDueDate.getTime())) {
      return NextResponse.json({ error: "Invalid due date" }, { status: 400 });
    }
  }

  const task = await withTransaction(async (conn) => {
    const res = await conn.query<{ id: string; title: string }>(
      `INSERT INTO tasks (project_id, title, description, priority, status, due_date, assignee_id, created_by_id, updated_by_id)
       VALUES ($1, $2, $3, $4::task_priority, $5::task_status, $6, $7, $8, $8)
       RETURNING id, title`,
      [
        data.projectId,
        data.title,
        data.description,
        data.priority,
        data.status,
        parsedDueDate,
        data.assigneeId || null,
        user.id,
      ]
    );
    const created = res.rows[0];

    await conn.query(
      `INSERT INTO task_activities (task_id, actor_id, action, summary)
       VALUES ($1, $2, 'CREATED', $3)`,
      [created.id, user.id, `${user.name} created task "${created.title}"`]
    );

    if (data.assigneeId && data.assigneeId !== user.id) {
      await conn.query(
        `INSERT INTO notifications (user_id, type, title, message, link)
         VALUES ($1, 'TASK_ASSIGNED', $2, $3, $4)`,
        [
          data.assigneeId,
          `Task Assigned: ${created.title}`,
          `${user.name} assigned you "${created.title}" in project "${project.name}".`,
          `/tasks/${created.id}`,
        ]
      );
    }

    return created;
  });

  return NextResponse.json({ task }, { status: 201 });
}
