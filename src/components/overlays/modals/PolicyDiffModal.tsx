'use client';

// PRD Ref: M31; Design Ref: §8.1, §12.4, §12.5, §12.6, §13
// Policy / configuration diff confirmation modal with before/after table,
// dependency impact summary, and optional/required audit reason.

import * as React from 'react';
import { CalendarClock, GitCompareArrows } from 'lucide-react';
import { isApiError } from '@/lib/api';
import { formatWibDateTime } from '@/lib/ui/date-time';
import { AlertBanner, Button, Textarea } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type { OverlayInjectedProps, PolicyDiffModalProps } from '../registry';

export function PolicyDiffModal({
  title = 'Konfirmasi perubahan aturan',
  description = 'Periksa ringkasan perubahan sebelum diterapkan ke sistem.',
  effectiveAt,
  diffs,
  dependencies = [],
  requireReason = false,
  reasonLabel = 'Alasan perubahan',
  confirmLabel = 'Simpan Perubahan',
  onConfirm,
  close,
  setPending,
  pending,
}: PolicyDiffModalProps & OverlayInjectedProps) {
  const [reason, setReason] = React.useState('');
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanReason = reason.trim();
    if (requireReason && cleanReason.length < 5) {
      setReasonError('Alasan perubahan wajib diisi minimal 5 karakter.');
      return;
    }

    setReasonError(null);
    setSubmitError(null);
    setPending(true);
    try {
      const result = await onConfirm(cleanReason);
      setPending(false);
      if (result !== false) {
        close();
      }
    } catch (err: unknown) {
      setPending(false);
      if (isApiError(err)) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Perubahan tidak dapat disimpan. Silakan coba kembali.');
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title={title}
        description={description}
        icon={<GitCompareArrows className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        {effectiveAt ? (
          <div className="tabular inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3 py-2 text-[13px] text-[var(--text-secondary)]">
            <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Berlaku mulai: {formatWibDateTime(effectiveAt)}</span>
          </div>
        ) : null}

        <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
          <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)] text-[var(--text-secondary)]">
                <th className="px-3.5 py-2.5 font-semibold">Pengaturan</th>
                <th className="px-3.5 py-2.5 font-semibold">Sebelumnya</th>
                <th className="px-3.5 py-2.5 font-semibold">Sesudah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {diffs.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3.5 py-4 text-center text-[var(--text-secondary)]"
                  >
                    Tidak ada perubahan nilai yang terdeteksi.
                  </td>
                </tr>
              ) : (
                diffs.map((row, idx) => (
                  <tr key={`${row.field}-${idx}`}>
                    <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                      {row.field}
                    </td>
                    <td className="px-3.5 py-2.5 text-[var(--text-secondary)]">
                      {row.before || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 font-semibold text-[var(--info-fg)]">
                      {row.after || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {dependencies.length > 0 ? (
          <AlertBanner
            tone="warning"
            title="Dampak dan ketergantungan"
            description={
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {dependencies.map((dep, idx) => (
                  <li key={`${dep}-${idx}`}>{dep}</li>
                ))}
              </ul>
            }
          />
        ) : null}

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Perubahan ditolak"
            description={submitError}
          />
        ) : null}

        <Textarea
          label={reasonLabel}
          required={requireReason}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (reasonError) setReasonError(null);
          }}
          placeholder="Catatan singkat alasan perubahan untuk riwayat audit…"
          error={reasonError ?? undefined}
          disabled={pending}
          rows={3}
        />
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={diffs.length === 0}
          pending={pending}
          pendingLabel="Menyimpan perubahan…"
        >
          {confirmLabel}
        </Button>
      </OverlayFooter>
    </form>
  );
}
