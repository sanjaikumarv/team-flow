"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/ToastProvider";
import { Avatar } from "@/components/AppShell";
import { ProgressBar, StatusBadge, formatDate } from "@/components/Badges";
import { IconClose, IconFolder, IconPlus } from "@/components/Icons";

interface ProjectItem {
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
  managerColor: string;
  managerAvatarUrl?: string;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  memberCount: number;
  progress: number;
}

export default function ProjectsPage() {
  const { user, hasPerm } = useAuth();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [teams, setTeams] = useState<Array<{ id: string; name: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string; email: string; role: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState(() => ({
    teamId: "",
    name: "",
    description: "",
    status: "ACTIVE" as "PLANNING" | "ACTIVE" | "ON_HOLD" | "COMPLETED",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    managerId: "",
    memberIds: [] as string[],
  }));

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      if (teamFilter) qs.set("teamId", teamFilter);

      const [projRes, teamsRes, usersRes] = await Promise.all([
        fetch(`/api/projects?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/teams", { cache: "no-store" }),
        fetch("/api/users", { cache: "no-store" }),
      ]);
      const projJson = await projRes.json();
      setProjects(projJson.projects || []);
      if (teamsRes.ok) {
        const tJson = await teamsRes.json();
        setTeams(tJson.teams || []);
        setForm((prev) => ({
          ...prev,
          teamId: prev.teamId || tJson.teams?.[0]?.id || "",
          managerId: prev.managerId || user?.id || "",
        }));
      }
      if (usersRes.ok) {
        const uJson = await usersRes.json();
        setUsers(uJson.users || []);
      }
    } catch {
      showToast("Failed to load projects", "error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, teamFilter, user?.id, showToast]);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams();
    if (statusFilter) qs.set("status", statusFilter);
    if (teamFilter) qs.set("teamId", teamFilter);

    Promise.all([
      fetch(`/api/projects?${qs.toString()}`, { cache: "no-store" }),
      fetch("/api/teams", { cache: "no-store" }),
      fetch("/api/users", { cache: "no-store" }),
    ])
      .then(async ([projRes, teamsRes, usersRes]) => {
        if (!active) return;
        const projJson = await projRes.json();
        if (!active) return;
        setProjects(projJson.projects || []);
        if (teamsRes.ok) {
          const tJson = await teamsRes.json();
          if (active) {
            setTeams(tJson.teams || []);
            setForm((prev) => ({
              ...prev,
              teamId: prev.teamId || tJson.teams?.[0]?.id || "",
              managerId: prev.managerId || user?.id || "",
            }));
          }
        }
        if (usersRes.ok) {
          const uJson = await usersRes.json();
          if (active) setUsers(uJson.users || []);
        }
      })
      .catch(() => {
        if (active) showToast("Failed to load projects", "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter, teamFilter, user?.id, showToast]);

  const toggleMember = (uid: string) => {
    setForm((prev) => ({
      ...prev,
      memberIds: prev.memberIds.includes(uid)
        ? prev.memberIds.filter((x) => x !== uid)
        : [...prev.memberIds, uid],
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to create project", "error");
        return;
      }
      showToast(`Project "${form.name}" created`, "success");
      setShowCreate(false);
      setForm((prev) => ({ ...prev, name: "", description: "", memberIds: [] }));
      load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Projects</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track project milestones, managers, assigned members, and task completion.
          </p>
        </div>
        {hasPerm("projects:create") && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs"
          >
            <IconPlus className="w-4 h-4" />
            New Project
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          <option value="PLANNING">Planning</option>
          <option value="ACTIVE">Active</option>
          <option value="ON_HOLD">On Hold</option>
          <option value="COMPLETED">Completed</option>
        </select>

        <select
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
        >
          <option value="">All Teams</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Projects Grid */}
      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-52 bg-white rounded-2xl border border-slate-200" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <IconFolder className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-semibold text-slate-800">No projects found</p>
          <p className="text-sm text-slate-500">
            {hasPerm("projects:create")
              ? "Create a project inside one of your teams to begin tracking tasks."
              : "You have not been added to any projects yet."}
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((p) => (
            <Link
              key={p.id}
              href={`/projects/${p.id}`}
              className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-indigo-300 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-indigo-600">{p.teamName}</p>
                    <h3 className="font-bold text-slate-900 mt-0.5">{p.name}</h3>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <p className="text-sm text-slate-500 line-clamp-2">
                  {p.description || "No project description."}
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      {p.completedTasks}/{p.totalTasks} tasks completed
                    </span>
                    <span className="font-bold text-slate-800">{p.progress}%</span>
                  </div>
                  <ProgressBar value={p.progress} />
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <Avatar
                      name={p.managerName}
                      color={p.managerColor}
                      avatarUrl={p.managerAvatarUrl}
                      size="sm"
                    />
                    <span className="truncate max-w-[110px]">{p.managerName}</span>
                  </div>
                  <span>Due {formatDate(p.endDate)}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Create Project Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Create New Project</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>

            {teams.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-800">
                Please create or join a team first before creating a project.
              </div>
            ) : (
              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Team
                  </label>
                  <select
                    required
                    value={form.teamId}
                    onChange={(e) => setForm({ ...form, teamId: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Project Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Customer Portal v2"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Project goals and scope..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      required
                      value={form.startDate}
                      onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      End Date
                    </label>
                    <input
                      type="date"
                      required
                      value={form.endDate}
                      onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Project Manager
                    </label>
                    <select
                      required
                      value={form.managerId}
                      onChange={(e) => setForm({ ...form, managerId: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Status
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          status: e.target.value as
                            | "PLANNING"
                            | "ACTIVE"
                            | "ON_HOLD"
                            | "COMPLETED",
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="PLANNING">Planning</option>
                      <option value="ACTIVE">Active</option>
                      <option value="ON_HOLD">On Hold</option>
                      <option value="COMPLETED">Completed</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Add Project Members
                  </label>
                  <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 p-2 space-y-1">
                    {users.map((u) => (
                      <label
                        key={u.id}
                        className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 text-sm cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={form.memberIds.includes(u.id)}
                          onChange={() => toggleMember(u.id)}
                        />
                        <span className="font-medium text-slate-800">{u.name}</span>
                        <span className="text-xs text-slate-400">{u.email}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                  >
                    {saving ? "Creating..." : "Create Project"}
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
