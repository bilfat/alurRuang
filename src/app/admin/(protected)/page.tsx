'use client';

// PRD Ref: A04; Design Ref: §7.2, §12.2
// Role redirect entry point: verifies active session via api.auth.getMe() and
// routes immediately to the authorized role home or /403 if missing required scope.

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, PanelsTopLeft } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { getRoleHomePath } from '@/lib/ui/permissions';

export default function AdminRoleRedirectPage() {
  const router = useRouter();

  React.useEffect(() => {
    let active = true;
    api.auth
      .getMe()
      .then((res) => {
        if (!active) return;
        const account = res.data;

        if (account.role === 'LOGAS') {
          const hasLogasScope =
            account.assignment.building_ids.length > 0 ||
            account.assignment.can_create_public_buildings;
          if (!hasLogasScope) {
            router.replace('/403');
            return;
          }
        }

        if (account.role === 'FACULTY') {
          if (account.assignment.unit_ids.length === 0) {
            router.replace('/403');
            return;
          }
        }

        router.replace(getRoleHomePath(account.role));
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isApiError(err) && err.status === 403) {
          router.replace('/403');
          return;
        }
        router.replace('/admin/login');
      });

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-4 text-center"
    >
      <div className="flex items-center gap-2.5">
        <span
          className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-700)] text-[var(--white)]"
          aria-hidden="true"
        >
          <PanelsTopLeft className="h-5 w-5" />
        </span>
        <span className="font-heading text-[22px] font-bold tracking-[-0.035em] text-[var(--brand-700)]">
          AlurRuang
        </span>
      </div>
      <div className="flex items-center gap-2 text-[14px] font-medium text-[var(--text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" aria-hidden="true" />
        <span>Membuka dashboard petugas…</span>
      </div>
    </div>
  );
}
