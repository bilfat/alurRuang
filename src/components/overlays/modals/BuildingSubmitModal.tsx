'use client';

// PRD Ref: M12; Design Ref: §10, §13, §14
// Stage-2 submission to building manager confirmation modal (public facilities only).
// Explicitly states booking is not yet confirmed and handles 409 slot/stale conflicts.

import * as React from 'react';
import { Building2, CalendarClock, FileCheck, FileText, Send } from 'lucide-react';
import { isApiError } from '@/lib/api';
import { formatWibInterval } from '@/lib/ui/date-time';
import { AlertBanner, Button, KeyValueList } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  BuildingSubmitModalProps,
  OverlayInjectedProps,
} from '../registry';

export function BuildingSubmitModal({
  reference,
  eventName,
  roomName,
  buildingName,
  startIso,
  endIso,
  accProofSummary,
  forwardedDocs,
  extraDocs,
  onConfirmSubmit,
  onSlotConflict,
  onStaleConflict,
  onViewAlternatives,
  close,
  replace,
  setPending,
  pending,
}: BuildingSubmitModalProps & OverlayInjectedProps) {
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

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

      if (isApiError(err) && err.status === 409) {
        if (err.code === 'SLOT_CONFLICT') {
          replace('conflict-warning', {
            variant: 'SLOT_UNAVAILABLE',
            roomName,
            buildingName,
            startIso,
            endIso,
            explanation: err.message,
            onChooseOther: onSlotConflict,
            onViewAlternatives,
          });
          return;
        }
        if (err.code === 'STALE_VERSION') {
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
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Pengajuan ke pengelola gedung belum berhasil dikirim. Silakan coba lagi.',
      );
    }
  };

  return (
    <>
      <OverlayHeader
        title="Ajukan ke pengelola gedung"
        description={`Teruskan pengajuan ${reference} untuk pemeriksaan jadwal dan konfirmasi peminjaman ruangan.`}
        icon={<Building2 className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone="info"
          title="Belum menjadi booking resmi"
          description="Pengiriman ini meneruskan surat yang telah disetujui Ditmawa ke pengelola gedung. Ruangan baru resmi terpesan setelah pengelola gedung menerbitkan konfirmasi booking."
        />

        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4">
          <p className="mb-3 text-[15px] font-semibold text-[var(--text-primary)]">
            {eventName}
          </p>
          <KeyValueList
            columns={2}
            items={[
              {
                label: 'Gedung & Ruangan',
                value: `${roomName} · ${buildingName}`,
              },
              {
                label: 'Jadwal (WIB)',
                value: (
                  <span className="tabular inline-flex items-center gap-1.5">
                    <CalendarClock className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                    <span>{formatWibInterval(startIso, endIso)}</span>
                  </span>
                ),
              },
              {
                label: 'Status Persetujuan Surat',
                value: (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--info-fg)]">
                    <FileCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{accProofSummary}</span>
                  </span>
                ),
                fullWidth: true,
              },
            ]}
          />
        </div>

        <div className="space-y-2">
          <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Dokumen yang diteruskan ({forwardedDocs.length + extraDocs.length} berkas)
          </h3>
          <ul className="space-y-1.5">
            {forwardedDocs.map((doc, idx) => (
              <li
                key={`fwd-${idx}`}
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-[13px]"
              >
                <FileText
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <span className="font-medium text-[var(--text-primary)]">
                    {doc.label}
                  </span>
                  <span className="ml-1.5 break-words text-[var(--text-secondary)]">
                    — {doc.filename}
                  </span>
                </div>
              </li>
            ))}
            {extraDocs.map((doc, idx) => (
              <li
                key={`extra-${idx}`}
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--info-border)]/30 bg-[var(--info-bg)] px-3 py-2 text-[13px] text-[var(--info-fg)]"
              >
                <FileText
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">{doc.label} (Tambahan)</span>
                  <span className="ml-1.5 break-words">— {doc.filename}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Pengajuan ke gedung belum berhasil"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          variant="primary"
          pending={pending}
          pendingLabel="Mengirim ke pengelola gedung…"
          leadingIcon={<Send className="h-4 w-4" />}
          onClick={handleConfirm}
        >
          Ajukan ke Pengelola Gedung
        </Button>
      </OverlayFooter>
    </>
  );
}
