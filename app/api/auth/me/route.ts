import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPermissionsForRole } from "@/lib/rbac";
import { queryOne } from "@/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const unread = await queryOne<{ cnt: number }>(
    `SELECT count(*)::int AS cnt FROM notifications WHERE user_id = $1 AND is_read = false`,
    [user.id]
  );

  const pendingInvites = await queryOne<{ cnt: number }>(
    `SELECT count(*)::int AS cnt FROM team_invitations WHERE invitee_id = $1 AND status = 'PENDING'`,
    [user.id]
  );

  return NextResponse.json({
    user,
    permissions: getPermissionsForRole(user.role),
    unreadNotifications: unread?.cnt ?? 0,
    pendingInvitations: pendingInvites?.cnt ?? 0,
  });
}
