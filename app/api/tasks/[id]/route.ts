import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import {
  canDeleteTask,
  canEditTask,
  canManageProject,
  getTaskWithAccess,
} from "@/lib/access";
import { query, queryOne, withTransaction } from "@/db";

const updateTaskSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED"]).optional(),
  dueDate: z.string().nullable().optional(),
  assigneeId: z.string().uuid().nullable().optional(),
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

  const existing = await getTaskWithAccess(user, id);
  if (existing === null) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  if (existing === "FORBIDDEN") {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const task = await queryOne(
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
       t.created_by_id AS "createdById",
       cb.name AS "createdByName",
       cb.email AS "createdByEmail",
       t.updated_by_id AS "updatedById",
       ub.name AS "updatedByName",
       t.created_at AS "createdAt",
       t.updated_at AS "updatedAt"
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     LEFT JOIN users a ON a.id = t.assignee_id
     INNER JOIN users cb ON cb.id = t.created_by_id
     INNER JOIN users ub ON ub.id = t.updated_by_id
     WHERE t.id = $1 LIMIT 1`,
    [id]
  );

  const commentsRes = await query(
    `SELECT c.id, c.content, c.created_at AS "createdAt", c.author_id AS "authorId",
            u.name AS "authorName", u.role AS "authorRole", u.avatar_color AS "authorColor",
            u.avatar_url AS "authorAvatarUrl"
     FROM task_comments c
     INNER JOIN users u ON u.id = c.author_id
     WHERE c.task_id = $1
     ORDER BY c.created_at ASC`,
    [id]
  );

  const activitiesRes = await query(
    `SELECT ta.id, ta.action, ta.field, ta.old_value AS "oldValue", ta.new_value AS "newValue",
            ta.summary, ta.created_at AS "createdAt", u.name AS "actorName",
            u.avatar_color AS "actorColor", u.avatar_url AS "actorAvatarUrl"
     FROM task_activities ta
     INNER JOIN users u ON u.id = ta.actor_id
     WHERE ta.task_id = $1
     ORDER BY ta.created_at DESC`,
    [id]
  );

  const projectMembersRes = await query(
    `SELECT u.id, u.name, u.email, u.avatar_color AS "avatarColor"
     FROM project_members pm
     INNER JOIN users u ON u.id = pm.user_id
     WHERE pm.project_id = $1
     ORDER BY u.name ASC`,
    [existing.projectId]
  );

  return NextResponse.json({
    task,
    comments: commentsRes.rows,
    activities: activitiesRes.rows,
    projectMembers: projectMembersRes.rows,
    permissions: {
      canEdit: await canEditTask(user, existing),
      canDelete: await canDeleteTask(user, existing),
      canReassign: await canManageProject(user, existing.projectId),
    },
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

  const existing = await getTaskWithAccess(user, id);
  if (existing === null) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  if (existing === "FORBIDDEN" || !(await canEditTask(user, existing))) {
    return NextResponse.json(
      { error: "You do not have permission to edit this task" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = updateTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid task update" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const canReassign = await canManageProject(user, existing.projectId);
  if (
    data.assigneeId !== undefined &&
    data.assigneeId !== existing.assigneeId &&
    !canReassign
  ) {
    return NextResponse.json(
      { error: "Only Project Managers or Admins can reassign tasks" },
      { status: 403 }
    );
  }

  let nextDueDate: Date | null = existing.dueDate;
  if (data.dueDate !== undefined) {
    if (data.dueDate === null || data.dueDate === "") {
      nextDueDate = null;
    } else {
      const d = new Date(data.dueDate);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ error: "Invalid due date" }, { status: 400 });
      }
      nextDueDate = d;
    }
  }

  const nextTitle = data.title ?? existing.title;
  const nextDescription = data.description ?? existing.description;
  const nextPriority = data.priority ?? existing.priority;
  const nextStatus = data.status ?? existing.status;
  const nextAssigneeId =
    data.assigneeId !== undefined ? data.assigneeId : existing.assigneeId;

  const updated = await withTransaction(async (conn) => {
    const res = await conn.query(
      `UPDATE tasks
       SET title = $1, description = $2, priority = $3::task_priority,
           status = $4::task_status, due_date = $5, assignee_id = $6,
           updated_by_id = $7, updated_at = NOW()
       WHERE id = $8
       RETURNING id, title, status, priority, due_date AS "dueDate", assignee_id AS "assigneeId", updated_at AS "updatedAt"`,
      [
        nextTitle,
        nextDescription,
        nextPriority,
        nextStatus,
        nextDueDate,
        nextAssigneeId,
        user.id,
        id,
      ]
    );

    const logs: Array<{
      action: string;
      field: string;
      oldVal: string | null;
      newVal: string | null;
      summary: string;
    }> = [];

    if (nextStatus !== existing.status) {
      logs.push({
        action: "STATUS_CHANGED",
        field: "status",
        oldVal: existing.status,
        newVal: nextStatus,
        summary: `${user.name} changed status from ${existing.status} to ${nextStatus}`,
      });
    }
    if (nextPriority !== existing.priority) {
      logs.push({
        action: "PRIORITY_CHANGED",
        field: "priority",
        oldVal: existing.priority,
        newVal: nextPriority,
        summary: `${user.name} changed priority from ${existing.priority} to ${nextPriority}`,
      });
    }
    if (nextAssigneeId !== existing.assigneeId) {
      logs.push({
        action: "ASSIGNEE_CHANGED",
        field: "assigneeId",
        oldVal: existing.assigneeId,
        newVal: nextAssigneeId,
        summary: `${user.name} updated task assignment`,
      });
    }
    if (
      (nextDueDate?.toISOString().slice(0, 10) ?? null) !==
      (existing.dueDate ? new Date(existing.dueDate).toISOString().slice(0, 10) : null)
    ) {
      logs.push({
        action: "DUE_DATE_CHANGED",
        field: "dueDate",
        oldVal: existing.dueDate
          ? new Date(existing.dueDate).toISOString().slice(0, 10)
          : null,
        newVal: nextDueDate ? nextDueDate.toISOString().slice(0, 10) : null,
        summary: `${user.name} updated the due date`,
      });
    }
    if (nextTitle !== existing.title || nextDescription !== existing.description) {
      logs.push({
        action: "UPDATED",
        field: "details",
        oldVal: existing.title,
        newVal: nextTitle,
        summary: `${user.name} edited task details`,
      });
    }

    for (const log of logs) {
      await conn.query(
        `INSERT INTO task_activities (task_id, actor_id, action, field, old_value, new_value, summary)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, user.id, log.action, log.field, log.oldVal, log.newVal, log.summary]
      );
    }

    if (
      nextAssigneeId &&
      nextAssigneeId !== existing.assigneeId &&
      nextAssigneeId !== user.id
    ) {
      await conn.query(
        `INSERT INTO notifications (user_id, type, title, message, link)
         VALUES ($1, 'TASK_ASSIGNED', $2, $3, $4)`,
        [
          nextAssigneeId,
          `Task Assigned: ${nextTitle}`,
          `${user.name} assigned you to "${nextTitle}".`,
          `/tasks/${id}`,
        ]
      );
    }

    return res.rows[0];
  });

  return NextResponse.json({ task: updated });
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

  const existing = await getTaskWithAccess(user, id);
  if (existing === null) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  if (existing === "FORBIDDEN" || !(await canDeleteTask(user, existing))) {
    return NextResponse.json(
      { error: "You do not have permission to delete this task" },
      { status: 403 }
    );
  }

  await query(`DELETE FROM tasks WHERE id = $1`, [id]);
  return NextResponse.json({ ok: true });
}
