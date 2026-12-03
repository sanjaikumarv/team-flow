"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/ToastProvider";
import { Avatar, RoleBadge } from "@/components/AppShell";

const COLORS = [
  "#4f46e5",
  "#0284c7",
  "#059669",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#db2777",
];

export default function SettingsPage() {
  const { user, hasPerm, refreshAuth } = useAuth();
  const { showToast } = useToast();

  const [profile, setProfile] = useState({
    name: user?.name || "",
    email: user?.email || "",
    jobTitle: user?.jobTitle || "",
    bio: user?.bio || "",
    avatarColor: user?.avatarColor || "#4f46e5",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [pwdForm, setPwdForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [savingPwd, setSavingPwd] = useState(false);

  const [rolePerms, setRolePerms] = useState<
    Array<{ role: string; permission: string; description: string }>
  >([]);
  const [allUsers, setAllUsers] = useState<
    Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      avatarColor: string;
      avatarUrl?: string;
    }>
  >([]);

  const loadMeta = useCallback(async () => {
    const [rolesRes, usersRes] = await Promise.all([
      fetch("/api/roles", { cache: "no-store" }),
      fetch("/api/users", { cache: "no-store" }),
    ]);
    if (rolesRes.ok) {
      const rj = await rolesRes.json();
      setRolePerms(rj.rolePermissions || []);
    }
    if (usersRes.ok) {
      const uj = await usersRes.json();
      setAllUsers(uj.users || []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/roles", { cache: "no-store" }),
      fetch("/api/users", { cache: "no-store" }),
    ]).then(async ([rolesRes, usersRes]) => {
      if (!active) return;
      if (rolesRes.ok) {
        const rj = await rolesRes.json();
        if (active) setRolePerms(rj.rolePermissions || []);
      }
      if (usersRes.ok) {
        const uj = await usersRes.json();
        if (active) setAllUsers(uj.users || []);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showToast("Profile image must be 2 MB or smaller", "error");
      return;
    }

    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to upload image", "error");
        return;
      }
      showToast("Profile photo updated", "success");
      await refreshAuth();
      loadMeta();
    } catch {
      showToast("Network error while uploading image", "error");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to remove photo", "error");
        return;
      }
      showToast("Profile photo removed", "info");
      await refreshAuth();
      loadMeta();
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to update profile", "error");
        return;
      }
      showToast("Profile updated", "success");
      await refreshAuth();
      loadMeta();
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      showToast("New passwords do not match", "error");
      return;
    }
    setSavingPwd(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: pwdForm.currentPassword,
          newPassword: pwdForm.newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to change password", "error");
        return;
      }
      showToast("Password changed successfully", "success");
      setPwdForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRoleChange = async (targetUserId: string, nextRole: string) => {
    const res = await fetch(`/api/users/${targetUserId}/role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: nextRole }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Failed to update user role", "error");
      return;
    }
    showToast("User role updated", "success");
    loadMeta();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Profile &amp; Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage your account details, password, and inspect role-based permissions.
        </p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Profile Form */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Account Profile</h2>
            {user && <RoleBadge role={user.role} />}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-2 border-b border-slate-100">
            <Avatar
              name={profile.name}
              color={profile.avatarColor}
              avatarUrl={user?.avatarUrl}
              size="lg"
            />
            <div className="space-y-2 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer">
                  <span>{uploadingAvatar ? "Uploading..." : "Upload Photo"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={uploadingAvatar}
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </label>
                {user?.avatarUrl && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleRemoveAvatar}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-xs font-semibold text-slate-700"
                  >
                    Remove Photo
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                PNG, JPG, WebP, or GIF up to 2 MB. Or pick a fallback avatar color:
              </p>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setProfile({ ...profile, avatarColor: c })}
                    className={`w-5 h-5 rounded-full border-2 ${
                      profile.avatarColor === c
                        ? "border-slate-900 scale-110"
                        : "border-transparent"
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Select color ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Job Title
            </label>
            <input
              type="text"
              value={profile.jobTitle}
              onChange={(e) => setProfile({ ...profile, jobTitle: e.target.value })}
              placeholder="Engineering Lead"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Bio
            </label>
            <textarea
              rows={3}
              value={profile.bio}
              onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
              placeholder="Tell your team a bit about your role..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
            >
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>

        {/* Change Password */}
        <form
          onSubmit={handleChangePassword}
          className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 h-fit"
        >
          <h2 className="font-bold text-slate-900">Change Password</h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={pwdForm.currentPassword}
              onChange={(e) =>
                setPwdForm({ ...pwdForm, currentPassword: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={pwdForm.newPassword}
              onChange={(e) =>
                setPwdForm({ ...pwdForm, newPassword: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={pwdForm.confirmPassword}
              onChange={(e) =>
                setPwdForm({ ...pwdForm, confirmPassword: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPwd}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              {savingPwd ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </div>

      {/* Admin User Role Management */}
      {hasPerm("users:manage") && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-bold text-slate-900">
              Admin: User Accounts &amp; Role Management
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Current Role</th>
                  <th className="py-3 px-4">Assign Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={u.name}
                          color={u.avatarColor}
                          avatarUrl={u.avatarUrl}
                          size="sm"
                        />
                        <span className="font-semibold text-slate-900">{u.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{u.email}</td>
                    <td className="py-3 px-4">
                      <RoleBadge role={u.role} />
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        disabled={u.id === user?.id}
                        onChange={(e) => handleRoleChange(u.id, e.target.value)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold bg-white disabled:opacity-50"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="MANAGER">MANAGER</option>
                        <option value="MEMBER">MEMBER</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Role Permissions Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900">
            Role Permissions Reference (PostgreSQL)
          </h2>
        </div>
        <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          {(["ADMIN", "MANAGER", "MEMBER"] as const).map((r) => {
            const list = rolePerms.filter((p) => p.role === r);
            const isCurrent = user?.role === r;
            return (
              <div
                key={r}
                className={`p-5 space-y-3 ${isCurrent ? "bg-indigo-50/40" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <RoleBadge role={r} />
                  {isCurrent && (
                    <span className="text-[11px] font-bold text-indigo-600">
                      YOUR ROLE
                    </span>
                  )}
                </div>
                <ul className="space-y-2 text-xs text-slate-600">
                  {list.map((p) => (
                    <li key={p.permission} className="flex flex-col">
                      <span className="font-mono font-semibold text-slate-800">
                        {p.permission}
                      </span>
                      <span className="text-slate-500">{p.description}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
