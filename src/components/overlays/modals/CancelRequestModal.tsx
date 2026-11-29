'use client';

// PRD Ref: M21; Design Ref: §13, §14 (B10)
// Applicant cancellation confirmation modal adapting dynamically to booking state:
// pre-confirmed closes immediately; confirmed submits cancellation request while
// keeping booking locked until operator approves.

import * as React from 'react';
import { Ban } from 'lucide-react';
import { isApiError } from '@/lib/api';
import { formatWibInterval } from '@/lib/ui/date-time';
import { AlertBanner, Button, Textarea } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  CancelRequestModalProps,
  OverlayInjectedProps,
} from '../registry';

export function CancelRequestModal({
  reference,
  eventName,
  roomName,
  startIso,
  endIso,
  isConfirmedBooking,
  onConfirmCancel,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: CancelRequestModalProps & OverlayInjectedProps) {
  const cancelBtnRef = React.useRef<HTMLButtonElement>(null);
  const [reason, setReason] = React.useState('');
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  // Safe initial focus on non-destructive Batal button
  React.useEffect(() => {
    cancelBtnRef.current?.focus();
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;
    const cleaned = reason.trim();
    if (cleaned.length < 5) {
      setReasonError('Alasan pembatalan wajib diisi minimal 5 karakter.');
      return;
    }

    submittingRef.current = true;
    setReasonError(null);
    setSubmitError(null);
    setPending(true);

    try {
      await onConfirmCancel(cleaned);
      submittingRef.current = false;
      setPending(false);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        replace('stale-conflict', {
          title: 'Status pengajuan telah berubah',
          message: err.message,
          onReload: async () => {
            await onStaleConflict?.();
          },
          onBack: close,
        });
        return;
      }

      if (isApiError(err) && err.field_errors?.reason) {
        setReasonError(err.field_errors.reason);
      } else {
        setSubmitError(
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Permintaan pembatalan belum dapat diproses. Silakan coba lagi.',
        );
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
        title={
          isConfirmedBooking
            ? 'Ajukan pembatalan booking'
            : 'Batalkan pengajuan'
        }
        description={`Pengajuan ${reference} · ${eventName}`}
        icon={<Ban className="h-5 w-5 text-[var(--danger-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone={isConfirmedBooking ? 'warning' : 'danger'}
          title={
            isConfirmedBooking
              ? 'Slot tetap terkunci sampai pengelola memutuskan'
              : 'Pengajuan akan langsung ditutup'
          }
          description={
            isConfirmedBooking
              ? 'Karena booking sudah terkonfirmasi, permintaan pembatalan akan dikirim ke pengelola fasilitas. Status booking tetap terkonfirmasi hingga pengelola menyetujui pembatalan.'
              : 'Tindakan ini akan menutup pengajuan secara permanen. Riwayat pengajuan dan dokumen tetap tersimpan sebagai arsip, namun Anda perlu membuat pengajuan baru bila ingin menjadwalkan ulang.'
          }
        />

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px]">
          <p className="font-semibold text-[var(--text-primary)]">{roomName}</p>
          <p className="tabular mt-0.5 text-[var(--text-secondary)]">
            {formatWibInterval(startIso, endIso)}
          </p>
        </div>

        <Textarea
          label="Alasan pembatalan"
          required
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (reasonError) setReasonError(null);
          }}
          placeholder="Jelaskan alasan pembatalan kegiatan atau perubahan rencana…"
          helperText="Minimal 5 karakter. Alasan akan tercatat pada riwayat pengajuan."
          error={reasonError ?? undefined}
          maxLength={500}
          showCount
          disabled={pending}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Pembatalan belum berhasil diproses"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button
          ref={cancelBtnRef}
          variant="secondary"
          onClick={close}
          disabled={pending}
        >
          Batal
        </Button>
        <Button
          type="submit"
          variant="danger"
          pending={pending}
          pendingLabel={
            isConfirmedBooking ? 'Mengajukan pembatalan…' : 'Membatalkan…'
          }
        >
          {isConfirmedBooking ? 'Ajukan Pembatalan' : 'Batalkan Pengajuan'}
        </Button>
      </OverlayFooter>
    </form>
  );
}
