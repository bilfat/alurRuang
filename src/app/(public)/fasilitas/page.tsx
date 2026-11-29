// PRD Ref: P02; Design Ref: §4.1, §8.1, §8.2, §10
// Public Facility Catalog page (/fasilitas) in Operate mode.

import * as React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { Calendar } from 'lucide-react';
import { FacilityCatalog } from '@/components/facilities/FacilityCatalog';
import { Skeleton } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Katalog Fasilitas',
  description:
    'Cari dan bandingkan ruangan serta fasilitas kampus berdasarkan jenis, gedung, kapasitas, perlengkapan, dan ketersediaan waktu WIB.',
};

function CatalogFallback() {
  return (
    <div className="space-y-6" aria-busy="true">
      <Skeleton className="h-28 w-full rounded-[var(--radius-lg)]" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Skeleton key={idx} className="h-72 w-full rounded-[var(--radius-lg)]" />
        ))}
      </div>
    </div>
  );
}

export default function FacilitiesPage() {
  return (
    <div className="mx-auto max-w-[var(--public-max)] px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[65ch] space-y-1.5">
          <h1 className="page-title text-[var(--text-primary)]">
            Katalog Fasilitas Kampus
          </h1>
          <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
            Saring ruangan berdasarkan jalur umum atau fakultas, gedung,
            kapasitas, perlengkapan, serta jadwal WIB yang dibutuhkan.
          </p>
        </div>

        <Link
          href="/kalender"
          className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
        >
          <Calendar className="h-4 w-4" aria-hidden="true" />
          <span>Lihat Kalender Fasilitas</span>
        </Link>
      </div>

      <React.Suspense fallback={<CatalogFallback />}>
        <FacilityCatalog syncUrl />
      </React.Suspense>
    </div>
  );
}
