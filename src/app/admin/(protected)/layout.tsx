'use client';

// Protected admin layout: wraps AdminSessionProvider and renders persistent
// AdminSidebar + AdminTopbar around content (with clean minimal shell for /admin redirect).
// PRD Ref: A03, A04, D01–D06, L01–L12, F01–F12, S01–S07; Design Ref: §4.2, §7.2, §15.1, §15.2

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { PanelsTopLeft } from 'lucide-react';
import { Skeleton } from '@/components/ui';
import {
  AdminSessionProvider,
  useAdminSession,
} from '@/components/shell/AdminSessionContext';
import { AdminSidebar } from '@/components/shell/AdminSidebar';
import { AdminTopbar } from '@/components/shell/AdminTopbar';

function AdminProtectedShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { account, loading } = useAdminSession();

  // A04 role redirect renders minimal loading state without standalone sidebar/topbar
  if (pathname === '/admin') {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="min-h-[100dvh] bg-[var(--canvas)] focus:outline-none"
      >
        {children}
      </main>
    );
  }

  if (loading || !account) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        aria-busy="true"
        aria-label="Memverifikasi sesi petugas"
        className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[var(--canvas)] p-6 focus:outline-none"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--brand-700)] text-[var(--white)]"
            aria-hidden="true"
          >
            <PanelsTopLeft className="h-5 w-5" />
          </span>
          <span className="font-heading text-[20px] font-bold tracking-[-0.035em] text-[var(--brand-700)]">
            AlurRuang
          </span>
        </div>
        <div className="w-full max-w-[360px] space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      </main>
    );
  }

  return (
    <div className="flex min-h-[100dvh] bg-[var(--canvas)]">
      <AdminSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopbar />
        <main
          id="main-content"
          tabIndex={-1}
          className="admin-content mx-auto w-full max-w-[1440px] flex-1 p-4 focus:outline-none md:p-6 xl:p-8 2xl:max-w-[1600px]"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export default function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminSessionProvider>
      <AdminProtectedShell>{children}</AdminProtectedShell>
    </AdminSessionProvider>
  );
}
