"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/ToastProvider";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { IconDownload, IconUpload } from "@/components/Icons";

interface ImportRecord {
  id: string;
  projectId: string;
  projectName?: string;
  fileName: string;
  totalRows: number;
  successCount: number;
  failedCount: number;
  status: "COMPLETED" | "PARTIAL" | "FAILED";
  errors: Array<{ row: number; title?: string; error: string }>;
  importedTasks: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    assigneeName?: string | null;
    dueDate?: string | null;
  }>;
  createdAt: string;
  uploadedByName?: string;
}

export default function BulkImportPage() {
  const { hasPerm } = useAuth();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [projectId, setProjectId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [latestResult, setLatestResult] = useState<ImportRecord | null>(null);
  const [history, setHistory] = useState<ImportRecord[]>([]);

  const loadHistory = useCallback(async () => {
    const res = await fetch("/api/tasks/import", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setHistory(json.records || []);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const pRes = await fetch("/api/projects", { cache: "no-store" });
      if (pRes.ok) {
        const pj = await pRes.json();
        setProjects(pj.projects || []);
        if (pj.projects?.[0]?.id) setProjectId(pj.projects[0].id);
      }
      loadHistory();
    })();
  }, [loadHistory]);

  const downloadTemplate = () => {
    const sample = [
      "title,description,priority,status,due_date,assignee_email",
      "Setup CI/CD Pipeline,Configure automated build and tests,HIGH,PENDING,2026-12-20,member@teamflow.dev",
      "Write API Documentation,Document all REST endpoints,MEDIUM,IN_PROGRESS,2026-12-25,manager@teamflow.dev",
      "Invalid Example Row,,URGENT,PENDING,not-a-date,unknown@example.com",
    ].join("\r\n");
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "teamflow-tasks-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] || null;
    setFile(selected);
    if (selected) {
      const text = await selected.text();
      setCsvText(text);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      showToast("Please select a target project", "error");
      return;
    }
    if (!csvText.trim() && !file) {
      showToast("Please upload a CSV file or paste CSV data", "error");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("projectId", projectId);
      if (file) {
        formData.append("file", file);
      } else {
        formData.append("csvText", csvText);
      }

      const res = await fetch("/api/tasks/import", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Import failed", "error");
        return;
      }
      setLatestResult(json.record);
      showToast(
        `Import ${json.record.status}: ${json.record.successCount} imported, ${json.record.failedCount} failed`,
        json.record.failedCount > 0 ? "info" : "success"
      );
      loadHistory();
    } finally {
      setSubmitting(false);
    }
  };

  if (!hasPerm("tasks:import")) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <h1 className="text-xl font-bold text-slate-900">Bulk CSV Task Import</h1>
        <p className="text-sm text-slate-500">
          Only Admins and Managers have permission to bulk import tasks.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bulk CSV Task Import</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Upload a CSV file to validate and import multiple tasks into a project.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-700"
        >
          <IconDownload className="w-4 h-4" />
          Download Sample CSV
        </button>
      </div>

      {/* Upload Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5"
      >
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              Target Project
            </label>
            <select
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              Upload CSV File
            </label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1.5">
            CSV Preview / Paste CSV Content
          </label>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="title,description,priority,status,due_date,assignee_email"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono"
          />
          <p className="text-xs text-slate-500 mt-1.5">
            Columns: <code>title</code> (required), <code>description</code>,{" "}
            <code>priority</code> (LOW/MEDIUM/HIGH), <code>status</code>{" "}
            (PENDING/IN_PROGRESS/COMPLETED), <code>due_date</code> (YYYY-MM-DD),{" "}
            <code>assignee_email</code> (must be a member of the target project).
          </p>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold"
          >
            <IconUpload className="w-4 h-4" />
            {submitting ? "Validating & Importing..." : "Validate & Import Tasks"}
          </button>
        </div>
      </form>

      {/* Latest Import Result */}
      {latestResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Import Summary: {latestResult.fileName}
              </h2>
              <p className="text-sm text-slate-500">
                Processed {latestResult.totalRows} rows ·{" "}
                <span className="text-emerald-700 font-semibold">
                  {latestResult.successCount} succeeded
                </span>{" "}
                ·{" "}
                <span className="text-rose-700 font-semibold">
                  {latestResult.failedCount} failed
                </span>
              </p>
            </div>
            <StatusBadge status={latestResult.status} />
          </div>

          {latestResult.importedTasks.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-emerald-800">
                Successfully Imported Records ({latestResult.importedTasks.length})
              </h3>
              <div className="rounded-xl border border-emerald-200 overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-emerald-50 text-xs font-semibold text-emerald-900">
                    <tr>
                      <th className="py-2 px-3">Title</th>
                      <th className="py-2 px-3">Priority</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Assignee</th>
                      <th className="py-2 px-3">Due Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-100">
                    {latestResult.importedTasks.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 px-3 font-medium">
                          <Link
                            href={`/tasks/${t.id}`}
                            className="text-indigo-600 hover:underline"
                          >
                            {t.title}
                          </Link>
                        </td>
                        <td className="py-2 px-3">
                          <PriorityBadge priority={t.priority} />
                        </td>
                        <td className="py-2 px-3">
                          <StatusBadge status={t.status} />
                        </td>
                        <td className="py-2 px-3 text-xs text-slate-600">
                          {t.assigneeName || "Unassigned"}
                        </td>
                        <td className="py-2 px-3 text-xs text-slate-600">
                          {t.dueDate || "None"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {latestResult.errors.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-rose-800">
                Failed Records &amp; Validation Errors ({latestResult.errors.length})
              </h3>
              <div className="rounded-xl border border-rose-200 overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-rose-50 text-xs font-semibold text-rose-900">
                    <tr>
                      <th className="py-2 px-3">CSV Row</th>
                      <th className="py-2 px-3">Task Title</th>
                      <th className="py-2 px-3">Error Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-100">
                    {latestResult.errors.map((err, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-mono text-xs font-bold text-rose-700">
                          Row {err.row}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-800">
                          {err.title}
                        </td>
                        <td className="py-2 px-3 text-xs text-rose-700">{err.error}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Import History */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900">CSV Import History</h2>
        </div>
        {history.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 text-center">
            No CSV imports recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="py-3 px-4">File</th>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Uploaded By</th>
                  <th className="py-3 px-4">Total / OK / Failed</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr
                    key={h.id}
                    onClick={() => setLatestResult(h)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-3 px-4 font-medium text-slate-900">{h.fileName}</td>
                    <td className="py-3 px-4 text-slate-600">{h.projectName}</td>
                    <td className="py-3 px-4 text-slate-600">{h.uploadedByName}</td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      {h.totalRows} /{" "}
                      <span className="text-emerald-700">{h.successCount}</span> /{" "}
                      <span className="text-rose-700">{h.failedCount}</span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={h.status} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {new Date(h.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
