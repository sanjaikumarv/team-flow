import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getTaskWithAccess } from "@/lib/access";
import { query, withTransaction } from "@/db";

const commentSchema = z.object({
  content: z.string().trim().min(1, "Comment cannot be empty").max(2000),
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

  const res = await query(
    `SELECT c.id, c.content, c.created_at AS "createdAt", c.author_id AS "authorId",
            u.name AS "authorName", u.role AS "authorRole", u.avatar_color AS "authorColor",
            u.avatar_url AS "authorAvatarUrl"
     FROM task_comments c
     INNER JOIN users u ON u.id = c.author_id
     WHERE c.task_id = $1
     ORDER BY c.created_at ASC`,
    [id]
  );

  return NextResponse.json({ comments: res.rows });
}

export async function POST(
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
  if (existing === "FORBIDDEN") {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = commentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid comment" },
      { status: 400 }
    );
  }

  const comment = await withTransaction(async (conn) => {
    const res = await conn.query(
      `INSERT INTO task_comments (task_id, author_id, content)
       VALUES ($1, $2, $3)
       RETURNING id, content, created_at AS "createdAt", author_id AS "authorId"`,
      [id, user.id, parsed.data.content]
    );

    await conn.query(
      `INSERT INTO task_activities (task_id, actor_id, action, summary)
       VALUES ($1, $2, 'COMMENT_ADDED', $3)`,
      [id, user.id, `${user.name} commented on this task`]
    );

    await conn.query(
      `UPDATE tasks SET updated_by_id = $1, updated_at = NOW() WHERE id = $2`,
      [user.id, id]
    );

    const notifyTargets = new Set<string>();
    if (existing.assigneeId && existing.assigneeId !== user.id) {
      notifyTargets.add(existing.assigneeId);
    }
    if (existing.createdById !== user.id) {
      notifyTargets.add(existing.createdById);
    }

    for (const targetId of notifyTargets) {
      await conn.query(
        `INSERT INTO notifications (user_id, type, title, message, link)
         VALUES ($1, 'TASK_COMMENT', $2, $3, $4)`,
        [
          targetId,
          `New Comment on: ${existing.title}`,
          `${user.name} commented: "${parsed.data.content.slice(0, 90)}${
            parsed.data.content.length > 90 ? "..." : ""
          }"`,
          `/tasks/${id}`,
        ]
      );
    }

    return {
      ...res.rows[0],
      authorName: user.name,
      authorRole: user.role,
      authorColor: user.avatarColor,
      authorAvatarUrl: user.avatarUrl,
    };
  });

  return NextResponse.json({ comment }, { status: 201 });
}
