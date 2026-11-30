'use client';

// Prominent global simulation indicator (FR-01) so users see demo limits
// across Katalog, Kalender, Wizard, Tracking, and Admin workspaces without visiting /privasi.

import { Info } from 'lucide-react';

export interface SimulationBannerProps {
  variant?: 'public' | 'admin';
}

export function SimulationBanner({ variant = 'public' }: SimulationBannerProps) {
  return (
    <div
      role="status"
      aria-label="Penanda mode simulasi prototipe"
      className="border-b border-[var(--info-border)]/25 bg-[var(--info-bg)] text-[var(--info-fg)]"
    >
      <div
        className={[
          'mx-auto flex items-start gap-2.5 px-4 py-2 text-[12px] leading-[18px] md:items-center md:px-6 md:text-[13px]',
          variant === 'public'
            ? 'max-w-[var(--public-max)] min-[1200px]:px-8'
            : 'max-w-[1440px] xl:px-8 2xl:max-w-[1600px]',
        ].join(' ')}
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 md:mt-0" aria-hidden="true" />
        <p className="m-0 min-w-0 flex-1">
          <strong className="font-semibold">Mode demo (Simulasi Lokal).</strong>{' '}
          Ketersediaan, pengesahan DKKA/Ditmawa, dan konfirmasi ASUS menggunakan data
          simulasi di peramban ini — belum tersinkron dengan sistem resmi kampus
          (LOGAS/TERRAS).
        </p>
      </div>
    </div>
  );
}
