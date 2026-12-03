"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "MANAGER" | "MEMBER";
  jobTitle: string;
  bio: string;
  avatarColor: string;
  avatarUrl?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  permissions: string[];
  unreadNotifications: number;
  pendingInvitations: number;
  loading: boolean;
  refreshAuth: () => Promise<void>;
  hasPerm: (perm: string) => boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  permissions: [],
  unreadNotifications: 0,
  pendingInvitations: 0,
  loading: true,
  refreshAuth: async () => {},
  hasPerm: () => false,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [pendingInvitations, setPendingInvitations] = useState(0);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        setPermissions([]);
        router.push("/login");
        return;
      }
      const data = await res.json();
      setUser(data.user);
      setPermissions(data.permissions || []);
      setUnreadNotifications(data.unreadNotifications || 0);
      setPendingInvitations(data.pendingInvitations || 0);
    } catch {
      // keep state
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setUser(null);
          setPermissions([]);
          router.push("/login");
          return;
        }
        const data = await res.json();
        if (!active) return;
        setUser(data.user);
        setPermissions(data.permissions || []);
        setUnreadNotifications(data.unreadNotifications || 0);
        setPendingInvitations(data.pendingInvitations || 0);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const hasPerm = useCallback(
    (perm: string) => permissions.includes(perm),
    [permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        unreadNotifications,
        pendingInvitations,
        loading,
        refreshAuth,
        hasPerm,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
