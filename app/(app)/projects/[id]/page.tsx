"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Avatar, RoleBadge } from "@/components/AppShell";
import {
  PriorityBadge,
  ProgressBar,
  StatusBadge,
  formatDate,
  isTaskOverdue,
} from "@/components/Badges";
import { useToast } from "@/components/ToastProvider";
import { IconClose, IconPlus, IconTrash } from "@/components/Icons";

interface ProjectDetailData {
  project: {
    id: string;
    teamId: string;
    teamName: string;
    name: string;
    description: string;
    status: string;
    startDate: string;
    endDate: string;
    managerId: string;
    managerName: string;
    createdByName: string;
    totalTasks: number;
    completedTasks: number;
    progress: number;
  };
  canManage: boolean;
  members: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    avatarColor: string;
    avatarUrl?: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    dueDate: string | null;
    assigneeName: string | null;
    updatedByName: string;
  }>;
}

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { showToast } = useToast();

  const [data, setData] = useState<ProjectDetailData | null>(null);
  const [allUsers, setAllUsers] = useState<Array<{ id: string; name: string; email: string; role: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [addMemberId, setAddMemberId] = useState("");

  const [showEdit, setShowEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    description: "",
    status: "ACTIVE",
    startDate: "",
    endDate: "",
    managerId: "",
  });

  const [showNewTask, setShowNewTask] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    priority: "MEDIUM",
    status: "PENDING",
    dueDate: "",
    assigneeId: "",
  });

  const load = useCallback(async () => {
    try {
      const [pRes, uRes] = await Promise.all([
        fetch(`/api/projects/${id}`, { cache: "no-store" }),
        fetch("/api/users", { cache: "no-store" }),
      ]);
      const pJson = await pRes.json();
      if (!pRes.ok) {
        showToast(pJson.error || "Project not accessible", "error");
        router.push("/projects");
        return;
      }
      setData(pJson);
      setEditForm({
        name: pJson.project.name,
        description: pJson.project.description || "",
        status: pJson.project.status,
        startDate: new Date(pJson.project.startDate).toISOString().slice(0, 10),
        endDate: new Date(pJson.project.endDate).toISOString().slice(0, 10),
        managerId: pJson.project.managerId,
      });
      if (uRes.ok) {
        const uJson = await uRes.json();
        setAllUsers(uJson.users || []);
      }
    } finally {
      setLoading(false);
    }
  }, [id, router, showToast]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/projects/${id}`, { cache: "no-store" }),
      fetch("/api/users", { cache: "no-store" }),
    ])
      .then(async ([pRes, uRes]) => {
        if (!active) return;
        const pJson = await pRes.json();
        if (!active) return;
        if (!pRes.ok) {
          showToast(pJson.error || "Project not accessible", "error");
          router.push("/projects");
          return;
        }
        setData(pJson);
        setEditForm({
          name: pJson.project.name,
          description: pJson.project.description || "",
          status: pJson.project.status,
          startDate: new Date(pJson.project.startDate).toISOString().slice(0, 10),
          endDate: new Date(pJson.project.endDate).toISOString().slice(0, 10),
          managerId: pJson.project.managerId,
        });
        if (uRes.ok) {
          const uJson = await uRes.json();
          if (active) setAllUsers(uJson.users || []);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, router, showToast]);

  const handleEditProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editForm),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Failed to update project", "error");
      return;
    }
    showToast("Project updated", "success");
    setShowEdit(false);
    load();
  };

  const handleDeleteProject = async () => {
    if (!confirm("Delete this project and all its tasks?")) return;
    const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json();
      showToast(json.error || "Failed to delete project", "error");
      return;
    }
    showToast("Project deleted", "info");
    router.push("/projects");
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addMemberId) return;
    const res = await fetch(`/api/projects/${id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: addMemberId }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Failed to add member", "error");
      return;
    }
    showToast("Member added to project", "success");
    setAddMemberId("");
    load();
  };

  const handleRemoveMember = async (userId: string) => {
    const res = await fetch(`/api/projects/${id}/members/${userId}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Failed to remove member", "error");
      return;
    }
    showToast("Member removed from project", "info");
    load();
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: id,
        title: taskForm.title,
        description: taskForm.description,
        priority: taskForm.priority,
        status: taskForm.status,
        dueDate: taskForm.dueDate || null,
        assigneeId: taskForm.assigneeId || null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Failed to create task", "error");
      return;
    }
    showToast("Task created", "success");
    setShowNewTask(false);
    setTaskForm({
      title: "",
      description: "",
      priority: "MEDIUM",
      status: "PENDING",
      dueDate: "",
      assigneeId: "",
    });
    load();
  };

  if (loading || !data) {
    return <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />;
  }

  const memberIds = new Set(data.members.map((m) => m.id));
  const addableUsers = allUsers.filter((u) => !memberIds.has(u.id));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600">
              <Link href="/projects" className="hover:underline">
                Projects
              </Link>
              <span>/</span>
              <Link href={`/teams/${data.project.teamId}`} className="hover:underline">
                {data.project.teamName}
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-1.5">
              <h1 className="text-2xl font-bold text-slate-900">{data.project.name}</h1>
              <StatusBadge status={data.project.status} />
            </div>
            <p className="text-sm text-slate-600 mt-1.5">
              {data.project.description || "No description provided."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowNewTask(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              <IconPlus className="w-4 h-4" />
              New Task
            </button>
            {data.canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setShowEdit(true)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  Edit Project
                </button>
                <button
                  type="button"
                  onClick={handleDeleteProject}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-rose-200 hover:bg-rose-50 text-xs font-semibold text-rose-700"
                >
                  <IconTrash className="w-3.5 h-3.5" />
                  Delete
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-sm">
          <div>
            <span className="text-xs text-slate-500">Project Manager</span>
            <p className="font-semibold text-slate-900">{data.project.managerName}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500">Schedule</span>
            <p className="font-semibold text-slate-900">
              {formatDate(data.project.startDate)} → {formatDate(data.project.endDate)}
            </p>
          </div>
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-500">
                Completion ({data.project.completedTasks}/{data.project.totalTasks} tasks)
              </span>
              <span className="font-bold text-indigo-600">{data.project.progress}%</span>
            </div>
            <ProgressBar value={data.project.progress} />
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Tasks Table */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">
              Project Tasks ({data.tasks.length})
            </h2>
            <Link
              href={`/tasks?projectId=${data.project.id}`}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Open in Task Board →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data.tasks.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No tasks in this project yet.
              </div>
            ) : (
              data.tasks.map((t) => (
                <Link
                  key={t.id}
                  href={`/tasks/${t.id}`}
                  className="px-5 py-3.5 hover:bg-slate-50 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 truncate">
                      {t.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Assignee: {t.assigneeName || "Unassigned"} · Updated by {t.updatedByName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs ${
                        isTaskOverdue(t.dueDate, t.status)
                          ? "text-rose-600 font-semibold"
                          : "text-slate-500"
                      }`}
                    >
                      {formatDate(t.dueDate)}
                    </span>
                    <PriorityBadge priority={t.priority} />
                    <StatusBadge status={t.status} />
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Project Members */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden h-fit">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-900">
              Project Members ({data.members.length})
            </h2>
          </div>
          {data.canManage && (
            <form
              onSubmit={handleAddMember}
              className="p-4 border-b border-slate-100 flex gap-2"
            >
              <select
                value={addMemberId}
                onChange={(e) => setAddMemberId(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs bg-white min-w-0"
              >
                <option value="">Add team member...</option>
                {addableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!addMemberId}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50"
              >
                Add
              </button>
            </form>
          )}
          <div className="divide-y divide-slate-100">
            {data.members.map((m) => (
              <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    name={m.name}
                    color={m.avatarColor}
                    avatarUrl={m.avatarUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {m.name}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{m.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <RoleBadge role={m.role} />
                  {data.canManage && m.id !== data.project.managerId && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m.id)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600"
                    >
                      <IconTrash className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Edit Project Modal */}
      {showEdit && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit Project</h2>
              <button type="button" onClick={() => setShowEdit(false)}>
                <IconClose className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleEditProject} className="space-y-3">
              <input
                type="text"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={2}
                value={editForm.description}
                onChange={(e) =>
                  setEditForm({ ...editForm, description: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  required
                  value={editForm.startDate}
                  onChange={(e) =>
                    setEditForm({ ...editForm, startDate: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="date"
                  required
                  value={editForm.endDate}
                  onChange={(e) => setEditForm({ ...editForm, endDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="PLANNING">Planning</option>
                  <option value="ACTIVE">Active</option>
                  <option value="ON_HOLD">On Hold</option>
                  <option value="COMPLETED">Completed</option>
                </select>
                <select
                  value={editForm.managerId}
                  onChange={(e) =>
                    setEditForm({ ...editForm, managerId: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {allUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEdit(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Task Modal */}
      {showNewTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Create Task</h2>
              <button type="button" onClick={() => setShowNewTask(false)}>
                <IconClose className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateTask} className="space-y-3">
              <input
                type="text"
                required
                minLength={2}
                placeholder="Task title"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                placeholder="Task description..."
                value={taskForm.description}
                onChange={(e) =>
                  setTaskForm({ ...taskForm, description: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={taskForm.priority}
                  onChange={(e) =>
                    setTaskForm({ ...taskForm, priority: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="LOW">Low Priority</option>
                  <option value="MEDIUM">Medium Priority</option>
                  <option value="HIGH">High Priority</option>
                </select>
                <select
                  value={taskForm.status}
                  onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="PENDING">Pending</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="COMPLETED">Completed</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  value={taskForm.dueDate}
                  onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={taskForm.assigneeId}
                  onChange={(e) =>
                    setTaskForm({ ...taskForm, assigneeId: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Unassigned</option>
                  {data.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewTask(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold"
                >
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
