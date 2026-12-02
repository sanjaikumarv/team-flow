import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { query, withTransaction } from "@/db";

const createTeamSchema = z.object({
  name: z.string().trim().min(2, "Team name must be at least 2 characters").max(100),
  description: z.string().trim().max(500).default(""),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdmin = user.role === "ADMIN";
  const res = await query(
    `SELECT
       t.id,
       t.name,
       t.description,
       t.owner_id AS "ownerId",
       o.name AS "ownerName",
       o.email AS "ownerEmail",
       t.created_at AS "createdAt",
       COALESCE(my_tm.team_role::text, CASE WHEN $2 THEN 'ADMIN_VIEW' ELSE NULL END) AS "myTeamRole",
       (SELECT count(*)::int FROM team_members tm WHERE tm.team_id = t.id) AS "memberCount",
       (SELECT count(*)::int FROM projects p WHERE p.team_id = t.id) AS "projectCount"
     FROM teams t
     INNER JOIN users o ON o.id = t.owner_id
     LEFT JOIN team_members my_tm ON my_tm.team_id = t.id AND my_tm.user_id = $1
     WHERE $2 OR my_tm.user_id IS NOT NULL OR t.owner_id = $1
     ORDER BY t.created_at DESC`,
    [user.id, isAdmin]
  );

  return NextResponse.json({ teams: res.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasPermission(user.role, "teams:create")) {
    return NextResponse.json(
      { error: "Only Admins and Managers can create teams" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = createTeamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid team details" },
      { status: 400 }
    );
  }

  const team = await withTransaction(async (conn) => {
    const res = await conn.query<{
      id: string;
      name: string;
      description: string;
      ownerId: string;
      createdAt: Date;
    }>(
      `INSERT INTO teams (name, description, owner_id)
       VALUES ($1, $2, $3)
       RETURNING id, name, description, owner_id AS "ownerId", created_at AS "createdAt"`,
      [parsed.data.name, parsed.data.description, user.id]
    );
    const created = res.rows[0];
    await conn.query(
      `INSERT INTO team_members (team_id, user_id, team_role)
       VALUES ($1, $2, 'OWNER')
       ON CONFLICT (team_id, user_id) DO NOTHING`,
      [created.id, user.id]
    );
    return created;
  });

  return NextResponse.json({ team }, { status: 201 });
}
