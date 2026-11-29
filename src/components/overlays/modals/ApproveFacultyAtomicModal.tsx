'use client';

// PRD Ref: M14, F03, B06; Design Ref: §9, §12.5, §13
// Faculty 1-stage atomic approval modal: transitions BOTH letter_status: APPROVED (Info Blue)
// AND booking_status: CONFIRMED (Success Green) in a single atomic transaction (action: 'APPROVE_ATOMIC').
// Enforces mandatory administrative + slot readiness checklist, non-blocking competing pending warning,
// optional public & internal notes, idempotency key, and 409 -> M20 handling with ZERO partial approval.

import * as React from 'react';
import { CalendarCheck, CheckCircle2, FileCheck } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { generateId } from '@/lib/api/client';
import { formatWibInterval } from '@/lib/ui/date-time';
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
  ApproveFacultyAtomicModalProps,
  OverlayInjectedProps,
} from '../registry';

const FACULTY_ATOMIC_CHECKLIST_ITEMS = [
  {
    id: 'administrative_verified',
    label:
      'Identitas pemohon, organisasi, dan kelengkapan surat permohonan fakultas telah diperiksa.',
  },
  {
    id: 'facility_ready',
    label:
      'Kapasitas, fasilitas wajib, dan ketentuan peminjaman ruangan fakultas terpenuhi.',
  },
  {
    id: 'slot_clear',
    label:
      'Slot waktu WIB tersedia tanpa bentrok dengan booking terkonfirmasi, jadwal perkuliahan/blokir, atau jadwal eksternal.',
  },
] as const;

export function ApproveFacultyAtomicModal({
  applicationId,
  reference,
  eventName,
  roomName,
  buildingName,
  ownerUnitName,
  startIso,
  endIso,
  version,
  competingPendingCount = 0,
  onApproved,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: ApproveFacultyAtomicModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const idempotencyKeyRef = React.useRef<string>(
    generateId(`faculty_atomic_${applicationId}`),
  );
  const submittingRef = React.useRef(false);

  const [checkedMap, setCheckedMap] = React.useState<Record<string, boolean>>({
    administrative_verified: false,
    facility_ready: false,
    slot_clear: false,
  });
  const [reasonPublic, setReasonPublic] = React.useState('');
  const [reasonInternal, setReasonInternal] = React.useState('');
  const [checklistError, setChecklistError] = React.useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const allChecked = FACULTY_ATOMIC_CHECKLIST_ITEMS.every((item) =>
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
        'Centang seluruh daftar pemeriksaan administratif dan kesiapan slot sebelum menyetujui pengajuan.',
      );
      return;
    }

    submittingRef.current = true;
    setChecklistError(null);
    setSubmitError(null);
    setPending(true);

    try {
      const res = await api.admin.decideApplication(applicationId, {
        action: 'APPROVE_ATOMIC',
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
        title: 'Surat disetujui & booking terkonfirmasi',
        message: `Persetujuan satu jalur untuk ${reference} selesai. Jadwal ${roomName} telah terkunci di kalender fakultas.`,
      });
      onApproved?.(res.data);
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
                  ? 'Bentrok jadwal tetap terdeteksi · surat dan booking tetap belum disetujui'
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
          : 'Persetujuan satu jalur belum dapat diproses. Silakan coba lagi.',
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
        title="Setujui surat & konfirmasi booking"
        description={`Referensi ${reference} · Versi v${version}`}
        icon={<CheckCircle2 className="h-5 w-5 text-[var(--success-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-5">
        {/* Application & slot summary */}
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
            {ownerUnitName ? ` · ${ownerUnitName}` : ''}
          </p>
          <p className="tabular mt-0.5 font-medium text-[var(--text-primary)]">
            {formatWibInterval(startIso, endIso)}
          </p>
        </div>

        {/* Dual-outcome atomic summary: Info Blue (Letter) + Success Green (Booking) */}
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
          <p className="m-0 text-[13px] font-semibold text-[var(--text-primary)]">
            Dampak Persetujuan Satu Jalur (Transaksi Tunggal)
          </p>
          <p className="mt-1 mb-3 text-[13px] leading-[20px] text-[var(--text-secondary)]">
            Persetujuan satu jalur: surat disetujui sekaligus mengonfirmasi
            peminjaman ruangan dalam satu transaksi. Jika slot sudah terisi,
            keduanya dibatalkan tanpa persetujuan sebagian.
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--info-border)]/40 bg-[var(--info-bg)] px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-[var(--info-fg)]">
                <FileCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Status Surat</span>
              </div>
              <ToneBadge
                tone="info"
                icon="FileCheck"
                label="Surat disetujui"
              />
            </div>

            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--success-border)]/40 bg-[var(--success-bg)] px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-[var(--success-fg)]">
                <CalendarCheck
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">Status Ruangan</span>
              </div>
              <ToneBadge
                tone="success"
                icon="CalendarCheck"
                label="Booking terkonfirmasi"
              />
            </div>
          </div>
        </div>

        {/* Non-blocking competing pending requests warning */}
        {competingPendingCount > 0 ? (
          <AlertBanner
            tone="warning"
            title={`Terdapat ${competingPendingCount} pengajuan lain pada rentang jadwal yang beririsan`}
            description="Mengonfirmasi transaksi ini akan mengunci slot di kalender fakultas dan menandai pengajuan lain yang beririsan sebagai bentrok (slot tidak tersedia), bukan menolaknya secara otomatis."
          />
        ) : null}

        {/* Mandatory administrative & slot readiness checklist */}
        <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
          <legend className="px-1 text-[14px] font-semibold text-[var(--text-primary)]">
            Pemeriksaan administratif &amp; kesiapan slot wajib
            <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
              *
            </span>
          </legend>
          <div className="divide-y divide-[var(--border-subtle)]">
            {FACULTY_ATOMIC_CHECKLIST_ITEMS.map((item) => (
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
            placeholder="Contoh: Surat disetujui dan peminjaman ruangan fakultas telah terkonfirmasi. Koordinasikan akses ruangan H-1."
            helperText="Opsional. Ditampilkan pada halaman status pemohon dan bukti booking."
            maxLength={1000}
            showCount
            disabled={pending}
          />

          <Textarea
            label="Catatan Internal (khusus petugas)"
            value={reasonInternal}
            onChange={(e) => setReasonInternal(e.target.value)}
            placeholder="Catatan verifikasi kemahasiswaan fakultas atau kesiapan teknis ruangan…"
            helperText="Opsional. Hanya terlihat oleh petugas pengelola fakultas berwenang."
            maxLength={1000}
            showCount
            disabled={pending}
          />
        </div>

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Persetujuan satu jalur belum berhasil disimpan"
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
          pendingLabel="Menyetujui & mengonfirmasi…"
        >
          Setujui Surat &amp; Konfirmasi Booking
        </Button>
      </OverlayFooter>
    </form>
  );
}
