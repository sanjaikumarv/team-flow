"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { Avatar } from "@/components/AppShell";
import {
  formatDate,
  isTaskOverdue,
  PriorityBadge,
  ProgressBar,
  StatusBadge,
} from "@/components/Badges";
import { IconAlert, IconClock } from "@/components/Icons";

interface DashboardData {
  stats: {
    totalProjects: number;
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    overdueTasks: number;
    completionRate: number;
  };
  recentProjects: Array<{
    id: string;
    name: string;
    status: string;
    teamName: string;
    managerName: string;
    startDate: string;
    endDate: string;
    totalTasks: number;
    completedTasks: number;
    progress: number;
  }>;
  recentTasks: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    dueDate: string | null;
    updatedAt: string;
    projectId: string;
    projectName: string;
    assigneeName: string | null;
    assigneeColor: string | null;
    assigneeAvatarUrl?: string | null;
    updatedByName: string;
  }>;
}

export default function DashboardPage() {
  const { user, refreshAuth } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load dashboard");
        if (active) {
          setData(json);
          refreshAuth();
        }
      } catch (e: unknown) {
        if (active) setError(e instanceof Error ? e.message : "Failed to load dashboard");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshAuth]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-64 bg-slate-200 rounded-lg" />
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200" />
          ))}
        </div>
        <div className="h-32 bg-white rounded-2xl border border-slate-200" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-rose-800">
        {error || "Unable to load dashboard"}
      </div>
    );
  }

  const { stats, recentProjects, recentTasks } = data;
  const kpis = [
    { label: "Total Projects", value: stats.totalProjects, accent: "text-indigo-600" },
    { label: "Total Tasks", value: stats.totalTasks, accent: "text-slate-900" },
    { label: "Pending Tasks", value: stats.pendingTasks, accent: "text-amber-600" },
    { label: "In-Progress Tasks", value: stats.inProgressTasks, accent: "text-sky-600" },
    { label: "Completed Tasks", value: stats.completedTasks, accent: "text-emerald-600" },
    { label: "Overdue Tasks", value: stats.overdueTasks, accent: "text-rose-600" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Welcome back, {user?.name}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live workspace overview scoped to your {user?.role} permissions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/tasks"
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-700"
          >
            View All Tasks
          </Link>
          <Link
            href="/projects"
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-sm font-semibold text-white"
          >
            Explore Projects
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"
          >
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className={`text-3xl font-bold mt-2 ${k.accent}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Overall Completion Progress */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Overall Project Completion Progress
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {stats.completedTasks} of {stats.totalTasks} accessible tasks completed
            </p>
          </div>
          <span className="text-2xl font-bold text-indigo-600">
            {stats.completionRate}%
          </span>
        </div>
        <ProgressBar value={stats.completionRate} />
        <div className="grid grid-cols-3 gap-4 pt-1 text-xs text-slate-600">
          <div>
            Pending:{" "}
            <span className="font-semibold text-amber-700">{stats.pendingTasks}</span>
          </div>
          <div>
            In Progress:{" "}
            <span className="font-semibold text-sky-700">{stats.inProgressTasks}</span>
          </div>
          <div>
            Completed:{" "}
            <span className="font-semibold text-emerald-700">
              {stats.completedTasks}
            </span>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Recently Created Projects */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Recently Created Projects</h2>
            <Link
              href="/projects"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              View all →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recentProjects.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                No projects available yet.
              </div>
            ) : (
              recentProjects.map((p) => (
                <Link
                  key={p.id}
                  href={`/projects/${p.id}`}
                  className="block px-5 py-4 hover:bg-slate-50 transition-colors space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900 text-sm">{p.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {p.teamName} · Manager: {p.managerName}
                      </p>
                    </div>
                    <StatusBadge status={p.status} />
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <ProgressBar value={p.progress} />
                    </div>
                    <span className="text-xs font-semibold text-slate-600 w-16 text-right">
                      {p.completedTasks}/{p.totalTasks} ({p.progress}%)
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        {/* Recently Updated Tasks */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Recently Updated Tasks</h2>
            <Link
              href="/tasks"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              View all →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recentTasks.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                No tasks found yet.
              </div>
            ) : (
              recentTasks.map((t) => {
                const overdue = isTaskOverdue(t.dueDate, t.status);
                return (
                  <Link
                    key={t.id}
                    href={`/tasks/${t.id}`}
                    className="block px-5 py-3.5 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 text-sm truncate">
                          {t.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t.projectName} · Updated by {t.updatedByName}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <PriorityBadge priority={t.priority} />
                        <StatusBadge status={t.status} />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <div className="flex items-center gap-1.5">
                        {t.assigneeName ? (
                          <>
                            <Avatar
                              name={t.assigneeName}
                              color={t.assigneeColor || "#4f46e5"}
                              avatarUrl={t.assigneeAvatarUrl}
                              size="sm"
                            />
                            <span>{t.assigneeName}</span>
                          </>
                        ) : (
                          <span className="italic text-slate-400">Unassigned</span>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          overdue ? "text-rose-600 font-semibold" : ""
                        }`}
                      >
                        {overdue ? (
                          <IconAlert className="w-3.5 h-3.5" />
                        ) : (
                          <IconClock className="w-3.5 h-3.5" />
                        )}
                        {formatDate(t.dueDate)}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
