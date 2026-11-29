'use client';

// PRD Ref: M22, L03, F03; Design Ref: §12.4, §12.5, §13
// Booking cancellation decision & operational cancellation modal:
// - mode 'decide_request': approve (APPROVE_CANCELLATION, releases slot) or deny (DENY_CANCELLATION, mandatory reason)
// - mode 'operational_cancel': operational cancellation of confirmed booking (CANCEL_OPERATIONAL, mandatory reason)
// Safe initial focus always lands on Batal.

import * as React from 'react';
import { Ban, ShieldAlert } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { formatWibInterval } from '@/lib/ui/date-time';
import { AlertBanner, Button, Textarea } from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  CancellationDecisionModalProps,
  OverlayInjectedProps,
} from '../registry';

type RequestDecisionChoice = 'APPROVE_CANCELLATION' | 'DENY_CANCELLATION';

export function CancellationDecisionModal({
  mode,
  applicationId,
  reference,
  eventName,
  roomName,
  buildingName,
  startIso,
  endIso,
  version,
  applicantCancelReason,
  onCompleted,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: CancellationDecisionModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const cancelBtnRef = React.useRef<HTMLButtonElement>(null);
  const submittingRef = React.useRef(false);

  const [decision, setDecision] = React.useState<RequestDecisionChoice>(
    'APPROVE_CANCELLATION',
  );
  const [reasonPublic, setReasonPublic] = React.useState('');
  const [reasonInternal, setReasonInternal] = React.useState('');
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const isDecideRequest = mode === 'decide_request';
  const requiresPublicReason =
    !isDecideRequest || decision === 'DENY_CANCELLATION';

  // Safe initial focus on non-destructive Batal button
  React.useEffect(() => {
    cancelBtnRef.current?.focus();
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const cleanPublic = reasonPublic.trim();
    if (requiresPublicReason && (cleanPublic.length < 5 || cleanPublic.length > 1000)) {
      setReasonError(
        isDecideRequest
          ? 'Alasan penolakan permintaan pembatalan wajib diisi minimal 5 karakter.'
          : 'Alasan pembatalan operasional untuk pemohon wajib diisi minimal 5 karakter.',
      );
      return;
    }

    submittingRef.current = true;
    setReasonError(null);
    setSubmitError(null);
    setPending(true);

    const action = isDecideRequest ? decision : 'CANCEL_OPERATIONAL';

    try {
      const res = await api.admin.decideApplication(applicationId, {
        action,
        expected_version: version,
        reason_public: cleanPublic || undefined,
        reason_internal: reasonInternal.trim() || undefined,
      });

      submittingRef.current = false;
      setPending(false);

      if (action === 'APPROVE_CANCELLATION') {
        toast({
          tone: 'success',
          title: 'Pembatalan disetujui',
          message: `Booking ${reference} dibatalkan dan slot ${roomName} telah dilepaskan di kalender.`,
        });
      } else if (action === 'DENY_CANCELLATION') {
        toast({
          tone: 'info',
          title: 'Permintaan pembatalan ditolak',
          message: `Booking ${reference} tetap berstatus terkonfirmasi dan slot tetap terkunci.`,
        });
      } else {
        toast({
          tone: 'warning',
          title: 'Booking dibatalkan secara operasional',
          message: `Booking ${reference} dibatalkan dan slot ${roomName} dilepaskan dari kalender.`,
        });
      }

      onCompleted?.(res.data);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        replace('stale-conflict', {
          title: 'Data pengajuan telah diperbarui',
          message: err.message,
          deltaItems: [
            {
              label: 'Referensi',
              before: `${reference} (v${version})`,
              after: 'Versi terbaru tersedia',
            },
          ],
          onReload: async () => {
            await onStaleConflict?.();
          },
          onBack: close,
        });
        return;
      }

      if (isApiError(err) && err.field_errors?.reason_public) {
        setReasonError(err.field_errors.reason_public);
      } else {
        setSubmitError(
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Keputusan pembatalan belum dapat diproses. Silakan coba lagi.',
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
          isDecideRequest
            ? 'Putuskan permintaan pembatalan'
            : 'Batalkan booking operasional'
        }
        description={`Referensi ${reference} · Versi v${version}`}
        icon={
          isDecideRequest ? (
            <ShieldAlert className="h-5 w-5 text-[var(--warning-fg)]" />
          ) : (
            <Ban className="h-5 w-5 text-[var(--danger-fg)]" />
          )
        }
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px]">
          <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
            {eventName}
          </p>
          <p className="mt-0.5 mb-0 text-[var(--text-secondary)]">
            {roomName} · {buildingName}
          </p>
          <p className="tabular mt-0.5 mb-0 font-medium text-[var(--text-primary)]">
            {formatWibInterval(startIso, endIso)}
          </p>
        </div>

        {isDecideRequest ? (
          <>
            <div className="rounded-[var(--radius-md)] border border-[var(--warning-border)]/45 bg-[var(--warning-bg)] p-3.5 text-[13px]">
              <p className="m-0 text-[12px] font-semibold text-[var(--warning-fg)]">
                Alasan permintaan pembatalan dari pemohon
              </p>
              <p className="mt-1 mb-0 text-[var(--text-primary)]">
                {applicantCancelReason?.trim() ||
                  'Pemohon mengajukan pembatalan terhadap booking terkonfirmasi ini.'}
              </p>
            </div>

            <fieldset className="space-y-2.5 border-0 p-0">
              <legend className="mb-1.5 text-[14px] font-semibold text-[var(--text-primary)]">
                Pilih keputusan pembatalan
                <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
                  *
                </span>
              </legend>

              <label
                className={[
                  'flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border p-3.5 transition-colors',
                  decision === 'APPROVE_CANCELLATION'
                    ? 'border-[var(--primary)] bg-[var(--brand-50)]/60'
                    : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]',
                ].join(' ')}
              >
                <input
                  type="radio"
                  name="cancellation-decision"
                  value="APPROVE_CANCELLATION"
                  checked={decision === 'APPROVE_CANCELLATION'}
                  onChange={() => {
                    setDecision('APPROVE_CANCELLATION');
                    setReasonError(null);
                  }}
                  disabled={pending}
                  className="mt-1 h-4 w-4 accent-[var(--primary)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-[var(--text-primary)]">
                    Setujui Pembatalan
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-[20px] text-[var(--text-secondary)]">
                    Booking berstatus dibatalkan, pengajuan ditutup, dan slot
                    ruangan dilepaskan secara atomik pada kalender operasional.
                  </span>
                </span>
              </label>

              <label
                className={[
                  'flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border p-3.5 transition-colors',
                  decision === 'DENY_CANCELLATION'
                    ? 'border-[var(--primary)] bg-[var(--brand-50)]/60'
                    : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]',
                ].join(' ')}
              >
                <input
                  type="radio"
                  name="cancellation-decision"
                  value="DENY_CANCELLATION"
                  checked={decision === 'DENY_CANCELLATION'}
                  onChange={() => {
                    setDecision('DENY_CANCELLATION');
                    setReasonError(null);
                  }}
                  disabled={pending}
                  className="mt-1 h-4 w-4 accent-[var(--primary)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-[var(--text-primary)]">
                    Tolak Permintaan
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-[20px] text-[var(--text-secondary)]">
                    Booking tetap berstatus terkonfirmasi dan slot tetap
                    terkunci. Wajib menyertakan alasan publik bagi pemohon.
                  </span>
                </span>
              </label>
            </fieldset>
          </>
        ) : (
          <AlertBanner
            tone="danger"
            title="Slot akan dilepaskan dan booking ditutup permanen"
            description="Pembatalan operasional mengubah status booking menjadi Dibatalkan, menutup pengajuan, dan melepaskan jadwal di kalender. Alasan publik wajib diisi agar pemohon mengetahui tindak lanjut."
          />
        )}

        <Textarea
          label={
            requiresPublicReason
              ? 'Alasan Publik (wajib, terlihat pemohon)'
              : 'Catatan Publik (opsional, terlihat pemohon)'
          }
          required={requiresPublicReason}
          value={reasonPublic}
          onChange={(e) => {
            setReasonPublic(e.target.value);
            if (reasonError) setReasonError(null);
          }}
          placeholder={
            !isDecideRequest
              ? 'Contoh: Ruangan tidak dapat digunakan sementara karena perbaikan darurat instalasi listrik.'
              : decision === 'DENY_CANCELLATION'
                ? 'Jelaskan mengapa permintaan pembatalan tidak dapat disetujui…'
                : 'Contoh: Permintaan pembatalan disetujui. Slot ruangan telah dilepaskan.'
          }
          helperText={
            requiresPublicReason
              ? 'Wajib 5–1.000 karakter. Ditampilkan pada halaman status pemohon.'
              : 'Opsional. Ditampilkan pada halaman status pemohon.'
          }
          error={reasonError ?? undefined}
          maxLength={1000}
          showCount
          disabled={pending}
        />

        <Textarea
          label="Catatan Internal (khusus petugas)"
          value={reasonInternal}
          onChange={(e) => setReasonInternal(e.target.value)}
          placeholder="Catatan koordinasi internal petugas gedung atau unit terkait…"
          helperText="Opsional. Hanya terlihat oleh petugas berwenang."
          maxLength={1000}
          showCount
          disabled={pending}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Keputusan pembatalan belum berhasil disimpan"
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
          variant={
            !isDecideRequest || decision === 'APPROVE_CANCELLATION'
              ? 'danger'
              : 'primary'
          }
          pending={pending}
          pendingLabel="Memproses keputusan…"
        >
          {!isDecideRequest
            ? 'Batalkan Booking'
            : decision === 'APPROVE_CANCELLATION'
              ? 'Setujui Pembatalan'
              : 'Tolak Permintaan'}
        </Button>
      </OverlayFooter>
    </form>
  );
}
