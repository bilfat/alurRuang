'use client';

// PRD Ref: M10, D03, L03, F03; Design Ref: §12.3, §13
// Reusable terminal rejection modal for Ditmawa, LOGAS/ASUS, and Faculty:
// focuses safe Cancel button initially, explains exact rejected stage and terminal consequence
// (preserving historical ACC note for LOGAS), and handles 409 -> M20.

import * as React from 'react';
import { XCircle } from 'lucide-react';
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
  AdminReviewRoleMode,
  OverlayInjectedProps,
  RejectApplicationModalProps,
} from '../registry';

function getStageMeta(roleMode: AdminReviewRoleMode): {
  stageLabel: string;
  consequenceTitle: string;
  consequenceDescription: string;
} {
  if (roleMode === 'ditmawa') {
    return {
      stageLabel: 'Tahap Pemeriksaan Surat (Ditmawa)',
      consequenceTitle: 'Pengajuan ditutup secara permanen',
      consequenceDescription:
        'Surat akan berstatus Surat ditolak dan pengajuan ditutup permanen. Pemohon tidak dapat melanjutkan ke tahap gedung dan perlu membuat pengajuan baru bila ingin menjadwalkan ulang.',
    };
  }
  if (roleMode === 'logas') {
    return {
      stageLabel: 'Tahap Konfirmasi Peminjaman Gedung (LOGAS/ASUS)',
      consequenceTitle: 'Peminjaman ditolak dan pengajuan ditutup permanen',
      consequenceDescription:
        'Booking akan berstatus Peminjaman ditolak dan pengajuan ditutup secara permanen. Riwayat persetujuan surat (ACC) dari Ditmawa tetap tercatat sebagai arsip historis, namun slot ruangan tidak dikonfirmasi.',
    };
  }
  return {
    stageLabel: 'Tahap Persetujuan & Booking Fakultas',
    consequenceTitle: 'Pengajuan fakultas ditutup secara permanen',
    consequenceDescription:
      'Surat dan peminjaman akan berstatus ditolak serta pengajuan ditutup secara permanen. Pemohon perlu membuat pengajuan baru untuk menjadwalkan ulang.',
  };
}

export function RejectApplicationModal({
  applicationId,
  reference,
  eventName,
  roomName,
  startIso,
  endIso,
  roleMode,
  version,
  onRejected,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: RejectApplicationModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const cancelBtnRef = React.useRef<HTMLButtonElement>(null);
  const [reasonPublic, setReasonPublic] = React.useState('');
  const [reasonInternal, setReasonInternal] = React.useState('');
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const stageMeta = getStageMeta(roleMode);

  // Safe initial focus on non-destructive Batal button
  React.useEffect(() => {
    cancelBtnRef.current?.focus();
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const cleanedPublic = reasonPublic.trim();
    if (cleanedPublic.length < 5 || cleanedPublic.length > 1000) {
      setReasonError(
        'Alasan penolakan untuk pemohon wajib diisi antara 5 hingga 1.000 karakter.',
      );
      return;
    }

    submittingRef.current = true;
    setReasonError(null);
    setSubmitError(null);
    setPending(true);

    try {
      const res = await api.admin.decideApplication(applicationId, {
        action: 'REJECT',
        expected_version: version,
        reason_public: cleanedPublic,
        reason_internal: reasonInternal.trim() || undefined,
      });

      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'warning',
        title: 'Pengajuan ditolak',
        message: `Pengajuan ${reference} telah ditolak dan ditutup secara permanen.`,
      });
      onRejected?.(res.data);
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
            : 'Penolakan pengajuan belum dapat diproses. Silakan coba lagi.',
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
        title="Tolak pengajuan"
        description={`${reference} · ${stageMeta.stageLabel}`}
        icon={<XCircle className="h-5 w-5 text-[var(--danger-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone="danger"
          title={stageMeta.consequenceTitle}
          description={stageMeta.consequenceDescription}
        />

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-primary)]">
              {eventName}
            </span>
            <span className="tabular text-[12px] text-[var(--text-secondary)]">
              Versi v{version}
            </span>
          </div>
          <p className="mt-1 text-[var(--text-secondary)]">
            {roomName} · {formatWibInterval(startIso, endIso)}
          </p>
          <p className="mt-1 text-[12px] font-medium text-[var(--text-secondary)]">
            Tahap ditolak: {stageMeta.stageLabel}
          </p>
        </div>

        <Textarea
          label="Alasan Penolakan Publik (terlihat pemohon)"
          required
          value={reasonPublic}
          onChange={(e) => {
            setReasonPublic(e.target.value);
            if (reasonError) setReasonError(null);
          }}
          placeholder="Jelaskan alasan penolakan secara jelas dan objektif agar pemohon memahami tindak lanjut berikutnya…"
          helperText="Wajib 5–1.000 karakter. Ditampilkan pada halaman status pemohon."
          error={reasonError ?? undefined}
          maxLength={1000}
          showCount
          disabled={pending}
        />

        <Textarea
          label="Catatan Internal (khusus petugas)"
          value={reasonInternal}
          onChange={(e) => setReasonInternal(e.target.value)}
          placeholder="Catatan arsip internal khusus petugas…"
          helperText="Opsional. Hanya terlihat oleh petugas berwenang."
          maxLength={1000}
          showCount
          disabled={pending}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Penolakan belum berhasil disimpan"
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
          pendingLabel="Menolak pengajuan…"
        >
          Tolak Pengajuan
        </Button>
      </OverlayFooter>
    </form>
  );
}
