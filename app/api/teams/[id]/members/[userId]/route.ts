import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isTeamOwner } from "@/lib/access";
import { query, queryOne } from "@/db";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string; userId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: teamId, userId } = await context.params;

  if (!(await isTeamOwner(user, teamId))) {
    return NextResponse.json(
      { error: "Only team owners or Admins can remove members" },
      { status: 403 }
    );
  }

  const team = await queryOne<{ ownerId: string }>(
    `SELECT owner_id AS "ownerId" FROM teams WHERE id = $1 LIMIT 1`,
    [teamId]
  );
  if (!team) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }
  if (team.ownerId === userId) {
    return NextResponse.json(
      { error: "Cannot remove the primary team owner" },
      { status: 400 }
    );
  }

  await query(
    `DELETE FROM team_members WHERE team_id = $1 AND user_id = $2`,
    [teamId, userId]
  );

  return NextResponse.json({ ok: true });
}
