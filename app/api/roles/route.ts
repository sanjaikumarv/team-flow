import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { query } from "@/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await query<{ role: string; permission: string; description: string }>(
    `SELECT role, permission, description FROM role_permissions ORDER BY role ASC, permission ASC`
  );

  return NextResponse.json({ rolePermissions: res.rows });
}
