import { query } from "@/db";

export async function syncTaskRemindersForUser(userId: string) {
  const now = new Date();
  const soonThreshold = new Date(now.getTime() + 48 * 60 * 60 * 1000);

  const res = await query<{
    id: string;
    title: string;
    dueDate: Date;
    projectName: string;
  }>(
    `SELECT t.id, t.title, t.due_date AS "dueDate", p.name AS "projectName"
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     WHERE t.status <> 'COMPLETED'
       AND t.due_date IS NOT NULL
       AND (t.assignee_id = $1 OR (t.assignee_id IS NULL AND t.created_by_id = $1))`,
    [userId]
  );

  for (const t of res.rows) {
    if (!t.dueDate) continue;
    const due = new Date(t.dueDate);
    const dateKey = due.toISOString().slice(0, 10);
    const formattedDate = due.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    if (due < now) {
      await query(
        `INSERT INTO notifications (user_id, type, title, message, link, reminder_key)
         VALUES ($1, 'TASK_OVERDUE', $2, $3, $4, $5)
         ON CONFLICT (reminder_key) DO NOTHING`,
        [
          userId,
          `Overdue Task: ${t.title}`,
          `"${t.title}" in ${t.projectName} was due on ${formattedDate}.`,
          `/tasks/${t.id}`,
          `overdue:${userId}:${t.id}:${dateKey}`,
        ]
      );
    } else if (due <= soonThreshold) {
      await query(
        `INSERT INTO notifications (user_id, type, title, message, link, reminder_key)
         VALUES ($1, 'DUE_SOON', $2, $3, $4, $5)
         ON CONFLICT (reminder_key) DO NOTHING`,
        [
          userId,
          `Due Soon: ${t.title}`,
          `"${t.title}" in ${t.projectName} is due on ${formattedDate}.`,
          `/tasks/${t.id}`,
          `duesoon:${userId}:${t.id}:${dateKey}`,
        ]
      );
    }
  }
}
