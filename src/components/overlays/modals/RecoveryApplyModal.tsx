'use client';

// PRD Ref: M19; Design Ref: §13, §14.2
// Material recovery confirmation modal showing Before/After comparison, document
// impacts (KEEP/REVIEW/REPLACE), cross-unit reroute disclosure, and mandatory consent checkbox.

import * as React from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { isApiError } from '@/lib/api';
import { formatWibInterval } from '@/lib/ui/date-time';
import { AlertBanner, Button, Checkbox, ToneBadge } from '@/components/ui';
import type { DocumentImpactKind } from '@/types/domain';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  RecoveryApplyModalProps,
} from '../registry';

function impactBadge(impact: DocumentImpactKind) {
  switch (impact) {
    case 'KEEP':
      return { tone: 'success' as const, label: 'Dipertahankan' };
    case 'REVIEW':
      return { tone: 'warning' as const, label: 'Perlu ditinjau' };
    case 'REPLACE':
      return { tone: 'revision' as const, label: 'Perlu diganti' };
  }
}

export function RecoveryApplyModal({
  reference,
  beforeSummary,
  afterSummary,
  documentImpacts,
  approvalImpactSummary,
  isCrossUnitReroute,
  onConfirmApply,
  onStaleConflict,
  onSlotConflict,
  close,
  replace,
  setPending,
  pending,
}: RecoveryApplyModalProps & OverlayInjectedProps) {
  const [understood, setUnderstood] = React.useState(false);
  const [checkError, setCheckError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;
    if (!understood) {
      setCheckError(
        'Centang kotak konfirmasi pemahaman dampak perubahan terlebih dahulu.',
      );
      return;
    }

    submittingRef.current = true;
    setCheckError(null);
    setSubmitError(null);
    setPending(true);

    try {
      await onConfirmApply();
      submittingRef.current = false;
      setPending(false);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409) {
        if (err.code === 'STALE_VERSION') {
          replace('stale-conflict', {
            title: 'Pengajuan telah berubah',
            message: err.message,
            onReload: async () => {
              await onStaleConflict?.();
            },
            onBack: close,
          });
          return;
        }
        if (err.code === 'TARGET_SLOT_UNAVAILABLE') {
          replace('conflict-warning', {
            variant: 'SLOT_UNAVAILABLE',
            roomName: afterSummary.roomName,
            buildingName: afterSummary.buildingName,
            startIso: afterSummary.startIso,
            endIso: afterSummary.endIso,
            explanation: err.message,
            onChooseOther: onSlotConflict,
          });
          return;
        }
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Perubahan pemulihan belum berhasil diterapkan. Data pengajuan lama tetap utuh.',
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
        title="Terapkan perubahan pemulihan"
        description={`Konfirmasikan pembaruan ruangan atau jadwal untuk pengajuan ${reference}.`}
        icon={<RefreshCw className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone={isCrossUnitReroute ? 'warning' : 'info'}
          title={
            isCrossUnitReroute
              ? 'Pengajuan akan dipindahkan ke unit pengelola lain'
              : 'Perubahan jadwal/ruangan memengaruhi tahap persetujuan'
          }
          description={approvalImpactSummary}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
            <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
              Sebelum
            </p>
            <p className="mt-1 text-[14px] font-semibold text-[var(--text-primary)]">
              {beforeSummary.roomName}
            </p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              {beforeSummary.buildingName} · {beforeSummary.ownerUnitName}
            </p>
            <p className="tabular mt-2 text-[13px] font-medium text-[var(--text-primary)]">
              {formatWibInterval(beforeSummary.startIso, beforeSummary.endIso)}
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--info-border)]/40 bg-[var(--info-bg)]/50 p-3.5">
            <p className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--info-fg)]">
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Usulan baru</span>
            </p>
            <p className="mt-1 text-[14px] font-semibold text-[var(--text-primary)]">
              {afterSummary.roomName}
            </p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              {afterSummary.buildingName} · {afterSummary.ownerUnitName}
            </p>
            <p className="tabular mt-2 text-[13px] font-semibold text-[var(--info-fg)]">
              {formatWibInterval(afterSummary.startIso, afterSummary.endIso)}
            </p>
          </div>
        </div>

        {documentImpacts.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Dampak pada dokumen
            </h3>
            <ul className="space-y-2">
              {documentImpacts.map((doc, idx) => {
                const badge = impactBadge(doc.impact);
                return (
                  <li
                    key={`${doc.label}-${idx}`}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {doc.label}
                      </p>
                      <ToneBadge
                        tone={badge.tone}
                        icon={doc.impact === 'KEEP' ? 'Check' : 'Info'}
                        label={badge.label}
                      />
                    </div>
                    <p className="mt-1 break-words text-[12px] text-[var(--text-secondary)]">
                      {doc.filename} — {doc.note}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <Checkbox
          label="Saya memahami perubahan ini dapat memerlukan persetujuan ulang."
          description="Menerapkan alternatif tidak langsung mengonfirmasi booking ruangan."
          checked={understood}
          onCheckedChange={(v) => {
            setUnderstood(v === true);
            if (checkError) setCheckError(null);
          }}
          disabled={pending}
          error={checkError ?? undefined}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Pemulihan belum berhasil diterapkan"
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
          pendingLabel="Menerapkan perubahan…"
        >
          Terapkan Perubahan
        </Button>
      </OverlayFooter>
    </form>
  );
}
