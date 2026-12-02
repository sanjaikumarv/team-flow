import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { isTeamOwner } from "@/lib/access";
import { query, queryOne } from "@/db";

const addMemberSchema = z.object({
  userId: z.string().uuid("Valid userId is required"),
  teamRole: z.enum(["OWNER", "MEMBER"]).default("MEMBER"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: teamId } = await context.params;

  if (!(await isTeamOwner(user, teamId))) {
    return NextResponse.json(
      { error: "Only team owners or Admins can add members" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = addMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const team = await queryOne<{ id: string; name: string }>(
    `SELECT id, name FROM teams WHERE id = $1 LIMIT 1`,
    [teamId]
  );
  if (!team) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }

  const targetUser = await queryOne<{ id: string; name: string }>(
    `SELECT id, name FROM users WHERE id = $1 LIMIT 1`,
    [parsed.data.userId]
  );
  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  await query(
    `INSERT INTO team_members (team_id, user_id, team_role)
     VALUES ($1, $2, $3::team_member_role)
     ON CONFLICT (team_id, user_id) DO UPDATE SET team_role = EXCLUDED.team_role`,
    [teamId, targetUser.id, parsed.data.teamRole]
  );

  // Mark any pending invite as accepted
  await query(
    `UPDATE team_invitations SET status = 'ACCEPTED', responded_at = NOW()
     WHERE team_id = $1 AND invitee_id = $2 AND status = 'PENDING'`,
    [teamId, targetUser.id]
  );

  if (targetUser.id !== user.id) {
    await query(
      `INSERT INTO notifications (user_id, type, title, message, link)
       VALUES ($1, 'TEAM_INVITATION', $2, $3, $4)`,
      [
        targetUser.id,
        `Added to Team: ${team.name}`,
        `${user.name} added you to team "${team.name}".`,
        `/teams/${teamId}`,
      ]
    );
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
