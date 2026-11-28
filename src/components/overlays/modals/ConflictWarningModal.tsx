'use client';

// PRD Ref: M02; Design Ref: §8.4, §9, §13
// Availability & conflict warning modal: amber for POTENTIAL (proceed allowed),
// red for SLOT_UNAVAILABLE / fixed occupancy (zero bypass CTA).

import * as React from 'react';
import { CalendarX2, Clock, TriangleAlert } from 'lucide-react';
import { formatWibInterval } from '@/lib/ui/date-time';
import { AlertBanner, Button, ConflictBadge } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  ConflictWarningModalProps,
  OverlayInjectedProps,
} from '../registry';

export function ConflictWarningModal({
  variant,
  roomName,
  buildingName,
  startIso,
  endIso,
  pendingCount,
  explanation,
  onProceed,
  onChooseOther,
  onViewAlternatives,
  close,
  pending,
}: ConflictWarningModalProps & OverlayInjectedProps) {
  const isFixedUnavailable = variant === 'SLOT_UNAVAILABLE';
  const intervalLabel = formatWibInterval(startIso, endIso);

  return (
    <>
      <OverlayHeader
        title={
          isFixedUnavailable
            ? 'Slot jadwal tidak tersedia'
            : 'Ada pengajuan lain pada jadwal ini'
        }
        description={
          isFixedUnavailable
            ? 'Waktu yang dipilih sudah terisi oleh jadwal tetap yang terkunci.'
            : 'Anda tetap dapat melanjutkan pengajuan, namun jadwal belum resmi terpesan sebelum dikonfirmasi.'
        }
        icon={
          isFixedUnavailable ? (
            <CalendarX2 className="h-6 w-6 text-[var(--danger-fg)]" />
          ) : (
            <TriangleAlert className="h-6 w-6 text-[var(--warning-fg)]" />
          )
        }
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              {roomName}
              {buildingName ? ` · ${buildingName}` : ''}
            </p>
            <ConflictBadge
              state={variant}
              pendingCount={variant === 'POTENTIAL' ? pendingCount : undefined}
            />
          </div>
          <p className="tabular mt-2 flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{intervalLabel}</span>
          </p>
        </div>

        <AlertBanner
          tone={isFixedUnavailable ? 'danger' : 'warning'}
          title={
            isFixedUnavailable
              ? 'Tidak dapat mengajukan pada slot terkunci'
              : typeof pendingCount === 'number' && pendingCount > 0
                ? `Terdapat ${pendingCount} permohonan lain yang bersaing`
                : 'Terdapat permohonan lain pada rentang waktu ini'
          }
          description={
            explanation ??
            (isFixedUnavailable
              ? 'Slot ini telah terpesan secara tetap atau diblokir operasional. Pilih jadwal atau ruangan lain untuk melanjutkan.'
              : 'Pengajuan yang masih menunggu pemeriksaan tidak mengunci ruangan. Pengelola fasilitas tetap akan meninjau ketersediaan dan dapat menawarkan alternatif apabila terjadi bentrok.')
          }
        />
      </OverlayBody>

      <OverlayFooter>
        {isFixedUnavailable ? (
          <>
            {onViewAlternatives ? (
              <Button
                variant="secondary"
                onClick={() => {
                  close();
                  onViewAlternatives();
                }}
              >
                Lihat Alternatif
              </Button>
            ) : null}
            <Button
              variant="primary"
              onClick={() => {
                close();
                onChooseOther?.();
              }}
            >
              Pilih Jadwal Lain
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              onClick={() => {
                close();
                onChooseOther?.();
              }}
            >
              Pilih Jadwal Lain
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                close();
                onProceed?.();
              }}
            >
              Tetap Ajukan
            </Button>
          </>
        )}
      </OverlayFooter>
    </>
  );
}
