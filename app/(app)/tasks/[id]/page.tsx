"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Avatar, RoleBadge } from "@/components/AppShell";
import {
  PriorityBadge,
  StatusBadge,
  formatDate,
  isTaskOverdue,
} from "@/components/Badges";
import { useToast } from "@/components/ToastProvider";
import { IconTrash } from "@/components/Icons";

interface TaskDetailData {
  task: {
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
    createdByName: string;
    updatedByName: string;
    createdAt: string;
    updatedAt: string;
  };
  comments: Array<{
    id: string;
    content: string;
    createdAt: string;
    authorName: string;
    authorRole: string;
    authorColor: string;
    authorAvatarUrl?: string;
  }>;
  activities: Array<{
    id: string;
    action: string;
    summary: string;
    oldValue: string | null;
    newValue: string | null;
    createdAt: string;
    actorName: string;
    actorColor: string;
    actorAvatarUrl?: string;
  }>;
  projectMembers: Array<{ id: string; name: string; email: string }>;
  permissions: {
    canEdit: boolean;
    canDelete: boolean;
    canReassign: boolean;
  };
}

export default function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { showToast } = useToast();

  const [data, setData] = useState<TaskDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const [form, setForm] = useState({
    title: "",
    description: "",
    priority: "MEDIUM",
    status: "PENDING",
    dueDate: "",
    assigneeId: "",
  });

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/tasks/${id}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Task unavailable", "error");
        router.push("/tasks");
        return;
      }
      setData(json);
      setForm({
        title: json.task.title,
        description: json.task.description || "",
        priority: json.task.priority,
        status: json.task.status,
        dueDate: json.task.dueDate
          ? new Date(json.task.dueDate).toISOString().slice(0, 10)
          : "",
        assigneeId: json.task.assigneeId || "",
      });
    } finally {
      setLoading(false);
    }
  }, [id, router, showToast]);

  useEffect(() => {
    let active = true;
    fetch(`/api/tasks/${id}`, { cache: "no-store" })
      .then(async (res) => {
        if (!active) return;
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          showToast(json.error || "Task unavailable", "error");
          router.push("/tasks");
          return;
        }
        setData(json);
        setForm({
          title: json.task.title,
          description: json.task.description || "",
          priority: json.task.priority,
          status: json.task.status,
          dueDate: json.task.dueDate
            ? new Date(json.task.dueDate).toISOString().slice(0, 10)
            : "",
          assigneeId: json.task.assigneeId || "",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, router, showToast]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: form.title,
        description: form.description,
        priority: form.priority,
        status: form.status,
        dueDate: form.dueDate || null,
      };
      if (data?.permissions.canReassign) {
        payload.assigneeId = form.assigneeId || null;
      }
      const res = await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to update task", "error");
        return;
      }
      showToast("Task updated and activity recorded", "success");
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Delete this task permanently?")) return;
    const res = await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json();
      showToast(json.error || "Failed to delete task", "error");
      return;
    }
    showToast("Task deleted", "info");
    router.push("/tasks");
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setPostingComment(true);
    try {
      const res = await fetch(`/api/tasks/${id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to add comment", "error");
        return;
      }
      setCommentText("");
      showToast("Comment posted", "success");
      load();
    } finally {
      setPostingComment(false);
    }
  };

  if (loading || !data) {
    return <div className="h-72 bg-white rounded-2xl border border-slate-200 animate-pulse" />;
  }

  const overdue = isTaskOverdue(data.task.dueDate, data.task.status);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600">
            <Link href="/tasks" className="hover:underline">
              Tasks
            </Link>
            <span>/</span>
            <Link href={`/projects/${data.task.projectId}`} className="hover:underline">
              {data.task.projectName}
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
            <h1 className="text-2xl font-bold text-slate-900">{data.task.title}</h1>
            <PriorityBadge priority={data.task.priority} />
            <StatusBadge status={data.task.status} />
            {overdue && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                OVERDUE
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">
            Created by <span className="font-semibold text-slate-700">{data.task.createdByName}</span>{" "}
            on {formatDate(data.task.createdAt)} · Last updated by{" "}
            <span className="font-semibold text-slate-700">{data.task.updatedByName}</span>{" "}
            on {new Date(data.task.updatedAt).toLocaleString()}
          </p>
        </div>

        {data.permissions.canDelete && (
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold shrink-0"
          >
            <IconTrash className="w-4 h-4" />
            Delete Task
          </button>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Left: Edit Form + Comments */}
        <div className="lg:col-span-2 space-y-6">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
          >
            <h2 className="font-bold text-slate-900">Task Details</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Title
              </label>
              <input
                type="text"
                required
                disabled={!data.permissions.canEdit}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Description
              </label>
              <textarea
                rows={4}
                disabled={!data.permissions.canEdit}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Status
                </label>
                <select
                  disabled={!data.permissions.canEdit}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white disabled:bg-slate-50"
                >
                  <option value="PENDING">Pending</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="COMPLETED">Completed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Priority
                </label>
                <select
                  disabled={!data.permissions.canEdit}
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white disabled:bg-slate-50"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  disabled={!data.permissions.canEdit}
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Assignee
                </label>
                <select
                  disabled={!data.permissions.canReassign}
                  value={form.assigneeId}
                  onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white disabled:bg-slate-50"
                >
                  <option value="">Unassigned</option>
                  {data.projectMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {data.permissions.canEdit && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                >
                  {saving ? "Saving..." : "Save Task Changes"}
                </button>
              </div>
            )}
          </form>

          {/* Comments Discussion */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-bold text-slate-900">
              Discussion &amp; Comments ({data.comments.length})
            </h2>

            <div className="space-y-3">
              {data.comments.length === 0 ? (
                <p className="text-sm text-slate-500 py-2">
                  No comments yet. Start the discussion below.
                </p>
              ) : (
                data.comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-slate-50 border border-slate-100 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Avatar
                          name={c.authorName}
                          color={c.authorColor}
                          avatarUrl={c.authorAvatarUrl}
                          size="sm"
                        />
                        <span className="text-sm font-semibold text-slate-900">
                          {c.authorName}
                        </span>
                        <RoleBadge role={c.authorRole} />
                      </div>
                      <span className="text-xs text-slate-400">
                        {new Date(c.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 whitespace-pre-wrap">
                      {c.content}
                    </p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddComment} className="space-y-3 pt-2 border-t border-slate-100">
              <textarea
                rows={3}
                required
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment or status update for your team..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={postingComment}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
                >
                  {postingComment ? "Posting..." : "Post Comment"}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: Activity History */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 h-fit space-y-4">
          <h2 className="font-bold text-slate-900">
            Activity History ({data.activities.length})
          </h2>
          <div className="space-y-4">
            {data.activities.map((act) => (
              <div key={act.id} className="flex gap-3 text-sm">
                <Avatar
                  name={act.actorName}
                  color={act.actorColor}
                  avatarUrl={act.actorAvatarUrl}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-slate-800 leading-snug">{act.summary}</p>
                  {act.oldValue && act.newValue && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      {act.oldValue} → <span className="font-semibold">{act.newValue}</span>
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400 mt-1">
                    {new Date(act.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
