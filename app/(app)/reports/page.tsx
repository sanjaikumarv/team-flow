"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Avatar, RoleBadge } from "@/components/AppShell";
import {
  PriorityBadge,
  ProgressBar,
  StatusBadge,
  formatDate,
} from "@/components/Badges";
import { useToast } from "@/components/ToastProvider";
import { IconDownload } from "@/components/Icons";

interface ReportsResponse {
  overview: {
    totalProjects: number;
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    overdueTasks: number;
    completionRate: number;
    highPriorityTasks: number;
    mediumPriorityTasks: number;
    lowPriorityTasks: number;
  };
  projectProgress: Array<{
    id: string;
    name: string;
    teamName: string;
    managerName: string;
    status: string;
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    overdueTasks: number;
    progress: number;
  }>;
  memberWorkload: Array<{
    userId: string;
    name: string;
    email: string;
    role: string;
    avatarColor: string;
    avatarUrl?: string;
    assignedTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    pendingTasks: number;
    overdueTasks: number;
    completionRate: number;
  }>;
  overdueAndPending: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    dueDate: string | null;
    projectId: string;
    projectName: string;
    assigneeName: string | null;
    isOverdue: boolean;
  }>;
  reportHistory: Array<{
    id: string;
    reportType: string;
    title: string;
    format: string;
    generatedByName: string;
    createdAt: string;
  }>;
}

