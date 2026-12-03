"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AuthUser, useAuth } from "./AuthProvider";
import { useToast } from "./ToastProvider";
import {
  IconBarChart,
  IconBell,
  IconCheckSquare,
  IconClose,
  IconDashboard,
  IconFolder,
  IconLogOut,
  IconMenu,
  IconSettings,
  IconUpload,
  IconUsers,
} from "./Icons";

function AvatarImage({
  src,
  alt,
  dims,
  fallback,
}: {
  src: string;
  alt: string;
  dims: string;
  fallback: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={`${dims} rounded-full object-cover shrink-0 border border-slate-200/70`}
    />
  );
}

export function Avatar({
  name,
  color = "#4f46e5",
  avatarUrl,
  size = "md",
}: {
  name: string;
  color?: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const initials = (name || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const dims =
    size === "sm"
      ? "w-7 h-7 text-xs"
      : size === "lg"
      ? "w-14 h-14 text-lg"
      : "w-9 h-9 text-xs";

  const fallback = (
    <span
      className={`${dims} inline-flex items-center justify-center rounded-full font-semibold text-white shrink-0`}
      style={{ backgroundColor: color || "#4f46e5" }}
    >
      {initials}
    </span>
  );

  if (avatarUrl) {
    return (
      <AvatarImage
        key={avatarUrl}
        src={avatarUrl}
        alt={name || "User avatar"}
        dims={dims}
        fallback={fallback}
      />
    );
  }

  return fallback;
}

export function RoleBadge({ role }: { role: string }) {
  const styles =
    role === "ADMIN"
      ? "bg-purple-100 text-purple-700 border-purple-200"
      : role === "MANAGER"
      ? "bg-indigo-100 text-indigo-700 border-indigo-200"
      : "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${styles}`}
    >
      {role}
    </span>
  );
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

function SidebarContent({
  navItems,
  pathname,
  user,
  onCloseMobile,
  onLogout,
}: {
  navItems: NavItem[];
  pathname: string;
  user: AuthUser;
  onCloseMobile: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-200">
      <div className="px-5 py-5 flex items-center justify-between border-b border-slate-800/80">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-white shadow-sm">
            TF
          </div>
          <div>
            <div className="font-bold text-white tracking-tight leading-none">
              TeamFlow
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Workspace &amp; Tasks
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden text-slate-400 hover:text-white"
          aria-label="Close navigation"
        >
          <IconClose className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMobile}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                active
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-rose-500 text-white">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 space-y-3">
        <div className="flex items-center gap-3">
          <Avatar name={user.name} color={user.avatarColor} avatarUrl={user.avatarUrl} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">{user.name}</p>
            <p className="text-xs text-slate-400 truncate">{user.email}</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <RoleBadge role={user.role} />
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <IconLogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, unreadNotifications, pendingInvitations, hasPerm } = useAuth();
  const { showToast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    showToast("Signed out of TeamFlow", "info");
    router.push("/login");
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 animate-pulse" />
          <p className="text-sm font-medium text-slate-600">Loading TeamFlow workspace...</p>
        </div>
      </div>
    );
  }

  const navItems: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", icon: IconDashboard },
    {
      href: "/teams",
      label: "Teams",
      icon: IconUsers,
      badge: pendingInvitations > 0 ? pendingInvitations : undefined,
    },
    { href: "/projects", label: "Projects", icon: IconFolder },
    { href: "/tasks", label: "Tasks", icon: IconCheckSquare },
    ...(hasPerm("tasks:import")
      ? [{ href: "/import", label: "Bulk CSV Import", icon: IconUpload }]
      : []),
    { href: "/reports", label: "Reports & Analytics", icon: IconBarChart },
    {
      href: "/notifications",
      label: "Notifications",
      icon: IconBell,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
    { href: "/settings", label: "Profile & Settings", icon: IconSettings },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30">
        <SidebarContent
          navItems={navItems}
          pathname={pathname}
          user={user}
          onCloseMobile={() => setMobileOpen(false)}
          onLogout={handleLogout}
        />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-full z-50 h-full">
            <SidebarContent
              navItems={navItems}
              pathname={pathname}
              user={user}
              onCloseMobile={() => setMobileOpen(false)}
              onLogout={handleLogout}
            />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <IconMenu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-500 hidden sm:block">
              Signed in as{" "}
              <span className="font-semibold text-slate-900">{user.name}</span>{" "}
              <span className="text-slate-400">·</span>{" "}
              <span className="text-indigo-600 font-semibold">{user.role}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/notifications"
              className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              aria-label="Notifications"
            >
              <IconBell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications > 99 ? "99+" : unreadNotifications}
                </span>
              )}
            </Link>
            <Link
              href="/settings"
              className="flex items-center gap-2 p-1 pr-2.5 rounded-full hover:bg-slate-100 transition-colors"
            >
              <Avatar
                name={user.name}
                color={user.avatarColor}
                avatarUrl={user.avatarUrl}
                size="sm"
              />
              <span className="text-sm font-medium text-slate-700 hidden md:inline">
                {user.name}
              </span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
