"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/ToastProvider";
import { StatusBadge } from "@/components/Badges";
import { IconClose, IconPlus, IconUsers } from "@/components/Icons";

interface TeamItem {
  id: string;
  name: string;
  description: string;
  ownerName: string;
  ownerEmail: string;
  myTeamRole: string | null;
  memberCount: number;
  projectCount: number;
}

interface InvitationItem {
  id: string;
  teamId: string;
  teamName: string;
  teamDescription: string;
  inviterName: string;
  inviterEmail: string;
  status: string;
  message: string;
  createdAt: string;
}

export default function TeamsPage() {
  const { hasPerm, refreshAuth } = useAuth();
  const { showToast } = useToast();
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [teamsRes, invRes] = await Promise.all([
        fetch("/api/teams", { cache: "no-store" }),
        fetch("/api/invitations", { cache: "no-store" }),
      ]);
      const teamsJson = await teamsRes.json();
      const invJson = await invRes.json();
      setTeams(teamsJson.teams || []);
      setInvitations(invJson.invitations || []);
    } catch {
      showToast("Failed to load teams", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/teams", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/invitations", { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([teamsJson, invJson]) => {
        if (!active) return;
        setTeams(teamsJson.teams || []);
        setInvitations(invJson.invitations || []);
      })
      .catch(() => {
        if (active) showToast("Failed to load teams", "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to create team", "error");
        return;
      }
      showToast(`Team "${name}" created`, "success");
      setName("");
      setDescription("");
      setShowCreate(false);
      loadData();
    } finally {
      setSaving(false);
    }
  };

  const respondInvite = async (id: string, action: "ACCEPT" | "REJECT") => {
    const res = await fetch(`/api/invitations/${id}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Failed to respond to invitation", "error");
      return;
    }
    showToast(
      action === "ACCEPT" ? "Invitation accepted! Added to team." : "Invitation declined.",
      "success"
    );
    await loadData();
    await refreshAuth();
  };

  const pendingInvites = invitations.filter((i) => i.status === "PENDING");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Teams</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Collaborate in teams, manage memberships, and respond to invitations.
          </p>
        </div>
        {hasPerm("teams:create") && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs"
          >
            <IconPlus className="w-4 h-4" />
            Create Team
          </button>
        )}
      </div>

      {/* Pending Invitations */}
      {pendingInvites.length > 0 && (
        <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-indigo-950">
            Pending Team Invitations ({pendingInvites.length})
          </h2>
          <div className="space-y-2.5">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="bg-white rounded-xl border border-indigo-100 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-slate-900 text-sm">
                    {inv.teamName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Invited by {inv.inviterName} ({inv.inviterEmail})
                  </p>
                  {inv.message && (
                    <p className="text-xs text-slate-600 mt-1 italic">
                      &ldquo;{inv.message}&rdquo;
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => respondInvite(inv.id, "ACCEPT")}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => respondInvite(inv.id, "REJECT")}
                    className="px-3.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-semibold"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Teams Grid */}
      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 bg-white rounded-2xl border border-slate-200" />
          ))}
        </div>
      ) : teams.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <IconUsers className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-semibold text-slate-800">No teams yet</p>
          <p className="text-sm text-slate-500">
            {hasPerm("teams:create")
              ? "Create your first team to start organizing projects and members."
              : "Ask a Manager or Admin to invite you to a team."}
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {teams.map((t) => (
            <Link
              key={t.id}
              href={`/teams/${t.id}`}
              className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-indigo-300 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-slate-900">{t.name}</h3>
                  {t.myTeamRole && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                      {t.myTeamRole === "ADMIN_VIEW" ? "ADMIN" : t.myTeamRole}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-500 mt-1.5 line-clamp-2">
                  {t.description || "No description provided."}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>Owner: {t.ownerName}</span>
                <span className="font-semibold">
                  {t.memberCount} members · {t.projectCount} projects
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Invitation History */}
      {invitations.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-900 text-sm">Invitation History</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="px-5 py-3 flex items-center justify-between text-sm"
              >
                <div>
                  <span className="font-medium text-slate-900">{inv.teamName}</span>
                  <span className="text-slate-500 text-xs ml-2">
                    from {inv.inviterName}
                  </span>
                </div>
                <StatusBadge status={inv.status} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create Team Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Create New Team</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Team Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Core Platform Engineering"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What does this team focus on?"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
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
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {saving ? "Creating..." : "Create Team"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