export default function ReportsPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingSnapshot, setSavingSnapshot] = useState(false);

  const load = useCallback(async () => {
    try {
      const qs = selectedProjectId ? `?projectId=${selectedProjectId}` : "";
      const [repRes, projRes] = await Promise.all([
        fetch(`/api/reports${qs}`, { cache: "no-store" }),
        fetch("/api/projects", { cache: "no-store" }),
      ]);
      if (repRes.ok) {
        setData(await repRes.json());
      }
      if (projRes.ok) {
        const pj = await projRes.json();
        setProjects(pj.projects || []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    let active = true;
    const qs = selectedProjectId ? `?projectId=${selectedProjectId}` : "";
    Promise.all([
      fetch(`/api/reports${qs}`, { cache: "no-store" }),
      fetch("/api/projects", { cache: "no-store" }),
    ])
      .then(async ([repRes, projRes]) => {
        if (!active) return;
        if (repRes.ok) {
          const rj = await repRes.json();
          if (active) setData(rj);
        }
        if (projRes.ok) {
          const pj = await projRes.json();
          if (active) setProjects(pj.projects || []);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedProjectId]);

  const handleExport = async (format: "csv" | "pdf") => {
    const qs = new URLSearchParams({ format, type: "FULL_ANALYTICS" });
    if (selectedProjectId) qs.set("projectId", selectedProjectId);
    const link = document.createElement("a");
    link.href = `/api/reports/export?${qs.toString()}`;
    link.download = `teamflow-report.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast(`Exporting ${format.toUpperCase()} report...`, "success");
    setTimeout(load, 1000);
  };

  const handleSaveSnapshot = async () => {
    setSavingSnapshot(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportType: "FULL_ANALYTICS",
          title: selectedProjectId
            ? "Filtered Project Analytics Snapshot"
            : "Workspace Analytics Snapshot",
          projectId: selectedProjectId || null,
        }),
      });
      if (!res.ok) {
        showToast("Failed to save report snapshot", "error");
        return;
      }
      showToast("Report snapshot saved to database", "success");
      load();
    } finally {
      setSavingSnapshot(false);
    }
  };

  if (loading || !data) {
    return <div className="h-80 bg-white rounded-2xl border border-slate-200 animate-pulse" />;
  }

  const { overview, projectProgress, memberWorkload, overdueAndPending, reportHistory } =
    data;

  const totalByStatus = Math.max(1, overview.totalTasks);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports &amp; Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Project progress, task completion metrics, team workload, and CSV/PDF exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Accessible Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSaveSnapshot}
            disabled={savingSnapshot}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            {savingSnapshot ? "Saving..." : "Save Snapshot"}
          </button>

          <button
            type="button"
            onClick={() => handleExport("csv")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            <IconDownload className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => handleExport("pdf")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
          >
            <IconDownload className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: "Projects", value: overview.totalProjects, color: "text-indigo-600" },
          { label: "Total Tasks", value: overview.totalTasks, color: "text-slate-900" },
          { label: "Completed", value: overview.completedTasks, color: "text-emerald-600" },
          { label: "Pending + Active", value: overview.pendingTasks + overview.inProgressTasks, color: "text-amber-600" },
          { label: "Overdue Tasks", value: overview.overdueTasks, color: "text-rose-600" },
        ].map((k) => (
          <div key={k.label} className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className={`text-2xl font-bold mt-1.5 ${k.color}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Task Completion & Priority Breakdown Charts */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Task Completion Statistics</h2>
            <span className="text-lg font-bold text-indigo-600">
              {overview.completionRate}%
            </span>
          </div>
          {[
            {
              label: "Completed",
              count: overview.completedTasks,
              bar: "bg-emerald-500",
            },
            {
              label: "In Progress",
              count: overview.inProgressTasks,
              bar: "bg-sky-500",
            },
            {
              label: "Pending",
              count: overview.pendingTasks,
              bar: "bg-amber-500",
            },
            {
              label: "Overdue (Open)",
              count: overview.overdueTasks,
              bar: "bg-rose-500",
            },
          ].map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-700">{row.label}</span>
                <span className="text-slate-900 font-semibold">{row.count}</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-2.5 rounded-full ${row.bar}`}
                  style={{ width: `${Math.round((row.count / totalByStatus) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-bold text-slate-900">Tasks by Priority</h2>
          {[
            {
              label: "High Priority",
              count: overview.highPriorityTasks,
              bar: "bg-rose-500",
            },
            {
              label: "Medium Priority",
              count: overview.mediumPriorityTasks,
              bar: "bg-amber-500",
            },
            {
              label: "Low Priority",
              count: overview.lowPriorityTasks,
              bar: "bg-slate-400",
            },
          ].map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-700">{row.label}</span>
                <span className="text-slate-900 font-semibold">{row.count}</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-2.5 rounded-full ${row.bar}`}
                  style={{ width: `${Math.round((row.count / totalByStatus) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Project Progress Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900">Project Progress Report</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
              <tr>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4">Team</th>
                <th className="py-3 px-4">Manager</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Tasks (Done / Total)</th>
                <th className="py-3 px-4">Overdue</th>
                <th className="py-3 px-4 w-44">Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projectProgress.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No project data available.
                  </td>
                </tr>
              ) : (
                projectProgress.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold">
                      <Link
                        href={`/projects/${p.id}`}
                        className="text-indigo-600 hover:underline"
                      >
                        {p.name}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{p.teamName}</td>
                    <td className="py-3 px-4 text-slate-600">{p.managerName}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="py-3 px-4 font-medium">
                      {p.completedTasks} / {p.totalTasks}
                    </td>
                    <td className="py-3 px-4 font-semibold text-rose-600">
                      {p.overdueTasks}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <ProgressBar value={p.progress} />
                        </div>
                        <span className="text-xs font-bold w-9 text-right">
                          {p.progress}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Team Member Workload */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900">Tasks Assigned per Team Member</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
              <tr>
                <th className="py-3 px-4">Team Member</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Assigned</th>
                <th className="py-3 px-4">Completed</th>
                <th className="py-3 px-4">In Progress</th>
                <th className="py-3 px-4">Pending</th>
                <th className="py-3 px-4">Overdue</th>
                <th className="py-3 px-4">Completion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {memberWorkload.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No assigned tasks yet.
                  </td>
                </tr>
              ) : (
                memberWorkload.map((m) => (
                  <tr key={m.userId}>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={m.name}
                          color={m.avatarColor}
                          avatarUrl={m.avatarUrl}
                          size="sm"
                        />
                        <div>
                          <p className="font-semibold text-slate-900">{m.name}</p>
                          <p className="text-xs text-slate-400">{m.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <RoleBadge role={m.role} />
                    </td>
                    <td className="py-3 px-4 font-bold">{m.assignedTasks}</td>
                    <td className="py-3 px-4 text-emerald-700 font-semibold">
                      {m.completedTasks}
                    </td>
                    <td className="py-3 px-4 text-sky-700 font-semibold">
                      {m.inProgressTasks}
                    </td>
                    <td className="py-3 px-4 text-amber-700 font-semibold">
                      {m.pendingTasks}
                    </td>
                    <td className="py-3 px-4 text-rose-700 font-semibold">
                      {m.overdueTasks}
                    </td>
                    <td className="py-3 px-4 font-bold text-indigo-600">
                      {m.completionRate}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending & Overdue Tasks */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-900">
              Pending &amp; Overdue Tasks ({overdueAndPending.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {overdueAndPending.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                No pending or overdue tasks!
              </div>
            ) : (
              overdueAndPending.map((t) => (
                <Link
                  key={t.id}
                  href={`/tasks/${t.id}`}
                  className="px-5 py-3 hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 truncate">
                      {t.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t.projectName} · {t.assigneeName || "Unassigned"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <PriorityBadge priority={t.priority} />
                    <span
                      className={`text-xs font-semibold ${
                        t.isOverdue ? "text-rose-600" : "text-slate-500"
                      }`}
                    >
                      {t.isOverdue ? "OVERDUE · " : ""}
                      {formatDate(t.dueDate)}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Generated Reports History */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-900">Generated Reports History</h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {reportHistory.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                Export a CSV/PDF or save a snapshot to see report history.
              </div>
            ) : (
              reportHistory.map((r) => (
                <div
                  key={r.id}
                  className="px-5 py-3 flex items-center justify-between text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{r.title}</p>
                    <p className="text-xs text-slate-500">
                      By {r.generatedByName} · {new Date(r.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {r.format}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
