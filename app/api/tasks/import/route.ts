import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { canManageProject, getAccessibleProjectIds } from "@/lib/access";
import { parseCsv } from "@/lib/csv";
import { query, queryOne, withTransaction, pgUuidArray } from "@/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const accessible = await getAccessibleProjectIds(user);
  if (Array.isArray(accessible) && accessible.length === 0) {
    return NextResponse.json({ records: [] });
  }

  const filter =
    accessible === "ALL" ? "TRUE" : "r.project_id = ANY($1::uuid[])";
  const params = accessible === "ALL" ? [] : [pgUuidArray(accessible)];

  const res = await query(
    `SELECT r.id, r.project_id AS "projectId", p.name AS "projectName",
            r.file_name AS "fileName", r.total_rows AS "totalRows",
            r.success_count AS "successCount", r.failed_count AS "failedCount",
            r.status, r.errors_json AS "errors", r.imported_tasks_json AS "importedTasks",
            r.created_at AS "createdAt", u.name AS "uploadedByName"
     FROM csv_import_records r
     INNER JOIN projects p ON p.id = r.project_id
     INNER JOIN users u ON u.id = r.uploaded_by_id
     WHERE ${filter}
     ORDER BY r.created_at DESC
     LIMIT 30`,
    params
  );

  return NextResponse.json({ records: res.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasPermission(user.role, "tasks:import")) {
    return NextResponse.json(
      { error: "Only Admins and Managers can bulk import tasks via CSV" },
      { status: 403 }
    );
  }

  let projectId = "";
  let fileName = "tasks.csv";
  let csvText = "";

  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    projectId = String(formData.get("projectId") || "");
    const file = formData.get("file");
    if (file && file instanceof File) {
      fileName = file.name || "tasks.csv";
      csvText = await file.text();
    } else {
      csvText = String(formData.get("csvText") || "");
    }
  } else {
    const body = await req.json();
    projectId = String(body.projectId || "");
    fileName = String(body.fileName || "tasks.csv");
    csvText = String(body.csvText || "");
  }

  if (!projectId) {
    return NextResponse.json({ error: "Target project is required" }, { status: 400 });
  }
  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      { error: "You do not have permission to import tasks into this project" },
      { status: 403 }
    );
  }
  if (!csvText.trim()) {
    return NextResponse.json({ error: "CSV file is empty" }, { status: 400 });
  }

  const project = await queryOne<{ id: string; name: string }>(
    `SELECT id, name FROM projects WHERE id = $1 LIMIT 1`,
    [projectId]
  );
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const parsed = parseCsv(csvText);
  if (parsed.headers.length === 0 || parsed.rows.length === 0) {
    return NextResponse.json(
      { error: "CSV must include a header row and at least one task row" },
      { status: 400 }
    );
  }

  if (!parsed.headers.includes("title")) {
    return NextResponse.json(
      { error: 'CSV header must contain a "title" column' },
      { status: 400 }
    );
  }

  // Load project members & all registered users for assignee validation
  const projectMembersRes = await query<{ id: string; email: string; name: string }>(
    `SELECT u.id, LOWER(u.email) AS email, u.name
     FROM project_members pm
     INNER JOIN users u ON u.id = pm.user_id
     WHERE pm.project_id = $1`,
    [projectId]
  );
  const memberByEmail = new Map(
    projectMembersRes.rows.map((m) => [m.email.toLowerCase(), m])
  );

  const validRows: Array<{
    rowNumber: number;
    title: string;
    description: string;
    priority: "LOW" | "MEDIUM" | "HIGH";
    status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
    dueDate: Date | null;
    assigneeId: string | null;
    assigneeName: string | null;
  }> = [];
  const errors: Array<{ row: number; title?: string; error: string }> = [];

  parsed.rows.forEach((raw, index) => {
    const rowNumber = index + 2; // 1-based including header
    const title = (raw.title || "").trim();
    const description = (raw.description || "").trim();
    const rawPriority = (raw.priority || "MEDIUM").trim().toUpperCase();
    const rawStatus = (raw.status || "PENDING")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "_");
    const rawDue = (raw.due_date || raw.duedate || "").trim();
    const rawAssignee = (raw.assignee_email || raw.assignee || "").trim().toLowerCase();

    const rowErrors: string[] = [];

    if (!title || title.length < 2) {
      rowErrors.push("Title is required (min 2 characters)");
    }

    if (!["LOW", "MEDIUM", "HIGH"].includes(rawPriority)) {
      rowErrors.push(`Invalid priority "${raw.priority}" (expected LOW, MEDIUM, or HIGH)`);
    }

    if (!["PENDING", "IN_PROGRESS", "COMPLETED"].includes(rawStatus)) {
      rowErrors.push(
        `Invalid status "${raw.status}" (expected PENDING, IN_PROGRESS, or COMPLETED)`
      );
    }

    let dueDate: Date | null = null;
    if (rawDue) {
      const d = new Date(rawDue);
      if (Number.isNaN(d.getTime())) {
        rowErrors.push(`Invalid due_date "${rawDue}" (use YYYY-MM-DD)`);
      } else {
        dueDate = d;
      }
    }

    let assigneeId: string | null = null;
    let assigneeName: string | null = null;
    if (rawAssignee) {
      const member = memberByEmail.get(rawAssignee);
      if (!member) {
        rowErrors.push(
          `Assignee "${rawAssignee}" is not a member of project "${project.name}"`
        );
      } else {
        assigneeId = member.id;
        assigneeName = member.name;
      }
    }

    if (rowErrors.length > 0) {
      errors.push({
        row: rowNumber,
        title: title || "(missing title)",
        error: rowErrors.join("; "),
      });
    } else {
      validRows.push({
        rowNumber,
        title,
        description,
        priority: rawPriority as "LOW" | "MEDIUM" | "HIGH",
        status: rawStatus as "PENDING" | "IN_PROGRESS" | "COMPLETED",
        dueDate,
        assigneeId,
        assigneeName,
      });
    }
  });

  const importedTasks: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    assigneeName: string | null;
    dueDate: string | null;
  }> = [];

  const totalRows = parsed.rows.length;
  const status: "COMPLETED" | "PARTIAL" | "FAILED" =
    validRows.length === 0
      ? "FAILED"
      : errors.length === 0
      ? "COMPLETED"
      : "PARTIAL";

  const record = await withTransaction(async (conn) => {
    for (const r of validRows) {
      const inserted = await conn.query<{ id: string }>(
        `INSERT INTO tasks (project_id, title, description, priority, status, due_date, assignee_id, created_by_id, updated_by_id)
         VALUES ($1, $2, $3, $4::task_priority, $5::task_status, $6, $7, $8, $8)
         RETURNING id`,
        [
          projectId,
          r.title,
          r.description,
          r.priority,
          r.status,
          r.dueDate,
          r.assigneeId,
          user.id,
        ]
      );
      const taskId = inserted.rows[0].id;

      await conn.query(
        `INSERT INTO task_activities (task_id, actor_id, action, summary)
         VALUES ($1, $2, 'IMPORTED', $3)`,
        [taskId, user.id, `${user.name} imported task via CSV (${fileName})`]
      );

      if (r.assigneeId && r.assigneeId !== user.id) {
        await conn.query(
          `INSERT INTO notifications (user_id, type, title, message, link)
           VALUES ($1, 'TASK_ASSIGNED', $2, $3, $4)`,
          [
            r.assigneeId,
            `Task Assigned: ${r.title}`,
            `${user.name} assigned you "${r.title}" via CSV import in "${project.name}".`,
            `/tasks/${taskId}`,
          ]
        );
      }

      importedTasks.push({
        id: taskId,
        title: r.title,
        priority: r.priority,
        status: r.status,
        assigneeName: r.assigneeName,
        dueDate: r.dueDate ? r.dueDate.toISOString().slice(0, 10) : null,
      });
    }

    const recRes = await conn.query(
      `INSERT INTO csv_import_records (project_id, uploaded_by_id, file_name, total_rows, success_count, failed_count, status, errors_json, imported_tasks_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7::import_status, $8::jsonb, $9::jsonb)
       RETURNING id, file_name AS "fileName", total_rows AS "totalRows",
                 success_count AS "successCount", failed_count AS "failedCount",
                 status, errors_json AS "errors", imported_tasks_json AS "importedTasks",
                 created_at AS "createdAt"`,
      [
        projectId,
        user.id,
        fileName,
        totalRows,
        importedTasks.length,
        errors.length,
        status,
        JSON.stringify(errors),
        JSON.stringify(importedTasks),
      ]
    );
    return recRes.rows[0];
  });

  return NextResponse.json({ record }, { status: 201 });
}
