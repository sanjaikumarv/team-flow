import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { query, queryOne } from "@/db";

const patchSchema = z.object({
  isRead: z.boolean(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const updated = await queryOne(
    `UPDATE notifications SET is_read = $1
     WHERE id = $2 AND user_id = $3
     RETURNING id, is_read AS "isRead"`,
    [parsed.data.isRead, id, user.id]
  );

  if (!updated) {
    return NextResponse.json({ error: "Notification not found" }, { status: 404 });
  }

  return NextResponse.json({ notification: updated });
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

  await query(`DELETE FROM notifications WHERE id = $1 AND user_id = $2`, [
    id,
    user.id,
  ]);
  return NextResponse.json({ ok: true });
}
