import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { query } from "@/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const incoming = await query(
    `SELECT ti.id, ti.status, ti.message, ti.created_at AS "createdAt", ti.responded_at AS "respondedAt",
            t.id AS "teamId", t.name AS "teamName", t.description AS "teamDescription",
            inv.name AS "inviterName", inv.email AS "inviterEmail"
     FROM team_invitations ti
     INNER JOIN teams t ON t.id = ti.team_id
     INNER JOIN users inv ON inv.id = ti.inviter_id
     WHERE ti.invitee_id = $1
     ORDER BY ti.created_at DESC`,
    [user.id]
  );

  return NextResponse.json({ invitations: incoming.rows });
}
