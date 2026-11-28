'use client';

// PRD Ref: M20; Design Ref: §10, §11, §13
// Optimistic concurrency / 409 stale conflict modal — never silently retries.

import * as React from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { AlertBanner, Button } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  StaleConflictModalProps,
} from '../registry';

export function StaleConflictModal({
  title = 'Data telah diperbarui',
  message = 'Data telah berubah sejak halaman dibuka. Muat data terbaru sebelum melanjutkan tindakan Anda.',
  deltaItems = [],
  reloadLabel = 'Muat Data Terbaru',
  backLabel = 'Kembali',
  onReload,
  onBack,
  close,
  setPending,
  pending,
}: StaleConflictModalProps & OverlayInjectedProps) {
  const [reloadError, setReloadError] = React.useState<string | null>(null);

  const handleReload = async () => {
    setReloadError(null);
    setPending(true);
    try {
      await onReload();
      setPending(false);
      close();
    } catch {
      setPending(false);
      setReloadError(
        'Gagal memuat data terbaru. Periksa koneksi Anda lalu coba kembali.',
      );
    }
  };

  return (
    <>
      <OverlayHeader
        title={title}
        description="Perubahan Anda tidak otomatis dikirim ulang agar tidak menimpa pembaruan terbaru."
        icon={<TriangleAlert className="h-5 w-5 text-[var(--warning-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone="warning"
          title="Versi data tidak lagi mutakhir"
          description={message}
        />

        {deltaItems.length > 0 ? (
          <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)] text-[var(--text-secondary)]">
                  <th className="px-3 py-2 font-semibold">Bagian</th>
                  <th className="px-3 py-2 font-semibold">Saat dibuka</th>
                  <th className="px-3 py-2 font-semibold">Terbaru</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {deltaItems.map((item, idx) => (
                  <tr key={`${item.label}-${idx}`}>
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                      {item.label}
                    </td>
                    <td className="px-3 py-2 text-[var(--text-secondary)]">
                      {item.before ?? '—'}
                    </td>
                    <td className="px-3 py-2 font-semibold text-[var(--text-primary)]">
                      {item.after ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {reloadError ? (
          <AlertBanner
            tone="danger"
            title="Gagal memuat ulang"
            description={reloadError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => {
            close();
            onBack?.();
          }}
        >
          {backLabel}
        </Button>
        <Button
          variant="primary"
          pending={pending}
          pendingLabel="Memuat data terbaru…"
          leadingIcon={<RefreshCw className="h-4 w-4" />}
          onClick={handleReload}
        >
          {reloadLabel}
        </Button>
      </OverlayFooter>
    </>
  );
}
