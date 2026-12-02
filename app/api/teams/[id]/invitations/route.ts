import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { isTeamOwner } from "@/lib/access";
import { query, queryOne } from "@/db";

const inviteSchema = z.object({
  email: z.string().trim().email("Valid registered user email is required").toLowerCase(),
  message: z.string().trim().max(300).optional(),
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
      { error: "Only team owners or Admins can send invitations" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid email" },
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

  const invitee = await queryOne<{ id: string; name: string; email: string }>(
    `SELECT id, name, email FROM users WHERE email = $1 LIMIT 1`,
    [parsed.data.email]
  );
  if (!invitee) {
    return NextResponse.json(
      { error: "No registered user found with that email address" },
      { status: 404 }
    );
  }

  const alreadyMember = await queryOne<{ id: string }>(
    `SELECT id FROM team_members WHERE team_id = $1 AND user_id = $2 LIMIT 1`,
    [teamId, invitee.id]
  );
  if (alreadyMember) {
    return NextResponse.json(
      { error: "This user is already a member of the team" },
      { status: 409 }
    );
  }

  const pendingInvite = await queryOne<{ id: string }>(
    `SELECT id FROM team_invitations WHERE team_id = $1 AND invitee_id = $2 AND status = 'PENDING' LIMIT 1`,
    [teamId, invitee.id]
  );
  if (pendingInvite) {
    return NextResponse.json(
      { error: "A pending invitation already exists for this user" },
      { status: 409 }
    );
  }

  const invitation = await queryOne(
    `INSERT INTO team_invitations (team_id, inviter_id, invitee_id, message)
     VALUES ($1, $2, $3, $4)
     RETURNING id, team_id AS "teamId", inviter_id AS "inviterId", invitee_id AS "inviteeId", status, message, created_at AS "createdAt"`,
    [teamId, user.id, invitee.id, parsed.data.message || ""]
  );

  await query(
    `INSERT INTO notifications (user_id, type, title, message, link)
     VALUES ($1, 'TEAM_INVITATION', $2, $3, '/teams')`,
    [
      invitee.id,
      `Team Invitation: ${team.name}`,
      `${user.name} invited you to join the team "${team.name}".`,
    ]
  );

  return NextResponse.json({ invitation }, { status: 201 });
}
