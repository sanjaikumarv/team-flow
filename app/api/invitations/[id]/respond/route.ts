import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { queryOne, withTransaction } from "@/db";

const respondSchema = z.object({
  action: z.enum(["ACCEPT", "REJECT"]),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;

  const body = await req.json();
  const parsed = respondSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const invite = await queryOne<{
    id: string;
    teamId: string;
    inviterId: string;
    inviteeId: string;
    status: string;
    teamName: string;
  }>(
    `SELECT ti.id, ti.team_id AS "teamId", ti.inviter_id AS "inviterId",
            ti.invitee_id AS "inviteeId", ti.status, t.name AS "teamName"
     FROM team_invitations ti
     INNER JOIN teams t ON t.id = ti.team_id
     WHERE ti.id = $1 LIMIT 1`,
    [id]
  );

  if (!invite) {
    return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
  }
  if (invite.inviteeId !== user.id) {
    return NextResponse.json(
      { error: "You can only respond to your own invitations" },
      { status: 403 }
    );
  }
  if (invite.status !== "PENDING") {
    return NextResponse.json(
      { error: "This invitation has already been responded to" },
      { status: 400 }
    );
  }

  const nextStatus = parsed.data.action === "ACCEPT" ? "ACCEPTED" : "REJECTED";

  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE team_invitations
       SET status = $1::invitation_status, responded_at = NOW()
       WHERE id = $2`,
      [nextStatus, id]
    );

    if (nextStatus === "ACCEPTED") {
      await conn.query(
        `INSERT INTO team_members (team_id, user_id, team_role)
         VALUES ($1, $2, 'MEMBER')
         ON CONFLICT (team_id, user_id) DO NOTHING`,
        [invite.teamId, user.id]
      );
    }

    await conn.query(
      `INSERT INTO notifications (user_id, type, title, message, link)
       VALUES ($1, 'TEAM_INVITATION', $2, $3, $4)`,
      [
        invite.inviterId,
        `Invitation ${nextStatus === "ACCEPTED" ? "Accepted" : "Declined"}`,
        `${user.name} ${nextStatus === "ACCEPTED" ? "accepted" : "declined"} your invitation to "${invite.teamName}".`,
        `/teams/${invite.teamId}`,
      ]
    );
  });

  return NextResponse.json({ status: nextStatus });
}
