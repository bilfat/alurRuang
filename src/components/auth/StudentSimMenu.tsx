'use client';

// Student session status & login/logout control without navbar dropdown clutter.
// Account selection lives on /admin/login; this shared bar reflects the active student session.

import * as React from 'react';
import Link from 'next/link';
import { LogIn, LogOut, UserCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/components/overlays/ToastContext';
import type { StudentSimProfile } from '@/types/domain';

export const STUDENT_SIM_EVENT = 'alurruang:student-sim-changed';

export function useStudentSession() {
  const { toast } = useToast();
  const [session, setSession] = React.useState<StudentSimProfile | null>(null);
  const [busy, setBusy] = React.useState(false);

  const syncSession = React.useCallback(async () => {
    const current = await api.auth.getStudentDemoSession();
    setSession(current);
  }, []);

  React.useEffect(() => {
    void syncSession();
    const handler = () => {
      void syncSession();
    };
    window.addEventListener(STUDENT_SIM_EVENT, handler);
    return () => window.removeEventListener(STUDENT_SIM_EVENT, handler);
  }, [syncSession]);

  const logout = React.useCallback(async () => {
    setBusy(true);
    try {
      await api.auth.logoutStudentDemo();
      setSession(null);
      window.dispatchEvent(new CustomEvent(STUDENT_SIM_EVENT));
      toast({
        tone: 'info',
        title: 'Sesi mahasiswa diakhiri',
        message: 'Anda kembali ke tampilan publik.',
      });
    } finally {
      setBusy(false);
    }
  }, [toast]);

  return { session, busy, logout };
}

export function StudentSimMenu({
  nextPath,
  loginLabel = 'Masuk Akun Mahasiswa',
  onNavigate,
}: {
  compact?: boolean;
  nextPath?: string;
  loginLabel?: string;
  onNavigate?: () => void;
}) {
  const { session, busy, logout } = useStudentSession();
  const loginHref = nextPath
    ? `/admin/login?next=${encodeURIComponent(nextPath)}`
    : '/admin/login';

  if (session) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--info-border)]/35 bg-[var(--info-bg)] px-2.5 py-1.5 text-[13px] text-[var(--info-fg)]">
        <Link
          href="/lacak"
          onClick={onNavigate}
          className="inline-flex min-h-[28px] items-center gap-1.5 font-semibold text-[var(--info-fg)] no-underline hover:underline"
        >
          <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="max-w-[160px] truncate">{session.full_name}</span>
        </Link>
        <span aria-hidden="true" className="text-[var(--info-border)]/45">
          ·
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void logout()}
          aria-label="Keluar akun mahasiswa"
          className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-1.5 text-[12px] font-semibold text-[var(--danger-fg)] transition-colors hover:bg-[var(--danger-bg)] disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Keluar</span>
        </button>
      </div>
    );
  }

  return (
    <Link
      href={loginHref}
      onClick={onNavigate}
      className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-control)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-semibold text-[var(--text-primary)] no-underline transition-colors hover:bg-[var(--slate-100)]"
    >
      <LogIn className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
      <span>{loginLabel}</span>
    </Link>
  );
}
