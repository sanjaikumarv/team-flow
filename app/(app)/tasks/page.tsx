"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Avatar } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/ToastProvider";
import {
  PriorityBadge,
  StatusBadge,
  formatDate,
  isTaskOverdue,
} from "@/components/Badges";
import {
  IconAlert,
  IconClose,
  IconMessage,
  IconPlus,
  IconSearch,
} from "@/components/Icons";

interface TaskRow {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  description: string;
  priority: "LOW" | "MEDIUM" | "HIGH";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  dueDate: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeColor: string | null;
  assigneeAvatarUrl?: string | null;
  createdByName: string;
  updatedByName: string;
  updatedAt: string;
  commentCount: number;
}

function TasksPageContent() {
  const searchParams = useSearchParams();
  const initialProjectId = searchParams.get("projectId") || "";
  const { user, hasPerm } = useAuth();
  const { showToast } = useToast();

  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [projectId, setProjectId] = useState(initialProjectId);
  const [dueFilter, setDueFilter] = useState("");
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [sortBy, setSortBy] = useState("updatedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Create Modal
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    projectId: initialProjectId,
    title: "",
    description: "",
    priority: "MEDIUM" as "LOW" | "MEDIUM" | "HIGH",
    status: "PENDING" as "PENDING" | "IN_PROGRESS" | "COMPLETED",
    dueDate: "",
    assigneeId: "",
  });

  const loadTasks = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (search) qs.set("search", search);
      if (status) qs.set("status", status);
      if (priority) qs.set("priority", priority);
      if (projectId) qs.set("projectId", projectId);
      if (dueFilter) qs.set("dueFilter", dueFilter);
      if (assignedToMe) qs.set("assignedToMe", "true");
      qs.set("sortBy", sortBy);
      qs.set("sortDir", sortDir);

      const res = await fetch(`/api/tasks?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      setTasks(json.tasks || []);
    } catch {
      showToast("Failed to load tasks", "error");
    } finally {
      setLoading(false);
    }
  }, [search, status, priority, projectId, dueFilter, assignedToMe, sortBy, sortDir, showToast]);

  useEffect(() => {
    (async () => {
      const [pRes, uRes] = await Promise.all([
        fetch("/api/projects", { cache: "no-store" }),
        fetch("/api/users", { cache: "no-store" }),
      ]);
      if (pRes.ok) {
        const pj = await pRes.json();
        setProjects(pj.projects || []);
        setForm((prev) => ({
          ...prev,
          projectId: prev.projectId || pj.projects?.[0]?.id || "",
        }));
      }
      if (uRes.ok) {
        const uj = await uRes.json();
        setUsers(uj.users || []);
      }
    })();
  }, []);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams();
    if (search) qs.set("search", search);
    if (status) qs.set("status", status);
    if (priority) qs.set("priority", priority);
    if (projectId) qs.set("projectId", projectId);
    if (dueFilter) qs.set("dueFilter", dueFilter);
    if (assignedToMe) qs.set("assignedToMe", "true");
    qs.set("sortBy", sortBy);
    qs.set("sortDir", sortDir);

    fetch(`/api/tasks?${qs.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        if (!active) return;
        const json = await res.json();
        if (active) setTasks(json.tasks || []);
      })
      .catch(() => {
        if (active) showToast("Failed to load tasks", "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, status, priority, projectId, dueFilter, assignedToMe, sortBy, sortDir, showToast]);

  const handleQuickStatus = async (
    taskId: string,
    nextStatus: "PENDING" | "IN_PROGRESS" | "COMPLETED"
  ) => {
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Cannot update task status", "error");
      return;
    }
    showToast(`Task moved to ${nextStatus.replace("_", " ")}`, "success");
    loadTasks();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          dueDate: form.dueDate || null,
          assigneeId: form.assigneeId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to create task", "error");
        return;
      }
      showToast(`Task "${form.title}" created`, "success");
      setShowCreate(false);
      setForm((prev) => ({
        ...prev,
        title: "",
        description: "",
        dueDate: "",
        assigneeId: "",
      }));
      loadTasks();
    } finally {
      setSaving(false);
    }
  };

  const kanbanColumns: Array<{
    key: "PENDING" | "IN_PROGRESS" | "COMPLETED";
    title: string;
    accent: string;
  }> = [
    { key: "PENDING", title: "Pending", accent: "border-t-amber-500" },
    { key: "IN_PROGRESS", title: "In Progress", accent: "border-t-sky-500" },
    { key: "COMPLETED", title: "Completed", accent: "border-t-emerald-500" },
  ];

  const canAssignOthers =
    hasPerm("tasks:manage_all") || hasPerm("tasks:manage_project");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tasks</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Search, filter, sort, and manage tasks across table and Kanban views.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === "table"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Table View
            </button>
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === "kanban"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Kanban View
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs"
          >
            <IconPlus className="w-4 h-4" />
            New Task
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <IconSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks by title or description..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="COMPLETED">Completed</option>
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Priorities</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={dueFilter}
              onChange={(e) => setDueFilter(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs bg-white font-medium"
            >
              <option value="">Any Due Date</option>
              <option value="overdue">Overdue</option>
              <option value="due_soon">Due Soon (48h)</option>
              <option value="has_due">Has Due Date</option>
              <option value="no_due">No Due Date</option>
            </select>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
              <input
                type="checkbox"
                checked={assignedToMe}
                onChange={(e) => setAssignedToMe(e.target.checked)}
              />
              Assigned to Me
            </label>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded-xl border border-slate-200 px-2.5 py-1.5 bg-white font-medium"
            >
              <option value="updatedAt">Recently Updated</option>
              <option value="dueDate">Due Date</option>
              <option value="priority">Priority</option>
              <option value="status">Status</option>
              <option value="createdAt">Created Date</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-semibold hover:bg-slate-50"
            >
              {sortDir === "asc" ? "↑ Asc" : "↓ Desc"}
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />
      ) : viewMode === "table" ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Task</th>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Assignee</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Updated By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {tasks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No tasks match your current filters.
                    </td>
                  </tr>
                ) : (
                  tasks.map((t) => {
                    const overdue = isTaskOverdue(t.dueDate, t.status);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <Link
                            href={`/tasks/${t.id}`}
                            className="font-semibold text-slate-900 hover:text-indigo-600 block"
                          >
                            {t.title}
                          </Link>
                          <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                            <span>By {t.createdByName}</span>
                            {t.commentCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <IconMessage className="w-3 h-3" />
                                {t.commentCount}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-slate-600">
                          <Link href={`/projects/${t.projectId}`} className="hover:underline">
                            {t.projectName}
                          </Link>
                        </td>
                        <td className="py-3.5 px-4">
                          {t.assigneeName ? (
                            <div className="flex items-center gap-2">
                              <Avatar
                                name={t.assigneeName}
                                color={t.assigneeColor || "#4f46e5"}
                                avatarUrl={t.assigneeAvatarUrl}
                                size="sm"
                              />
                              <span className="text-xs font-medium text-slate-700">
                                {t.assigneeName}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs italic text-slate-400">
                              Unassigned
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <PriorityBadge priority={t.priority} />
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            value={t.status}
                            onChange={(e) =>
                              handleQuickStatus(
                                t.id,
                                e.target.value as "PENDING" | "IN_PROGRESS" | "COMPLETED"
                              )
                            }
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold bg-white"
                          >
                            <option value="PENDING">Pending</option>
                            <option value="IN_PROGRESS">In Progress</option>
                            <option value="COMPLETED">Completed</option>
                          </select>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 ${
                              overdue ? "text-rose-600 font-semibold" : "text-slate-600"
                            }`}
                          >
                            {overdue && <IconAlert className="w-3.5 h-3.5" />}
                            {formatDate(t.dueDate)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500">
                          {t.updatedByName}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Kanban Board View */
        <div className="grid lg:grid-cols-3 gap-5">
          {kanbanColumns.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.key);
            return (
              <div
                key={col.key}
                className={`bg-slate-100/80 rounded-2xl border border-slate-200 border-t-4 ${col.accent} p-4 space-y-3`}
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-slate-900 text-sm">{col.title}</h2>
                  <span className="px-2 py-0.5 rounded-full bg-white text-xs font-bold text-slate-700 border border-slate-200">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {colTasks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">
                      No {col.title.toLowerCase()} tasks
                    </div>
                  ) : (
                    colTasks.map((t) => {
                      const overdue = isTaskOverdue(t.dueDate, t.status);
                      return (
                        <div
                          key={t.id}
                          className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/tasks/${t.id}`}
                              className="font-semibold text-sm text-slate-900 hover:text-indigo-600"
                            >
                              {t.title}
                            </Link>
                            <PriorityBadge priority={t.priority} />
                          </div>
                          <p className="text-xs text-slate-500">{t.projectName}</p>
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>{t.assigneeName || "Unassigned"}</span>
                            <span
                              className={
                                overdue ? "text-rose-600 font-semibold" : ""
                              }
                            >
                              {formatDate(t.dueDate)}
                            </span>
                          </div>
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                            <StatusBadge status={t.status} />
                            <select
                              value={t.status}
                              onChange={(e) =>
                                handleQuickStatus(
                                  t.id,
                                  e.target.value as "PENDING" | "IN_PROGRESS" | "COMPLETED"
                                )
                              }
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold bg-slate-50"
                            >
                              <option value="PENDING">Move → Pending</option>
                              <option value="IN_PROGRESS">Move → In Progress</option>
                              <option value="COMPLETED">Move → Completed</option>
                            </select>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Task Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Create New Task</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <IconClose className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            {projects.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-800">
                You need to belong to at least one project before creating tasks.
              </div>
            ) : (
              <form onSubmit={handleCreate} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Project
                  </label>
                  <select
                    required
                    value={form.projectId}
                    onChange={(e) => setForm({ ...form, projectId: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Title
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Implement SSO login flow"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Acceptance criteria and notes..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Priority
                    </label>
                    <select
                      value={form.priority}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          priority: e.target.value as "LOW" | "MEDIUM" | "HIGH",
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Status
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          status: e.target.value as
                            | "PENDING"
                            | "IN_PROGRESS"
                            | "COMPLETED",
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="PENDING">Pending</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="COMPLETED">Completed</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Due Date
                    </label>
                    <input
                      type="date"
                      value={form.dueDate}
                      onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assignee
                    </label>
                    <select
                      value={form.assigneeId}
                      onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="">Unassigned</option>
                      {(canAssignOthers ? users : user ? [user] : []).map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold"
                  >
                    {saving ? "Creating..." : "Create Task"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />
      }
    >
      <TasksPageContent />
    </Suspense>
  );
}
