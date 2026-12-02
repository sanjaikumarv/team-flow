import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getAccessibleProjectIds } from "@/lib/access";
import { buildAnalyticsData } from "@/lib/analytics";
import { toCsv } from "@/lib/csv";
import { generateReportPdf } from "@/lib/pdf";
import { query } from "@/db";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const format = (url.searchParams.get("format") || "csv").toLowerCase();
  const projectId = url.searchParams.get("projectId");
  const reportType = url.searchParams.get("type") || "FULL_ANALYTICS";

  const accessible = await getAccessibleProjectIds(user);
  const analytics = await buildAnalyticsData(accessible, projectId);

  const title =
    reportType === "PROJECT_PROGRESS"
      ? "Project Progress Report"
      : reportType === "TEAM_WORKLOAD"
      ? "Team Member Workload Report"
      : "TeamFlow Project & Task Analytics Report";

  await query(
    `INSERT INTO generated_reports (generated_by_id, report_type, title, format, filters_json, summary_json)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)`,
    [
      user.id,
      reportType,
      title,
      format.toUpperCase(),
      JSON.stringify({ projectId }),
      JSON.stringify(analytics.overview),
    ]
  );

  if (format === "pdf") {
    const pdfBuffer = generateReportPdf({
      title,
      subtitle: projectId
        ? "Filtered Project Analytics"
        : `Organization & Workspace Summary (${user.role})`,
      generatedBy: user.name,
      generatedAt: new Date().toLocaleString("en-US"),
      kpis: [
        { label: "Total Projects", value: String(analytics.overview.totalProjects) },
        { label: "Total Tasks", value: String(analytics.overview.totalTasks) },
        { label: "Completed", value: String(analytics.overview.completedTasks) },
        { label: "Overdue", value: String(analytics.overview.overdueTasks) },
        { label: "Completion", value: `${analytics.overview.completionRate}%` },
      ],
      sections: [
        {
          heading: "Project Progress Breakdown",
          columns: [
            { header: "Project", width: 150 },
            { header: "Team", width: 100 },
            { header: "Manager", width: 95 },
            { header: "Status", width: 65 },
            { header: "Done / Total", width: 62 },
            { header: "Progress", width: 60 },
          ],
          rows: analytics.projectProgress.map((p) => [
            p.name,
            p.teamName,
            p.managerName,
            p.status,
            `${p.completedTasks}/${p.totalTasks}`,
            `${p.progress}%`,
          ]),
        },
        {
          heading: "Tasks Assigned by Team Member",
          columns: [
            { header: "Member", width: 150 },
            { header: "Role", width: 70 },
            { header: "Assigned", width: 72 },
            { header: "Completed", width: 75 },
            { header: "Pending", width: 65 },
            { header: "Overdue", width: 60 },
            { header: "Rate", width: 40 },
          ],
          rows: analytics.memberWorkload.map((m) => [
            m.name,
            m.role,
            String(m.assignedTasks),
            String(m.completedTasks),
            String(m.pendingTasks),
            String(m.overdueTasks),
            `${m.completionRate}%`,
          ]),
        },
        {
          heading: "Pending & Overdue Tasks",
          columns: [
            { header: "Task Title", width: 180 },
            { header: "Project", width: 115 },
            { header: "Assignee", width: 95 },
            { header: "Priority", width: 62 },
            { header: "Due Date", width: 80 },
          ],
          rows: (analytics.overdueAndPending as Array<{
            title: string;
            projectName: string;
            assigneeName: string | null;
            priority: string;
            dueDate: string | Date | null;
            isOverdue: boolean;
          }>).slice(0, 25).map((t) => [
            t.title,
            t.projectName,
            t.assigneeName || "Unassigned",
            t.priority,
            t.dueDate
              ? `${new Date(t.dueDate).toISOString().slice(0, 10)}${t.isOverdue ? " !" : ""}`
              : "No date",
          ]),
        },
      ],
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="teamflow-report-${Date.now()}.pdf"`,
      },
    });
  }

  // CSV export combining Project Progress, Member Workload, and Open Tasks
  const csvHeaders = [
    "Section",
    "Name / Title",
    "Team / Project",
    "Owner / Assignee",
    "Status",
    "Priority / Role",
    "Total / Due Date",
    "Completed",
    "Pending",
    "Overdue",
    "Completion %",
  ];
  const csvRows: Array<Array<unknown>> = [];

  for (const p of analytics.projectProgress) {
    csvRows.push([
      "Project Progress",
      p.name,
      p.teamName,
      p.managerName,
      p.status,
      "-",
      p.totalTasks,
      p.completedTasks,
      p.pendingTasks,
      p.overdueTasks,
      `${p.progress}%`,
    ]);
  }
  for (const m of analytics.memberWorkload) {
    csvRows.push([
      "Member Workload",
      m.name,
      m.email,
      m.name,
      "-",
      m.role,
      m.assignedTasks,
      m.completedTasks,
      m.pendingTasks,
      m.overdueTasks,
      `${m.completionRate}%`,
    ]);
  }
  for (const t of analytics.overdueAndPending as Array<{
    title: string;
    projectName: string;
    assigneeName: string | null;
    status: string;
    priority: string;
    dueDate: string | Date | null;
    isOverdue: boolean;
  }>) {
    csvRows.push([
      t.isOverdue ? "Overdue Task" : "Pending Task",
      t.title,
      t.projectName,
      t.assigneeName || "Unassigned",
      t.status,
      t.priority,
      t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : "None",
      "-",
      "-",
      t.isOverdue ? "YES" : "NO",
      "-",
    ]);
  }

  const csvBody = toCsv(csvHeaders, csvRows);
  return new NextResponse(csvBody, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="teamflow-report-${Date.now()}.csv"`,
    },
  });
}
