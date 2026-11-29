// PRD Ref: P04; Design Ref: §4.1, §8.4, §10
// Public Facility Availability Calendar page (/kalender) using CalendarWorkspace in 'public' mode.

import * as React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Building2 } from 'lucide-react';
import { CalendarWorkspace } from '@/components/calendar/CalendarWorkspace';
import { Skeleton } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Kalender Ketersediaan Fasilitas',
  description:
    'Periksa ketersediaan slot ruangan kampus per 30 menit dalam waktu WIB (Asia/Jakarta) secara anonim sebelum mengajukan peminjaman.',
};

function CalendarFallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-36 w-full rounded-[var(--radius-lg)]" />
      <Skeleton className="h-96 w-full rounded-[var(--radius-lg)]" />
    </div>
  );
}

export default function PublicCalendarPage() {
  return (
    <div className="mx-auto max-w-[var(--public-max)] px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[65ch] space-y-1.5">
          <h1 className="page-title text-[var(--text-primary)]">
            Kalender Ketersediaan Fasilitas
          </h1>
          <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
            Pantau jadwal terpesan, blokir operasional, dan jumlah pengajuan
            bersaing secara anonim dalam zona waktu WIB. Klik slot untuk melihat
            detail atau memulai pengajuan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/fasilitas"
            className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>Katalog Fasilitas</span>
          </Link>
          <Link
            href="/pengajuan/baru"
            className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px]"
          >
            <span>Ajukan Peminjaman</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <React.Suspense fallback={<CalendarFallback />}>
        <CalendarWorkspace mode="public" syncUrl />
      </React.Suspense>
    </div>
  );
}
