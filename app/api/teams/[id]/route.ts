import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { isTeamMember, isTeamOwner } from "@/lib/access";
import { query, queryOne } from "@/db";

const updateTeamSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).default(""),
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

  if (!(await isTeamMember(user, id))) {
    return NextResponse.json(
      { error: "You do not have access to this team" },
      { status: 403 }
    );
  }

  const team = await queryOne(
    `SELECT t.id, t.name, t.description, t.owner_id AS "ownerId",
            o.name AS "ownerName", o.email AS "ownerEmail", t.created_at AS "createdAt"
     FROM teams t
     INNER JOIN users o ON o.id = t.owner_id
     WHERE t.id = $1 LIMIT 1`,
    [id]
  );

  if (!team) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }

  const membersRes = await query(
    `SELECT u.id, u.name, u.email, u.role, u.job_title AS "jobTitle",
            u.avatar_color AS "avatarColor", u.avatar_url AS "avatarUrl",
            tm.team_role AS "teamRole", tm.joined_at AS "joinedAt"
     FROM team_members tm
     INNER JOIN users u ON u.id = tm.user_id
     WHERE tm.team_id = $1
     ORDER BY tm.team_role ASC, u.name ASC`,
    [id]
  );

  const invitationsRes = await query(
    `SELECT ti.id, ti.status, ti.message, ti.created_at AS "createdAt", ti.responded_at AS "respondedAt",
            u.id AS "inviteeId", u.name AS "inviteeName", u.email AS "inviteeEmail",
            inv.name AS "inviterName"
     FROM team_invitations ti
     INNER JOIN users u ON u.id = ti.invitee_id
     INNER JOIN users inv ON inv.id = ti.inviter_id
     WHERE ti.team_id = $1
     ORDER BY ti.created_at DESC`,
    [id]
  );

  const projectsRes = await query<{
    id: string;
    name: string;
    description: string;
    status: string;
    startDate: Date;
    endDate: Date;
    managerName: string;
    totalTasks: number;
    completedTasks: number;
  }>(
    `SELECT p.id, p.name, p.description, p.status, p.start_date AS "startDate", p.end_date AS "endDate",
            m.name AS "managerName",
            count(tk.id)::int AS "totalTasks",
            count(tk.id) FILTER (WHERE tk.status = 'COMPLETED')::int AS "completedTasks"
     FROM projects p
     INNER JOIN users m ON m.id = p.manager_id
     LEFT JOIN tasks tk ON tk.project_id = p.id
     WHERE p.team_id = $1
     GROUP BY p.id, m.name
     ORDER BY p.created_at DESC`,
    [id]
  );

  const canManage = await isTeamOwner(user, id);

  return NextResponse.json({
    team,
    canManage,
    members: membersRes.rows,
    invitations: invitationsRes.rows,
    projects: projectsRes.rows.map((p) => ({
      ...p,
      progress:
        p.totalTasks > 0 ? Math.round((p.completedTasks / p.totalTasks) * 100) : 0,
    })),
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

  if (!(await isTeamOwner(user, id))) {
    return NextResponse.json(
      { error: "Only team owners or Admins can edit this team" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = updateTeamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const updated = await queryOne(
    `UPDATE teams SET name = $1, description = $2, updated_at = NOW()
     WHERE id = $3
     RETURNING id, name, description, owner_id AS "ownerId"`,
    [parsed.data.name, parsed.data.description, id]
  );

  if (!updated) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }
  return NextResponse.json({ team: updated });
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

  if (!(await isTeamOwner(user, id))) {
    return NextResponse.json(
      { error: "Only team owners or Admins can delete this team" },
      { status: 403 }
    );
  }

  const deleted = await queryOne<{ id: string }>(
    `DELETE FROM teams WHERE id = $1 RETURNING id`,
    [id]
  );
  if (!deleted) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
