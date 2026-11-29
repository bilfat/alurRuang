// PRD Ref: P05; Design Ref: §10, §12.1
// Public 5-step Booking Application Wizard route (/pengajuan/baru).

import * as React from 'react';
import type { Metadata } from 'next';
import { BookingWizard } from '@/components/applications/BookingWizard';
import { Breadcrumb, Skeleton } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Ajukan Peminjaman Ruangan',
  description:
    'Formulir pengajuan peminjaman fasilitas umum dan fakultas kampus secara bertahap dengan pemeriksaan jadwal WIB.',
};

function WizardFallback() {
  return (
    <div className="space-y-6" aria-busy="true">
      <Skeleton className="h-16 w-full rounded-[var(--radius-lg)]" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Skeleton className="h-[460px] w-full rounded-[var(--radius-lg)] lg:col-span-8" />
        <Skeleton className="h-[320px] w-full rounded-[var(--radius-lg)] lg:col-span-4" />
      </div>
    </div>
  );
}

export default function NewApplicationPage() {
  return (
    <div className="mx-auto max-w-[var(--public-max)] space-y-6 px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
      <Breadcrumb
        items={[
          { label: 'Beranda', href: '/' },
          { label: 'Fasilitas', href: '/fasilitas' },
          { label: 'Ajukan Peminjaman' },
        ]}
      />

      <div className="max-w-[68ch] space-y-1.5">
        <h1 className="page-title text-[var(--text-primary)]">
          Ajukan Peminjaman Fasilitas
        </h1>
        <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
          Lengkapi lima tahapan berikut untuk mengajukan peminjaman ruangan.
          Jalur persetujuan ditentukan otomatis mengikuti jenis fasilitas yang
          Anda pilih.
        </p>
      </div>

      <React.Suspense fallback={<WizardFallback />}>
        <BookingWizard />
      </React.Suspense>
    </div>
  );
}
