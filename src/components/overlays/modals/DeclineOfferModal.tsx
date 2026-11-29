'use client';

// PRD Ref: M29; Design Ref: §13
// Alternative offer decline modal with optional reason and explicit disclosure
// that the underlying application remains active (not terminally rejected).

import * as React from 'react';
import { CalendarX2 } from 'lucide-react';
import { isApiError } from '@/lib/api';
import { formatWibDateTime } from '@/lib/ui/date-time';
import { AlertBanner, Button, Textarea } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  DeclineOfferModalProps,
  OverlayInjectedProps,
} from '../registry';

export function DeclineOfferModal({
  offerSummary,
  expiresAt,
  onConfirmDecline,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: DeclineOfferModalProps & OverlayInjectedProps) {
  const [reason, setReason] = React.useState('');
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setSubmitError(null);
    setPending(true);

    try {
      await onConfirmDecline(reason.trim());
      submittingRef.current = false;
      setPending(false);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        replace('stale-conflict', {
          title: 'Status penawaran telah berubah',
          message: err.message,
          onReload: async () => {
            await onStaleConflict?.();
          },
          onBack: close,
        });
        return;
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal menolak penawaran alternatif. Silakan coba lagi.',
      );
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title="Tolak tawaran alternatif"
        description="Konfirmasikan jika opsi ruangan atau jadwal yang ditawarkan belum sesuai."
        icon={<CalendarX2 className="h-5 w-5 text-[var(--text-secondary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone="warning"
          title="Pengajuan Anda tetap aktif, namun slot awal mungkin tidak tersedia"
          description="Menolak tawaran ini tidak membatalkan pengajuan utama Anda. Anda tetap dapat memilih jadwal lain secara mandiri atau menunggu arahan pengelola."
        />

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px]">
          <p className="font-semibold text-[var(--text-primary)]">
            {offerSummary}
          </p>
          <p className="tabular mt-0.5 text-[var(--text-secondary)]">
            Berlaku hingga {formatWibDateTime(expiresAt)}
          </p>
        </div>

        <Textarea
          label="Alasan penolakan (opsional)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Misalnya: kapasitas atau jam tidak sesuai dengan jadwal pembicara…"
          maxLength={300}
          showCount
          disabled={pending}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Tindakan belum berhasil"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          type="submit"
          variant="danger"
          pending={pending}
          pendingLabel="Menolak tawaran…"
        >
          Tolak Tawaran
        </Button>
      </OverlayFooter>
    </form>
  );
}
