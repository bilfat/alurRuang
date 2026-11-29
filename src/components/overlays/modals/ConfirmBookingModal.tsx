'use client';

// PRD Ref: M13, L03, B04; Design Ref: §9, §12.4, §13
// LOGAS/ASUS booking confirmation modal: displays reference, version, room/building,
// WIB interval, active ACC surat summary, mandatory operational checklist, non-blocking
// competing pending warning, idempotency key, and 409 -> M20 handling without optimistic confirmation.

import * as React from 'react';
import { CalendarCheck, FileCheck } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { generateId } from '@/lib/api/client';
import { formatWibDateTime, formatWibInterval } from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  Checkbox,
  Textarea,
  ToneBadge,
} from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  ConfirmBookingModalProps,
  OverlayInjectedProps,
} from '../registry';

const CONFIRM_CHECKLIST_ITEMS = [
  {
    id: 'acc_verified',
    label:
      'Persetujuan surat (ACC) Ditmawa pada revisi aktif sudah diperiksa dan berlaku.',
  },
  {
    id: 'operational_ready',
    label:
      'Kapasitas, fasilitas ruangan, serta dokumen tambahan tahap gedung memenuhi ketentuan operasional.',
  },
  {
    id: 'slot_clear',
    label:
      'Slot waktu WIB tidak bertabrakan dengan booking terkonfirmasi, jadwal eksternal, atau blokir ruangan.',
  },
] as const;

