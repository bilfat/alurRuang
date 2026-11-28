// PRD Ref: X02; Design Ref: §12.2, §15.2
// 404 Not Found system page: generic copy without disclosing private resource existence.

import Link from 'next/link';
import { ArrowLeft, Compass, Search } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-[100dvh] items-center justify-center bg-[var(--canvas)] px-4 py-12 focus:outline-none"
    >
      <div className="w-full max-w-[480px] rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6 text-center shadow-[var(--shadow-1)] sm:p-8">
        <div
          className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--slate-100)] text-[var(--text-secondary)]"
          aria-hidden="true"
        >
          <Compass className="h-7 w-7" />
        </div>

        <h1 className="page-title text-[var(--text-primary)]">
          Halaman tidak ditemukan
        </h1>

        <p className="mx-auto mt-2.5 max-w-[42ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
          Tautan yang Anda buka tidak tersedia, telah dipindahkan, atau
          memerlukan kode akses privat yang sah untuk dapat diakses.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            href="/"
            className="btn btn-primary min-h-[44px] px-4 py-2.5 text-[14px]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>
          <Link
            href="/lacak"
            className="btn btn-secondary min-h-[44px] px-4 py-2.5 text-[14px]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Lacak Pengajuan</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
