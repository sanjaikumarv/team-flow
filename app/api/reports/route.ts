import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getAccessibleProjectIds } from "@/lib/access";
import { buildAnalyticsData } from "@/lib/analytics";
import { query } from "@/db";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const projectId = url.searchParams.get("projectId");
  const accessible = await getAccessibleProjectIds(user);
  const analytics = await buildAnalyticsData(accessible, projectId);

  const historyRes = await query(
    `SELECT r.id, r.report_type AS "reportType", r.title, r.format,
            r.filters_json AS "filters", r.summary_json AS "summary",
            r.created_at AS "createdAt", u.name AS "generatedByName"
     FROM generated_reports r
     INNER JOIN users u ON u.id = r.generated_by_id
     ${user.role === "ADMIN" ? "" : "WHERE r.generated_by_id = $1"}
     ORDER BY r.created_at DESC
     LIMIT 20`,
    user.role === "ADMIN" ? [] : [user.id]
  );

  return NextResponse.json({
    ...analytics,
    reportHistory: historyRes.rows,
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const reportType = String(body.reportType || "FULL_ANALYTICS");
  const title = String(body.title || "TeamFlow Analytics Snapshot");
  const projectId = body.projectId ? String(body.projectId) : null;

  const accessible = await getAccessibleProjectIds(user);
  const analytics = await buildAnalyticsData(accessible, projectId);

  const savedRes = await query(
    `INSERT INTO generated_reports (generated_by_id, report_type, title, format, filters_json, summary_json)
     VALUES ($1, $2, $3, 'SNAPSHOT', $4::jsonb, $5::jsonb)
     RETURNING id, report_type AS "reportType", title, format, summary_json AS "summary", created_at AS "createdAt"`,
    [
      user.id,
      reportType,
      title,
      JSON.stringify({ projectId }),
      JSON.stringify(analytics.overview),
    ]
  );

  return NextResponse.json({ report: savedRes.rows[0] }, { status: 201 });
}
