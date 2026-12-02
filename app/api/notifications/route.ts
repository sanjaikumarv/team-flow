import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { syncTaskRemindersForUser } from "@/lib/reminders";
import { query } from "@/db";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await syncTaskRemindersForUser(user.id);

  const url = new URL(req.url);
  const unreadOnly = url.searchParams.get("unreadOnly") === "true";

  const res = await query<{
    id: string;
    type: string;
    title: string;
    message: string;
    link: string;
    isRead: boolean;
    createdAt: Date;
  }>(
    `SELECT id, type, title, message, link, is_read AS "isRead", created_at AS "createdAt"
     FROM notifications
     WHERE user_id = $1 ${unreadOnly ? "AND is_read = false" : ""}
     ORDER BY created_at DESC
     LIMIT 100`,
    [user.id]
  );

  const unreadCount = res.rows.filter((n) => !n.isRead).length;

  return NextResponse.json({
    notifications: res.rows,
    unreadCount,
  });
}

export async function PATCH() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await query(
    `UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false`,
    [user.id]
  );

  return NextResponse.json({ ok: true });
}
