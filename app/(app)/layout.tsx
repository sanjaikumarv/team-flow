import React, { Suspense } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import { AppShell } from "@/components/AppShell";

export default function AppGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 animate-pulse" />
            <p className="text-sm font-medium text-slate-600">
              Loading TeamFlow workspace...
            </p>
          </div>
        </div>
      }
    >
      <AuthProvider>
        <AppShell>{children}</AppShell>
      </AuthProvider>
    </Suspense>
  );
}
