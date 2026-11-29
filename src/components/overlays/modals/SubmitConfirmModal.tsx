'use client';

// PRD Ref: M03; Design Ref: §10, §13, §14
// Final application submission confirmation modal with automatic approval route,
// double-click lock, and 409 slot-conflict handoff to ConflictWarningModal.

import * as React from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  FileText,
  Send,
  Users,
} from 'lucide-react';
import { isApiError } from '@/lib/api';
import { formatCapacity, formatWibInterval } from '@/lib/ui/date-time';
import { AlertBanner, Button, KeyValueList, ToneBadge } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  SubmitConfirmModalProps,
} from '../registry';

export function SubmitConfirmModal({
  eventName,
  roomName,
  buildingName,
  ownerUnitName,
  facilityType,
  approvalRoute,
  startIso,
  endIso,
  participantCount,
  uploadedFilesCount,
  consentAccepted,
  pendingOverlapCount = 0,
  onConfirmSubmit,
  onSlotConflict,
  close,
  replace,
  setPending,
  pending,
}: SubmitConfirmModalProps & OverlayInjectedProps) {
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const isPublicTwoStage = approvalRoute === 'PUBLIC_TWO_STAGE';
  const intervalLabel = formatWibInterval(startIso, endIso);

  const handleConfirm = async () => {
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setSubmitError(null);
    setPending(true);

    try {
      await onConfirmSubmit();
      submittingRef.current = false;
      setPending(false);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409 && err.code === 'SLOT_CONFLICT') {
        replace('conflict-warning', {
          variant: 'SLOT_UNAVAILABLE',
          roomName,
          buildingName,
          startIso,
          endIso,
          explanation: err.message,
          onChooseOther: onSlotConflict,
        });
        return;
      }

      if (isApiError(err)) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError(
          'Pengajuan belum berhasil dikirim. Data formulir Anda tetap aman; silakan coba lagi.',
        );
      }
    }
  };

  return (
    <>
      <OverlayHeader
        title="Konfirmasi kirim pengajuan"
        description="Periksa ringkasan kegiatan, jadwal WIB, dan jalur persetujuan sebelum mengirim."
        icon={<Send className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone="info"
          title="Pengajuan ini belum menjadi booking resmi"
          description={
            isPublicTwoStage
              ? 'Setelah dikirim, surat diperiksa Ditmawa terlebih dahulu. Apabila surat disetujui, Anda masih harus meneruskan pengajuan ke pengelola gedung agar jadwal dapat dikonfirmasi.'
              : 'Setelah dikirim, pengajuan diperiksa oleh Kemahasiswaan Fakultas. Jadwal baru resmi terpesan setelah petugas menyetujui surat sekaligus mengonfirmasi booking.'
          }
        />

        {pendingOverlapCount > 0 ? (
          <AlertBanner
            tone="warning"
            title={`Ada ${pendingOverlapCount} pengajuan lain yang bersaing pada slot ini`}
            description="Pengajuan tetap dapat dikirim, namun slot belum terkunci sampai konfirmasi resmi diterbitkan."
          />
        ) : null}

        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[15px] font-semibold text-[var(--text-primary)]">
              {eventName}
            </p>
            <ToneBadge
              tone={facilityType === 'PUBLIC' ? 'info' : 'offer'}
              icon="Info"
              label={
                isPublicTwoStage
                  ? 'Jalur Umum (2 Tahap)'
                  : 'Jalur Fakultas (1 Tahap)'
              }
            />
          </div>

          <KeyValueList
            columns={2}
            items={[
              {
                label: 'Ruangan & Gedung',
                value: (
                  <span className="inline-flex items-start gap-1.5">
                    <Building2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <span>
                      {roomName} · {buildingName}
                    </span>
                  </span>
                ),
              },
              {
                label: 'Jadwal (WIB)',
                value: (
                  <span className="tabular inline-flex items-start gap-1.5">
                    <CalendarClock
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <span>{intervalLabel}</span>
                  </span>
                ),
              },
              {
                label: 'Unit Pengelola',
                value: ownerUnitName,
              },
              {
                label: 'Perkiraan Peserta',
                value: (
                  <span className="tabular inline-flex items-center gap-1.5">
                    <Users
                      className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <span>{formatCapacity(participantCount)}</span>
                  </span>
                ),
              },
              {
                label: 'Dokumen Terlampir',
                value: (
                  <span className="tabular inline-flex items-center gap-1.5">
                    <FileText
                      className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <span>{uploadedFilesCount} berkas siap kirim</span>
                  </span>
                ),
              },
              {
                label: 'Persetujuan Privasi',
                value: (
                  <span className="inline-flex items-center gap-1.5 text-[var(--success-fg)] font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {consentAccepted ? 'Telah disetujui' : 'Belum disetujui'}
                    </span>
                  </span>
                ),
              },
            ]}
          />
        </div>

        <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
          Setelah pengajuan diterima, sistem akan menampilkan nomor referensi
          serta kode dan tautan akses privat satu kali untuk memantau proses
          pengajuan Anda.
        </p>

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Pengajuan belum dapat dikirim"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Periksa Lagi
        </Button>
        <Button
          variant="primary"
          pending={pending}
          pendingLabel="Mengirim pengajuan…"
          leadingIcon={<Send className="h-4 w-4" />}
          onClick={handleConfirm}
        >
          Kirim Pengajuan
        </Button>
      </OverlayFooter>
    </>
  );
}
