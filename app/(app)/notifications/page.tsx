"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/ToastProvider";
import { IconBell, IconTrash } from "@/components/Icons";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string;
  isRead: boolean;
  createdAt: string;
}

const TYPE_STYLES: Record<string, string> = {
  TASK_ASSIGNED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  TASK_COMMENT: "bg-sky-50 text-sky-700 border-sky-200",
  TEAM_INVITATION: "bg-purple-50 text-purple-700 border-purple-200",
  PROJECT_INVITATION: "bg-emerald-50 text-emerald-700 border-emerald-200",
  DUE_SOON: "bg-amber-50 text-amber-700 border-amber-200",
  TASK_OVERDUE: "bg-rose-50 text-rose-700 border-rose-200",
  TASK_UPDATED: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function NotificationsPage() {
  const { refreshAuth } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/notifications${unreadOnly ? "?unreadOnly=true" : ""}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = await res.json();
        setItems(json.notifications || []);
        refreshAuth();
      }
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, refreshAuth]);

  useEffect(() => {
    let active = true;
    fetch(`/api/notifications${unreadOnly ? "?unreadOnly=true" : ""}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const json = await res.json();
        if (!active) return;
        setItems(json.notifications || []);
        refreshAuth();
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [unreadOnly, refreshAuth]);

  const markAllRead = async () => {
    const res = await fetch("/api/notifications", { method: "PATCH" });
    if (res.ok) {
      showToast("All notifications marked as read", "success");
      load();
    }
  };

  const toggleRead = async (id: string, nextRead: boolean) => {
    const res = await fetch(`/api/notifications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRead: nextRead }),
    });
    if (res.ok) load();
  };

  const removeNotification = async (id: string) => {
    const res = await fetch(`/api/notifications/${id}`, { method: "DELETE" });
    if (res.ok) {
      showToast("Notification deleted", "info");
      load();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notification Center</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Task assignments, comments, invitations, and automatic due-date reminders.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
            <button
              type="button"
              onClick={() => setUnreadOnly(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                !unreadOnly ? "bg-slate-900 text-white" : "text-slate-600"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setUnreadOnly(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                unreadOnly ? "bg-slate-900 text-white" : "text-slate-600"
              }`}
            >
              Unread
            </button>
          </div>

          <button
            type="button"
            onClick={markAllRead}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
          >
            Mark All Read
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <IconBell className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-semibold text-slate-800">All caught up!</p>
          <p className="text-sm text-slate-500">
            No {unreadOnly ? "unread " : ""}notifications at the moment.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.isRead ? "bg-white" : "bg-indigo-50/40"
              }`}
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!n.isRead && (
                    <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      TYPE_STYLES[n.type] || "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {n.type.replace(/_/g, " ")}
                  </span>
                  <span className="text-xs text-slate-400">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </div>
                <Link
                  href={n.link || "/notifications"}
                  onClick={() => {
                    if (!n.isRead) toggleRead(n.id, true);
                  }}
                  className="block font-semibold text-slate-900 hover:text-indigo-600 text-sm"
                >
                  {n.title}
                </Link>
                <p className="text-sm text-slate-600">{n.message}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleRead(n.id, !n.isRead)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  {n.isRead ? "Mark Unread" : "Mark Read"}
                </button>
                <button
                  type="button"
                  onClick={() => removeNotification(n.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  title="Delete notification"
                >
                  <IconTrash className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
