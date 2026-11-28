'use client';

// PRD Ref: X03; Design Ref: §12.2, §15.2
// Client error boundary: safe generic copy, zero raw stack traces, optional digest correlation ref,
// safe reset retry (never auto-retriggers mutations).

import Link from 'next/link';
import { AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react';
import { Button, Card } from '@/components/ui';

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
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
          <AlertCircle className="h-7 w-7" />
        </div>

        <h1 className="page-title text-[var(--text-primary)]">
          Terjadi kendala
        </h1>

        <p className="mx-auto mt-2.5 max-w-[44ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
          Halaman tidak dapat ditampilkan untuk sementara waktu. Tidak ada
          pengiriman ulang tindakan secara otomatis — silakan muat ulang
          tampilan atau kembali ke beranda.
        </p>

        {error?.digest ? (
          <p className="mono-ref mt-3 rounded-[var(--radius-sm)] bg-[var(--slate-100)] px-3 py-1.5 text-[var(--text-secondary)]">
            ID rujukan: {error.digest}
          </p>
        ) : null}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button
            variant="primary"
            leadingIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => reset()}
          >
            Coba Muat Ulang
          </Button>
          <Link
            href="/"
            className="btn btn-secondary min-h-[44px] px-4 py-2.5 text-[14px]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>
      </Card>
    </main>
  );
}
