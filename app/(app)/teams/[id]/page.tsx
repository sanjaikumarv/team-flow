"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Avatar, RoleBadge } from "@/components/AppShell";
import { ProgressBar, StatusBadge, formatDate } from "@/components/Badges";
import { useToast } from "@/components/ToastProvider";
import { IconTrash } from "@/components/Icons";

interface TeamDetailData {
  team: {
    id: string;
    name: string;
    description: string;
    ownerId: string;
    ownerName: string;
    ownerEmail: string;
  };
  canManage: boolean;
  members: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    jobTitle: string;
    avatarColor: string;
    avatarUrl?: string;
    teamRole: string;
  }>;
  invitations: Array<{
    id: string;
    status: string;
    message: string;
    inviteeName: string;
    inviteeEmail: string;
    inviterName: string;
    createdAt: string;
  }>;
  projects: Array<{
    id: string;
    name: string;
    status: string;
    managerName: string;
    startDate: string;
    endDate: string;
    totalTasks: number;
    completedTasks: number;
    progress: number;
  }>;
}

export default function TeamDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { showToast } = useToast();
  const [data, setData] = useState<TeamDetailData | null>(null);
  const [allUsers, setAllUsers] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [addUserId, setAddUserId] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const [teamRes, usersRes] = await Promise.all([
        fetch(`/api/teams/${id}`, { cache: "no-store" }),
        fetch("/api/users", { cache: "no-store" }),
      ]);
      const teamJson = await teamRes.json();
      if (!teamRes.ok) {
        showToast(teamJson.error || "Team unavailable", "error");
        router.push("/teams");
        return;
      }
      setData(teamJson);
      if (usersRes.ok) {
        const usersJson = await usersRes.json();
        setAllUsers(usersJson.users || []);
      }
    } finally {
      setLoading(false);
    }
  }, [id, router, showToast]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/teams/${id}`, { cache: "no-store" }),
      fetch("/api/users", { cache: "no-store" }),
    ])
      .then(async ([teamRes, usersRes]) => {
        if (!active) return;
        const teamJson = await teamRes.json();
        if (!active) return;
        if (!teamRes.ok) {
          showToast(teamJson.error || "Team unavailable", "error");
          router.push("/teams");
          return;
        }
        setData(teamJson);
        if (usersRes.ok) {
          const usersJson = await usersRes.json();
          if (active) setAllUsers(usersJson.users || []);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, router, showToast]);

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch(`/api/teams/${id}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, message: inviteMessage }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to send invitation", "error");
        return;
      }
      showToast(`Invitation sent to ${inviteEmail}`, "success");
      setInviteEmail("");
      setInviteMessage("");
      load();
    } finally {
      setSending(false);
    }
  };

  const addDirectMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addUserId) return;
    const res = await fetch(`/api/teams/${id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: addUserId, teamRole: "MEMBER" }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Failed to add member", "error");
      return;
    }
    showToast("Member added to team", "success");
    setAddUserId("");
    load();
  };

  const removeMember = async (userId: string, memberName: string) => {
    const res = await fetch(`/api/teams/${id}/members/${userId}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Failed to remove member", "error");
      return;
    }
    showToast(`Removed ${memberName} from team`, "info");
    load();
  };

  const deleteTeam = async () => {
    if (!confirm("Delete this team and all its projects/tasks?")) return;
    const res = await fetch(`/api/teams/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json();
      showToast(json.error || "Failed to delete team", "error");
      return;
    }
    showToast("Team deleted", "info");
    router.push("/teams");
  };

  if (loading || !data) {
    return <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />;
  }

  const memberIds = new Set(data.members.map((m) => m.id));
  const nonMembers = allUsers.filter((u) => !memberIds.has(u.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <Link href="/teams" className="text-xs font-semibold text-indigo-600 hover:underline">
            ← Back to Teams
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">{data.team.name}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {data.team.description || "No description"} · Owner: {data.team.ownerName}
          </p>
        </div>
        {data.canManage && (
          <button
            type="button"
            onClick={deleteTeam}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
          >
            <IconTrash className="w-4 h-4" />
            Delete Team
          </button>
        )}
      </div>

      {data.canManage && (
        <div className="grid md:grid-cols-2 gap-6">
          <form
            onSubmit={sendInvite}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
          >
            <h2 className="font-bold text-slate-900 text-sm">Invite Registered User</h2>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="colleague@teamflow.dev"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={inviteMessage}
              onChange={(e) => setInviteMessage(e.target.value)}
              placeholder="Optional invitation note"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              {sending ? "Sending..." : "Send Invitation"}
            </button>
          </form>

          <form
            onSubmit={addDirectMember}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
          >
            <h2 className="font-bold text-slate-900 text-sm">Add Registered Member Directly</h2>
            <select
              value={addUserId}
              onChange={(e) => setAddUserId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Select a registered user...</option>
              {nonMembers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!addUserId}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold"
            >
              Add to Team
            </button>
          </form>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Members */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-900">
              Team Members ({data.members.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {data.members.map((m) => (
              <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={m.name} color={m.avatarColor} avatarUrl={m.avatarUrl} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {m.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{m.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <RoleBadge role={m.role} />
                  <span className="text-xs font-medium text-slate-500">{m.teamRole}</span>
                  {data.canManage && m.id !== data.team.ownerId && (
                    <button
                      type="button"
                      onClick={() => removeMember(m.id, m.name)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Remove member"
                    >
                      <IconTrash className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Team Projects */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">
              Team Projects ({data.projects.length})
            </h2>
            <Link
              href="/projects"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Manage Projects →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data.projects.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                No projects in this team yet.
              </div>
            ) : (
              data.projects.map((p) => (
                <Link
                  key={p.id}
                  href={`/projects/${p.id}`}
                  className="block px-5 py-4 hover:bg-slate-50 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sm text-slate-900">{p.name}</p>
                    <StatusBadge status={p.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    Manager: {p.managerName} · {formatDate(p.startDate)} – {formatDate(p.endDate)}
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <ProgressBar value={p.progress} />
                    </div>
                    <span className="text-xs font-semibold text-slate-600">
                      {p.progress}%
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Sent Invitations */}
      {data.invitations.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-900 text-sm">Team Invitations Log</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {data.invitations.map((inv) => (
              <div
                key={inv.id}
                className="px-5 py-3 flex items-center justify-between text-sm"
              >
                <div>
                  <span className="font-medium text-slate-900">{inv.inviteeName}</span>
                  <span className="text-xs text-slate-500 ml-2">({inv.inviteeEmail})</span>
                </div>
                <StatusBadge status={inv.status} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
