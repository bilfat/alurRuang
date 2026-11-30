'use client';

// PRD Ref: X01; Design Ref: §12.2, §15.2jhdhddhhd
// 403 Forbidden system page: generic safe denial copy, zero resource metadata disclosure,
// contextual return to own dashboard or login, and optional M07 logout for authenticated officers.

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, LogOut, ShieldX } from 'lucide-react';
import { api } from '@/lib/api';
import { getRoleHomePath } from '@/lib/ui/permissions';
import type { AdminAccount } from '@/types/domain';
import { Button, Card } from '@/components/ui';
import { useOverlay } from '@/components/overlays/OverlayContext';

export default function ForbiddenPage() {
  const { openOverlay } = useOverlay();
  const [account, setAccount] = React.useState<AdminAccount | null>(null);
  const [checked, setChecked] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    api.auth
      .getMe()
      .then((res) => {
        if (active) setAccount(res.data);
      })
      .catch(() => {
        if (active) setAccount(null);
      })
      .finally(() => {
        if (active) setChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const hasValidDashboard =
    account !== null &&
    (account.role === 'DITMAWA' ||
      account.role === 'SUPER_ADMIN' ||
      (account.role === 'LOGAS' &&
        (account.assignment.building_ids.length > 0 ||
          account.assignment.can_create_public_buildings)) ||
      (account.role === 'FACULTY' && account.assignment.unit_ids.length > 0));

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-[100dvh] items-center justify-center bg-[var(--canvas)] px-4 py-12 focus:outline-none"
    >
      <Card padding="lg" elevated className="w-full max-w-[480px] text-center">
        <div
          className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--danger-bg)] text-[var(--danger-fg)]"
          aria-hidden="true"
        >
          <ShieldX className="h-7 w-7" />
        </div>

        <h1 className="page-title text-[var(--text-primary)]">Akses ditolak</h1>

        <p className="mx-auto mt-2.5 max-w-[42ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
          Akun Anda tidak memiliki kewenangan atau cakupan penugasan yang sesuai
          untuk membuka halaman ini. Hubungi Super Admin apabila Anda memerlukan
          penyesuaian hak akses.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          {checked && account && hasValidDashboard ? (
            <Link
              href={getRoleHomePath(account.role)}
              className="btn btn-primary min-h-[44px] px-4 py-2.5 text-[14px]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali ke dashboard saya</span>
            </Link>
          ) : (
            <Link
              href="/"
              className="btn btn-primary min-h-[44px] px-4 py-2.5 text-[14px]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali ke Beranda</span>
            </Link>
          )}

          {checked && account ? (
            <Button
              variant="secondary"
              leadingIcon={<LogOut className="h-4 w-4" />}
              onClick={() => openOverlay('logout', { isDirty: false })}
            >
              Keluar
            </Button>
          ) : (
            <Link
              href="/admin/login"
              className="btn btn-secondary min-h-[44px] px-4 py-2.5 text-[14px]"
            >
              Login Petugas
            </Link>
          )}
        </div>
      </Card>
    </main>
  );
}