export function ConfirmBookingModal({
  applicationId,
  reference,
  eventName,
  roomName,
  buildingName,
  startIso,
  endIso,
  version,
  letterApprovedAt,
  letterApprovedBy,
  competingPendingCount = 0,
  onConfirmed,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: ConfirmBookingModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const idempotencyKeyRef = React.useRef<string>(
    generateId(`confirm_${applicationId}`),
  );
  const submittingRef = React.useRef(false);

  const [checkedMap, setCheckedMap] = React.useState<Record<string, boolean>>({
    acc_verified: false,
    operational_ready: false,
    slot_clear: false,
  });
  const [reasonPublic, setReasonPublic] = React.useState('');
  const [reasonInternal, setReasonInternal] = React.useState('');
  const [checklistError, setChecklistError] = React.useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const allChecked = CONFIRM_CHECKLIST_ITEMS.every((item) =>
    Boolean(checkedMap[item.id]),
  );

  const handleToggleChecklist = (id: string, checked: boolean) => {
    setCheckedMap((prev) => ({ ...prev, [id]: checked }));
    if (checklistError) setChecklistError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    if (!allChecked) {
      setChecklistError(
        'Centang seluruh daftar pemeriksaan operasional dan surat sebelum mengonfirmasi booking.',
      );
      return;
    }

    submittingRef.current = true;
    setChecklistError(null);
    setSubmitError(null);
    setPending(true);

    try {
      const res = await api.admin.decideApplication(applicationId, {
        action: 'CONFIRM',
        expected_version: version,
        checklist_confirmed: true,
        reason_public: reasonPublic.trim() || undefined,
        reason_internal: reasonInternal.trim() || undefined,
        idempotency_key: idempotencyKeyRef.current,
      });

      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'success',
        title: 'Booking terkonfirmasi',
        message: `Jadwal ${roomName} untuk ${reference} telah terkunci di kalender operasional.`,
      });
      onConfirmed?.(res.data);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409) {
        replace('stale-conflict', {
          title:
            err.code === 'SLOT_CONFLICT'
              ? 'Slot ruangan tidak lagi tersedia'
              : 'Data pengajuan telah diperbarui',
          message: err.message,
          deltaItems: [
            {
              label: 'Referensi',
              before: `${reference} (v${version})`,
              after:
                err.code === 'SLOT_CONFLICT'
                  ? 'Bentrok jadwal tetap terdeteksi'
                  : 'Versi terbaru tersedia',
            },
          ],
          onReload: async () => {
            await onStaleConflict?.();
          },
          onBack: close,
        });
        return;
      }

      if (isApiError(err) && err.field_errors?.checklist_confirmed) {
        setChecklistError(err.field_errors.checklist_confirmed);
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Konfirmasi booking belum dapat diproses. Silakan coba lagi.',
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
        title="Konfirmasi booking ruangan"
        description={`Referensi ${reference} · Versi v${version}`}
        icon={<CalendarCheck className="h-5 w-5 text-[var(--success-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-5">
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="mono-ref font-semibold text-[var(--text-primary)]">
              {reference}
            </span>
            <span className="tabular rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]">
              Versi v{version}
            </span>
          </div>
          <p className="mt-1.5 text-[14px] font-semibold text-[var(--text-primary)]">
            {eventName}
          </p>
          <p className="mt-0.5 text-[var(--text-secondary)]">
            {roomName} · {buildingName}
          </p>
          <p className="tabular mt-0.5 font-medium text-[var(--text-primary)]">
            {formatWibInterval(startIso, endIso)}
          </p>
        </div>

        {/* Active ACC surat summary (Info Blue) */}
        <div className="rounded-[var(--radius-md)] border border-[var(--info-border)]/40 bg-[var(--info-bg)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--info-fg)]">
              <FileCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Ringkasan Persetujuan Surat Aktif</span>
            </div>
            <ToneBadge tone="info" icon="FileCheck" label="Surat disetujui" />
          </div>
          <p className="mt-1.5 mb-0 text-[13px] leading-[20px] text-[var(--text-primary)]">
            {letterApprovedBy
              ? `Disetujui oleh ${letterApprovedBy}`
              : 'Surat permohonan telah disetujui Ditmawa pada revisi aktif'}
            {letterApprovedAt
              ? ` · ${formatWibDateTime(letterApprovedAt)}`
              : '.'}
          </p>
        </div>

        {/* Non-blocking competing pending requests warning */}
        {competingPendingCount > 0 ? (
          <AlertBanner
            tone="warning"
            title={`Terdapat ${competingPendingCount} pengajuan lain pada rentang jadwal yang beririsan`}
            description="Mengonfirmasi booking ini akan mengunci slot di kalender operasional dan menandai pengajuan lain yang beririsan sebagai bentrok (slot tidak tersedia), bukan menolaknya secara otomatis."
          />
        ) : null}

        {/* Mandatory operational & ACC checklist */}
        <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
          <legend className="px-1 text-[14px] font-semibold text-[var(--text-primary)]">
            Pemeriksaan operasional & ACC wajib
            <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
              *
            </span>
          </legend>
          <div className="divide-y divide-[var(--border-subtle)]">
            {CONFIRM_CHECKLIST_ITEMS.map((item) => (
              <Checkbox
                key={item.id}
                label={item.label}
                checked={Boolean(checkedMap[item.id])}
                onCheckedChange={(val) =>
                  handleToggleChecklist(item.id, val === true)
                }
                disabled={pending}
              />
            ))}
          </div>
          {checklistError ? (
            <p
              role="alert"
              className="mt-2 text-[13px] font-medium text-[var(--danger-fg)]"
            >
              {checklistError}
            </p>
          ) : null}
        </fieldset>

        <div className="space-y-4">
          <Textarea
            label="Catatan Publik (terlihat pemohon)"
            value={reasonPublic}
            onChange={(e) => setReasonPublic(e.target.value)}
            placeholder="Contoh: Booking ruangan terkonfirmasi. Koordinasikan pengambilan kunci dan tata letak dengan petugas gedung H-1."
            helperText="Opsional. Ditampilkan pada halaman status pemohon dan bukti booking."
            maxLength={1000}
            showCount
            disabled={pending}
          />

          <Textarea
            label="Catatan Internal (khusus petugas)"
            value={reasonInternal}
            onChange={(e) => setReasonInternal(e.target.value)}
            placeholder="Catatan teknis kesiapan ruangan, perlengkapan, atau serah terima kunci…"
            helperText="Opsional. Hanya terlihat oleh petugas pengelola berwenang."
            maxLength={1000}
            showCount
            disabled={pending}
          />
        </div>

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Konfirmasi booking belum berhasil disimpan"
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
          variant="primary"
          pending={pending}
          pendingLabel="Mengonfirmasi booking…"
        >
          Konfirmasi Booking
        </Button>
      </OverlayFooter>
    </form>
  );
}
