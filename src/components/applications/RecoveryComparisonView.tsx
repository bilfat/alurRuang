'use client';

// PRD Ref: P13, M19, M20, M23, M25, B08; Design Ref: §12.1, §14.2
// Application recovery & material change comparison view:
// - Side-by-side (desktop) / stacked (mobile) "Sebelum" vs "Usulan baru" cards with "Berubah" badges (never strikethrough alone)
// - Self-service candidate selector when entered without preselected offer
// - Authoritative api.guest.previewRecovery checklist: Dipertahankan, Perlu ditinjau, Perlu diganti (with M25 upload)
// - Explicit approval route & cross-unit reroute disclosure + mandatory checkbox -> M19

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  FileText,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import {
  api,
  fetchAllPages,
  isApiError,
  type PublicFacilityItem,
  type RecoveryPreviewResult,
} from '@/lib/api';
import {
  extractWibDateAndTime,
  formatCapacity,
  formatWibInterval,
  isPastEndTime,
  toWibIso,
} from '@/lib/ui/date-time';
import type { Application, DocumentImpactKind } from '@/types/domain';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  DateTimePicker,
  SectionCard,
  Select,
  Skeleton,
  Switch,
  Textarea,
  TextInput,
  ToneBadge,
} from '@/components/ui';
import { getFacilityTypeLabel } from './applicant-helpers';

export interface RecoveryComparisonViewProps {
  application: Application;
  onRefresh: () => Promise<void>;
}

function getImpactBadge(impact: DocumentImpactKind) {
  switch (impact) {
    case 'KEEP':
      return { tone: 'success' as const, icon: 'Check' as const, label: 'Dipertahankan' };
    case 'REVIEW':
      return {
        tone: 'warning' as const,
        icon: 'TriangleAlert' as const,
        label: 'Perlu peninjauan dokumen',
      };
    case 'REPLACE':
      return {
        tone: 'revision' as const,
        icon: 'FilePenLine' as const,
        label: 'Perlu peninjauan dokumen (unggah baru)',
      };
  }
}

export function RecoveryComparisonView({
  application: app,
  onRefresh,
}: RecoveryComparisonViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const offerIdParam = searchParams.get('offer') ?? undefined;
  const optionIdParam = searchParams.get('option') ?? undefined;
  const roomParam = searchParams.get('room') ?? undefined;
  const startParam = searchParams.get('start') ?? undefined;
  const endParam = searchParams.get('end') ?? undefined;

  const canRecover =
    app.request_lifecycle === 'ACTIVE' &&
    app.booking_status !== 'CONFIRMED' &&
    !isPastEndTime(app.end_iso);

  const origStart = extractWibDateAndTime(app.start_iso);
  const origEnd = extractWibDateAndTime(app.end_iso);

  const [facilities, setFacilities] = React.useState<PublicFacilityItem[]>([]);
  const [targetRoomId, setTargetRoomId] = React.useState(roomParam ?? app.room_id);
  const [targetDate, setTargetDate] = React.useState(
    (startParam ? extractWibDateAndTime(startParam)?.date : null) ??
      origStart?.date ??
      '',
  );
  const [targetStartTime, setTargetStartTime] = React.useState(
    (startParam ? extractWibDateAndTime(startParam)?.time : null) ??
      origStart?.time ??
      '09:00',
  );
  const [targetEndTime, setTargetEndTime] = React.useState(
    (endParam ? extractWibDateAndTime(endParam)?.time : null) ??
      origEnd?.time ??
      '11:00',
  );
  const [activeOfferId, setActiveOfferId] = React.useState<string | undefined>(
    offerIdParam,
  );
  const [activeOptionId, setActiveOptionId] = React.useState<string | undefined>(
    optionIdParam,
  );

  const [preview, setPreview] = React.useState<RecoveryPreviewResult | null>(
    null,
  );
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  const [replacements, setReplacements] = React.useState<
    Record<string, { kind: string; label: string; uploadId: string; filename: string }>
  >({});
  const [recoveryReason, setRecoveryReason] = React.useState('');
  const [confirmedImpact, setConfirmedImpact] = React.useState(false);
  const [confirmError, setConfirmError] = React.useState<string | null>(null);
  const [docRequirementError, setDocRequirementError] = React.useState<
    string | null
  >(null);

  // Flexibility preference editor state (P12 -> P13)
  const [flexTime, setFlexTime] = React.useState(app.flexibility.time_flexible);
  const [flexEarliest, setFlexEarliest] = React.useState(
    (app.flexibility.earliest_start_iso
      ? extractWibDateAndTime(app.flexibility.earliest_start_iso)?.time
      : null) ?? '08:00',
  );
  const [flexLatest, setFlexLatest] = React.useState(
    (app.flexibility.latest_end_iso
      ? extractWibDateAndTime(app.flexibility.latest_end_iso)?.time
      : null) ?? '17:00',
  );
  const [flexRoom, setFlexRoom] = React.useState(app.flexibility.room_flexible);
  const [flexCandidateIds, setFlexCandidateIds] = React.useState<string[]>(
    app.flexibility.candidate_room_ids,
  );
  const [savingFlex, setSavingFlex] = React.useState(false);
  const [flexError, setFlexError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setFlexTime(app.flexibility.time_flexible);
    setFlexEarliest(
      (app.flexibility.earliest_start_iso
        ? extractWibDateAndTime(app.flexibility.earliest_start_iso)?.time
        : null) ?? '08:00',
    );
    setFlexLatest(
      (app.flexibility.latest_end_iso
        ? extractWibDateAndTime(app.flexibility.latest_end_iso)?.time
        : null) ?? '17:00',
    );
    setFlexRoom(app.flexibility.room_flexible);
    setFlexCandidateIds(app.flexibility.candidate_room_ids);
  }, [app.version, app.flexibility]);

  // Load bookable rooms + hydrate from offer/option params if present
  React.useEffect(() => {
    if (!canRecover) return;
    let cancelled = false;

    const init = async () => {
      try {
        const allFacilities = await fetchAllPages((page, page_size) =>
          api.public.listFacilities({ page, page_size }),
        );
        if (!cancelled) setFacilities(allFacilities);

        if (offerIdParam) {
          const offers = await api.guest.listOffers();
          const matchedOffer = offers.find((o) => o.id === offerIdParam);
          const matchedOption =
            matchedOffer?.options.find((opt) => opt.id === optionIdParam) ??
            matchedOffer?.options[0];

          if (matchedOffer && matchedOption && !cancelled) {
            setActiveOfferId(matchedOffer.id);
            setActiveOptionId(matchedOption.id);
            setTargetRoomId(matchedOption.room_id);
            const s = extractWibDateAndTime(matchedOption.start_iso);
            const e = extractWibDateAndTime(matchedOption.end_iso);
            if (s) {
              setTargetDate(s.date);
              setTargetStartTime(s.time);
            }
            if (e) setTargetEndTime(e.time);
          }
        }
      } catch {
        // Non-fatal; preview will report specific error if needed
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [canRecover, offerIdParam, optionIdParam]);

  const targetStartIso =
    targetDate && targetStartTime ? toWibIso(targetDate, targetStartTime) : '';
  const targetEndIso =
    targetDate && targetEndTime ? toWibIso(targetDate, targetEndTime) : '';

  const runPreview = React.useCallback(async () => {
    if (!canRecover || !targetRoomId || !targetStartIso || !targetEndIso) return;
    if (targetStartTime >= targetEndTime) {
      setPreviewError('Jam selesai harus lebih akhir daripada jam mulai.');
      return;
    }

    setLoadingPreview(true);
    setPreviewError(null);
    setDocRequirementError(null);
    try {
      const res = await api.guest.previewRecovery({
        target_room_id: targetRoomId,
        target_start_iso: targetStartIso,
        target_end_iso: targetEndIso,
        offer_id: activeOfferId,
        option_id: activeOptionId,
      });
      setPreview(res);
    } catch (err: unknown) {
      setPreview(null);
      setPreviewError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal menghitung dampak perubahan pemulihan.',
      );
    } finally {
      setLoadingPreview(false);
    }
  }, [
    canRecover,
    targetRoomId,
    targetStartIso,
    targetEndIso,
    targetStartTime,
    targetEndTime,
    activeOfferId,
    activeOptionId,
  ]);

  React.useEffect(() => {
    if (targetRoomId && targetStartIso && targetEndIso && targetStartTime < targetEndTime) {
      void runPreview();
    }
  }, [runPreview, targetRoomId, targetStartIso, targetEndIso, targetStartTime, targetEndTime]);

  const isDirty =
    Object.keys(replacements).length > 0 ||
    recoveryReason.trim().length > 0 ||
    confirmedImpact;

  React.useEffect(() => {
    if (!isDirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const missingRequiredReplacements = React.useMemo(() => {
    if (!preview) return [];
    const required: Array<{ kind: string; label: string }> = [];
    const seen = new Set<string>();

    for (const doc of preview.document_impacts) {
      if (doc.impact === 'REPLACE' && doc.kind !== 'bukti_acc_ditmawa') {
        if (!replacements[doc.kind] && !seen.has(doc.kind)) {
          seen.add(doc.kind);
          required.push({ kind: doc.kind, label: doc.label });
        }
      }
    }

    for (const missing of preview.missing_required_documents) {
      if (!replacements[missing.kind] && !seen.has(missing.kind)) {
        seen.add(missing.kind);
        required.push({ kind: missing.kind, label: missing.label });
      }
    }

    return required;
  }, [preview, replacements]);

  if (!canRecover) {
    return (
      <div className="mx-auto max-w-[680px] space-y-6 px-4 py-10 md:px-6">
        <Card padding="lg" className="space-y-4">
          <AlertBanner
            tone="info"
            title="Pemulihan pengajuan tidak tersedia"
            description={
              app.booking_status === 'CONFIRMED'
                ? 'Booking yang sudah terkonfirmasi tidak dapat dipulihkan langsung. Ajukan pembatalan terlebih dahulu bila jadwal batal.'
                : 'Pengajuan yang sudah ditutup tidak dapat dipulihkan.'
            }
          />
          <Link
            href={`/pengajuan/${app.id}`}
            className="btn btn-primary min-h-[44px]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Detail Pengajuan</span>
          </Link>
        </Card>
      </div>
    );
  }

  const handleBackGuard = (href: string) => {
    if (!isDirty) {
      router.push(href);
      return;
    }
    openOverlay('dirty-guard', {
      title: 'Batalkan tinjauan pemulihan?',
      message:
        'Pilihan dan berkas pengganti yang belum diterapkan tidak akan disimpan. Pengajuan lama Anda tetap utuh.',
      onConfirmLeave: () => router.push(href),
    });
  };

  const handleUploadReplacement = (kind: string, label: string, currentFilename: string) => {
    openOverlay('file-replace', {
      fileLabel: label,
      currentFilename: replacements[kind]?.filename ?? currentFilename,
      allowedMimeTypes: ['application/pdf'],
      maxSizeMb: 10,
      allowRemove: Boolean(replacements[kind]),
      onReplace: async (file) => {
        const uploaded = await api.public.uploadTemporaryFile(file, {
          kind,
          label,
          filename: file.name,
          mime_type: file.type || 'application/pdf',
        });
        setReplacements((prev) => ({
          ...prev,
          [kind]: {
            kind,
            label,
            uploadId: uploaded.upload_id,
            filename: uploaded.filename,
          },
        }));
        setDocRequirementError(null);
        toast({
          tone: 'info',
          title: 'Berkas pengganti siap diterapkan',
          message: `${label} akan diperbarui saat pemulihan dikonfirmasi.`,
        });
      },
      onRemove: () => {
        setReplacements((prev) => {
          const next = { ...prev };
          delete next[kind];
          return next;
        });
      },
    });
  };

  const handleOpenApplyModal = () => {
    if (!preview || !preview.feasible) return;

    if (missingRequiredReplacements.length > 0) {
      const names = missingRequiredReplacements.map((r) => r.label).join(', ');
      setDocRequirementError(
        `Unggah dokumen pengganti wajib terlebih dahulu sebelum menerapkan perubahan: ${names}.`,
      );
      return;
    }
    setDocRequirementError(null);

    if (!confirmedImpact) {
      setConfirmError(
        'Centang pernyataan pemahaman dampak perubahan terlebih dahulu.',
      );
      return;
    }
    setConfirmError(null);

    openOverlay('recovery-apply', {
      reference: app.reference,
      beforeSummary: {
        roomName: preview.before.room_name,
        buildingName: preview.before.building_name,
        ownerUnitName: preview.before.owner_unit_name,
        startIso: preview.before.start_iso,
        endIso: preview.before.end_iso,
      },
      afterSummary: {
        roomName: preview.after.room_name,
        buildingName: preview.after.building_name,
        ownerUnitName: preview.after.owner_unit_name,
        startIso: preview.after.start_iso,
        endIso: preview.after.end_iso,
      },
      documentImpacts: preview.document_impacts.map((d) => ({
        label: d.label,
        filename: replacements[d.kind]?.filename ?? d.filename,
        impact: d.impact,
        note: d.note,
      })),
      approvalImpactSummary: preview.approval_impact_summary,
      isCrossUnitReroute: preview.approval_impact === 'REROUTE_OWNER',
      onStaleConflict: onRefresh,
      onSlotConflict: () => router.push(`/pengajuan/${app.id}/alternatif`),
      onConfirmApply: async () => {
        await api.guest.applyRecovery({
          target_room_id: preview.after.room_id,
          target_start_iso: preview.after.start_iso,
          target_end_iso: preview.after.end_iso,
          offer_id: activeOfferId,
          option_id: activeOptionId,
          replacement_upload_ids: Object.values(replacements).map((r) => ({
            kind: r.kind,
            upload_id: r.uploadId,
          })),
          recovery_reason: recoveryReason.trim() || undefined,
          expected_version: app.version,
          confirmed_impact: true,
        });
        await onRefresh();
        toast({
          tone: 'success',
          title: 'Perubahan pemulihan diterapkan',
          message:
            'Versi pengajuan diperbarui. Pantau tahap persetujuan terbaru pada halaman detail.',
        });
        router.push(`/pengajuan/${app.id}`);
      },
    });
  };

  const roomChanged = Boolean(
    preview && preview.before.room_id !== preview.after.room_id,
  );
  const buildingChanged = Boolean(
    preview && preview.before.building_id !== preview.after.building_id,
  );
  const ownerChanged = Boolean(
    preview &&
      (preview.before.owner_unit_id !== preview.after.owner_unit_id ||
        preview.before.facility_type !== preview.after.facility_type),
  );
  const timeChanged = Boolean(
    preview &&
      (preview.before.start_iso !== preview.after.start_iso ||
        preview.before.end_iso !== preview.after.end_iso),
  );
  const hasAnyChange = roomChanged || timeChanged;

  if (!canRecover) {
    return (
      <div className="mx-auto max-w-[680px] space-y-6 px-4 py-10 md:px-6">
        <Card padding="lg" className="space-y-4">
          <AlertBanner
            tone="info"
            title="Pemulihan pengajuan tidak tersedia"
            description="Perubahan jadwal atau ruangan hanya tersedia untuk pengajuan aktif yang belum terkonfirmasi dan waktu kegiatannya belum berlalu."
          />
          <Link
            href={`/pengajuan/${app.id}`}
            className="btn btn-primary min-h-[44px]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Detail Pengajuan</span>
          </Link>
        </Card>
      </div>
    );
  }

  const handleSaveFlexibility = async () => {
    if (flexTime && (!flexEarliest || !flexLatest || flexEarliest >= flexLatest)) {
      setFlexError(
        'Jam paling akhir harus lebih akhir daripada jam paling awal (WIB).',
      );
      return;
    }

    const baseDate = origStart?.date || targetDate;
    if (flexTime && !baseDate) {
      setFlexError('Tanggal asal tidak valid untuk menghitung rentang waktu.');
      return;
    }

    setFlexError(null);
    setSavingFlex(true);
    try {
      await api.guest.updateFlexibility({
        expected_version: app.version,
        flexibility: {
          time_flexible: flexTime,
          earliest_start_iso: flexTime ? toWibIso(baseDate, flexEarliest) : null,
          latest_end_iso: flexTime ? toWibIso(baseDate, flexLatest) : null,
          room_flexible: flexRoom,
          candidate_room_ids: flexRoom ? flexCandidateIds : [],
        },
      });
      await onRefresh();
      toast({
        tone: 'success',
        title: 'Preferensi fleksibilitas disimpan',
        message:
          'Pengelola kini dapat mempertimbangkan rentang waktu dan ruangan kandidat terbaru saat optimasi.',
      });
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        openOverlay('stale-conflict', {
          title: 'Data pengajuan telah berubah',
          message: err.message,
          onReload: onRefresh,
        });
      } else {
        setFlexError(
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Gagal menyimpan preferensi fleksibilitas.',
        );
      }
    } finally {
      setSavingFlex(false);
    }
  };

  return (
    <div className="mx-auto max-w-[var(--public-max)] space-y-6 px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
      <Breadcrumb
        items={[
          { label: 'Beranda', href: '/' },
          { label: app.reference, href: `/pengajuan/${app.id}` },
          { label: 'Alternatif', href: `/pengajuan/${app.id}/alternatif` },
          { label: 'Pemulihan Pengajuan' },
        ]}
        onNavigate={handleBackGuard}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="page-title text-[var(--text-primary)]">
            Pemulihan Pengajuan {app.reference}
          </h1>
          <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Bandingkan ruangan dan jadwal baru terhadap pengajuan semula, serta tinjau dampaknya pada dokumen dan alur persetujuan sebelum menerapkan perubahan.
          </p>
        </div>

        <Button
          variant="secondary"
          leadingIcon={<ArrowLeft className="h-4 w-4" />}
          onClick={() => handleBackGuard(`/pengajuan/${app.id}/alternatif`)}
        >
          Kembali ke Alternatif
        </Button>
      </div>

      {/* Candidate Selector (allows self-service or adjusting target) */}
      <SectionCard
        title="Target Ruangan & Jadwal Usulan"
        description={
          activeOfferId
            ? 'Usulan diisi dari penawaran alternatif pengelola. Anda juga dapat memilih ruangan atau waktu lain secara mandiri.'
            : 'Pilih ruangan dan jadwal WIB pengganti untuk memeriksa ketersediaan serta dampaknya.'
        }
      >
        <div className="space-y-4">
          <Select
            label="Ruangan Usulan"
            value={targetRoomId}
            onChange={(e) => {
              setTargetRoomId(e.target.value);
              setActiveOfferId(undefined);
              setActiveOptionId(undefined);
            }}
            options={facilities.map((f) => ({
              value: f.id,
              label: `${f.name} — ${f.building.name} (${formatCapacity(f.capacity)}, ${getFacilityTypeLabel(f.facility_type)})`,
            }))}
          />

          <DateTimePicker
            label="Jadwal Usulan (WIB)"
            dateValue={targetDate}
            startTimeValue={targetStartTime}
            endTimeValue={targetEndTime}
            onDateChange={(d) => {
              setTargetDate(d);
              setActiveOfferId(undefined);
              setActiveOptionId(undefined);
            }}
            onStartTimeChange={(t) => {
              setTargetStartTime(t);
              setActiveOfferId(undefined);
              setActiveOptionId(undefined);
            }}
            onEndTimeChange={(t) => {
              setTargetEndTime(t);
              setActiveOfferId(undefined);
              setActiveOptionId(undefined);
            }}
          />

          <div>
            <Button
              variant="secondary"
              size="sm"
              pending={loadingPreview}
              pendingLabel="Memeriksa dampak…"
              leadingIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void runPreview()}
            >
              Periksa Ulang Dampak Perubahan
            </Button>
          </div>
        </div>
      </SectionCard>

      {loadingPreview ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-busy="true">
          <Skeleton className="h-56 w-full rounded-[var(--radius-lg)]" />
          <Skeleton className="h-56 w-full rounded-[var(--radius-lg)]" />
        </div>
      ) : previewError ? (
        <AlertBanner
          tone="danger"
          title="Dampak pemulihan belum dapat diperiksa"
          description={previewError}
        />
      ) : preview ? (
        <div className="space-y-6">
          {!preview.feasible ? (
            <AlertBanner
              tone="danger"
              title="Target ruangan atau jadwal tidak memenuhi syarat"
              description={
                <ul className="list-disc pl-5">
                  {preview.validation_errors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              }
            />
          ) : null}

          {/* Side-by-side Before / After Cards (Design Ref: §14.2) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card padding="lg" className="space-y-4">
              <div className="border-b border-[var(--border-subtle)] pb-3">
                <h2 className="heading-4 text-[var(--text-primary)]">
                  Sebelum
                </h2>
              </div>
              <dl className="space-y-3 text-[14px]">
                <div>
                  <dt className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Ruangan
                  </dt>
                  <dd className="m-0 mt-0.5 font-semibold text-[var(--text-primary)]">
                    {preview.before.room_name}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Gedung
                  </dt>
                  <dd className="m-0 mt-0.5 text-[var(--text-primary)]">
                    {preview.before.building_name}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Unit Pengelola & Jalur
                  </dt>
                  <dd className="m-0 mt-0.5 text-[var(--text-primary)]">
                    {preview.before.owner_unit_name} (
                    {getFacilityTypeLabel(preview.before.facility_type)})
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Jadwal (WIB)
                  </dt>
                  <dd className="tabular m-0 mt-0.5 font-medium text-[var(--text-primary)]">
                    {formatWibInterval(
                      preview.before.start_iso,
                      preview.before.end_iso,
                    )}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card
              padding="lg"
              className="space-y-4 border-[var(--info-border)]/45 bg-[var(--info-bg)]/25"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <h2 className="heading-4 text-[var(--text-primary)]">
                  Usulan baru
                </h2>
                {hasAnyChange ? (
                  <ToneBadge tone="info" icon="Info" label="Ada perubahan" />
                ) : (
                  <ToneBadge tone="neutral" icon="Check" label="Tidak berubah" />
                )}
              </div>
              <dl className="space-y-3 text-[14px]">
                <div>
                  <dt className="flex items-center justify-between gap-2 text-[12px] font-medium text-[var(--text-secondary)]">
                    <span>Ruangan</span>
                    {roomChanged ? (
                      <ToneBadge tone="info" icon="Info" label="Berubah" />
                    ) : null}
                  </dt>
                  <dd className="m-0 mt-0.5 font-semibold text-[var(--text-primary)]">
                    {preview.after.room_name}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center justify-between gap-2 text-[12px] font-medium text-[var(--text-secondary)]">
                    <span>Gedung</span>
                    {buildingChanged ? (
                      <ToneBadge tone="info" icon="Info" label="Berubah" />
                    ) : null}
                  </dt>
                  <dd className="m-0 mt-0.5 text-[var(--text-primary)]">
                    {preview.after.building_name}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center justify-between gap-2 text-[12px] font-medium text-[var(--text-secondary)]">
                    <span>Unit Pengelola & Jalur</span>
                    {ownerChanged ? (
                      <ToneBadge tone="info" icon="Info" label="Berubah" />
                    ) : null}
                  </dt>
                  <dd className="m-0 mt-0.5 text-[var(--text-primary)]">
                    {preview.after.owner_unit_name} (
                    {getFacilityTypeLabel(preview.after.facility_type)})
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center justify-between gap-2 text-[12px] font-medium text-[var(--text-secondary)]">
                    <span>Jadwal (WIB)</span>
                    {timeChanged ? (
                      <ToneBadge tone="info" icon="Info" label="Berubah" />
                    ) : null}
                  </dt>
                  <dd className="tabular m-0 mt-0.5 font-semibold text-[var(--info-fg)]">
                    {formatWibInterval(
                      preview.after.start_iso,
                      preview.after.end_iso,
                    )}
                  </dd>
                </div>
              </dl>
            </Card>
          </div>

          {/* Approval route & cross-unit reroute disclosure */}
          <AlertBanner
            tone={preview.approval_impact === 'REROUTE_OWNER' ? 'warning' : 'info'}
            title="Jalur persetujuan berikutnya"
            description={preview.approval_impact_summary}
          />

          {/* Document Impact Checklist */}
          <SectionCard
            title="Dampak pada Dokumen Pengajuan"
            description="Persetujuan versi lama tidak dialihkan otomatis. Ketentuan koreksi/paraf ulang atau surat baru menunggu peninjauan petugas DKKA/ASUS."
          >
            <AlertBanner
              tone="info"
              title="Status dokumen: perlu peninjauan dokumen"
              description={preview.neutral_document_notice}
              className="mb-4"
            />
            <div className="space-y-3">
              {preview.document_impacts.map((doc) => {
                const badge = getImpactBadge(doc.impact);
                const repl = replacements[doc.kind];
                const canUploadReplacement = doc.kind !== 'bukti_acc_ditmawa';

                return (
                  <div
                    key={doc.document_id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileText
                          className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                          aria-hidden="true"
                        />
                        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {doc.label}
                        </p>
                        <ToneBadge
                          tone={badge.tone}
                          icon={badge.icon}
                          label={badge.label}
                        />
                      </div>
                      <p className="break-words text-[13px] text-[var(--text-secondary)]">
                        {doc.filename} — {doc.note}
                      </p>
                      {repl ? (
                        <p className="break-words text-[13px] font-medium text-[var(--info-fg)]">
                          Berkas pengganti siap: {repl.filename}
                        </p>
                      ) : null}
                    </div>

                    {canUploadReplacement &&
                    (doc.impact === 'REPLACE' || doc.impact === 'REVIEW') ? (
                      <Button
                        variant={doc.impact === 'REPLACE' ? 'primary' : 'secondary'}
                        size="sm"
                        leadingIcon={<UploadCloud className="h-4 w-4" />}
                        onClick={() =>
                          handleUploadReplacement(
                            doc.kind,
                            doc.label,
                            doc.filename,
                          )
                        }
                      >
                        {repl ? 'Ubah Berkas Pengganti' : 'Unggah Pengganti'}
                      </Button>
                    ) : null}
                  </div>
                );
              })}

              {preview.missing_required_documents.map((missing) => {
                const repl = replacements[missing.kind];
                return (
                  <div
                    key={missing.kind}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--revision-border)]/35 bg-[var(--revision-bg)]/40 p-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {missing.label}
                        </p>
                        <ToneBadge
                          tone="revision"
                          icon="FilePenLine"
                          label="Perlu diganti"
                        />
                      </div>
                      <p className="text-[13px] text-[var(--text-secondary)]">
                        Dokumen wajib baru pada ruangan tujuan.
                      </p>
                      {repl ? (
                        <p className="break-words text-[13px] font-medium text-[var(--info-fg)]">
                          Siap dilampirkan: {repl.filename}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      leadingIcon={<UploadCloud className="h-4 w-4" />}
                      onClick={() =>
                        handleUploadReplacement(
                          missing.kind,
                          missing.label,
                          'Belum ada berkas',
                        )
                      }
                    >
                      {repl ? 'Ganti Berkas' : 'Unggah Berkas'}
                    </Button>
                  </div>
                );
              })}
            </div>
          </SectionCard>

          {/* Confirmation & Apply Bar */}
          <Card padding="lg" elevated className="space-y-4">
            {docRequirementError ? (
              <AlertBanner
                tone="danger"
                title="Dokumen pengganti wajib belum lengkap"
                description={docRequirementError}
              />
            ) : missingRequiredReplacements.length > 0 ? (
              <AlertBanner
                tone="warning"
                title="Dokumen wajib perlu diunggah sebelum menerapkan perubahan"
                description={`Lengkapi unggahan pengganti untuk: ${missingRequiredReplacements.map((r) => r.label).join(', ')}.`}
              />
            ) : null}

            <Textarea
              label="Alasan perubahan jadwal atau ruangan (Opsional)"
              value={recoveryReason}
              onChange={(e) => setRecoveryReason(e.target.value)}
              placeholder="Contoh: Menyesuaikan jadwal setelah slot awal terisi kegiatan lain…"
              maxLength={400}
              showCount
            />

            <Checkbox
              label="Saya memahami perubahan ini dapat memerlukan persetujuan ulang."
              description="Penerapan pemulihan memperbarui versi pengajuan dan tidak secara otomatis mengonfirmasi booking ruangan."
              checked={confirmedImpact}
              onCheckedChange={(v) => {
                setConfirmedImpact(v === true);
                if (confirmError) setConfirmError(null);
              }}
              error={confirmError ?? undefined}
            />

            <div className="flex flex-col-reverse gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <Button
                variant="secondary"
                onClick={() => handleBackGuard(`/pengajuan/${app.id}`)}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                disabled={!preview.feasible || !hasAnyChange}
                onClick={handleOpenApplyModal}
              >
                Terapkan Perubahan
              </Button>
            </div>
          </Card>
        </div>
      ) : null}

      {/* Flexibility Preference Editor (P12 -> P13) */}
      <div id="fleksibilitas">
        <SectionCard
          title="Preferensi Fleksibilitas untuk Optimasi"
          description="Perbarui kelonggaran waktu atau ruangan kandidat tanpa mengubah pengajuan asal maupun mereset surat ACC."
        >
          <div className="space-y-4">
            {flexError ? (
              <AlertBanner
                tone="danger"
                title="Preferensi belum dapat disimpan"
                description={flexError}
              />
            ) : null}

            <Switch
              label="Bersedia menggeser waktu kegiatan pada hari yang sama"
              description="Memungkinkan pengelola menawarkan slot jam pengganti di ruangan yang memenuhi syarat."
              checked={flexTime}
              onCheckedChange={(checked) => {
                setFlexTime(checked);
                setFlexError(null);
              }}
              disabled={savingFlex}
            />

            {flexTime ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextInput
                  label="Jam Paling Awal (WIB)"
                  type="time"
                  value={flexEarliest}
                  onChange={(e) => {
                    setFlexEarliest(e.target.value);
                    setFlexError(null);
                  }}
                  disabled={savingFlex}
                />
                <TextInput
                  label="Jam Paling Akhir (WIB)"
                  type="time"
                  value={flexLatest}
                  onChange={(e) => {
                    setFlexLatest(e.target.value);
                    setFlexError(null);
                  }}
                  disabled={savingFlex}
                />
              </div>
            ) : null}

            <Switch
              label="Bersedia dipindahkan ke ruangan alternatif"
              description="Pilih ruangan lain dalam jenis fasilitas yang sama yang masih dapat dipertimbangkan."
              checked={flexRoom}
              onCheckedChange={(checked) => setFlexRoom(checked)}
              disabled={savingFlex}
            />

            {flexRoom ? (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {facilities
                  .filter(
                    (f) =>
                      f.id !== app.room_id &&
                      f.facility_type === app.facility_type,
                  )
                  .map((room) => {
                    const checked = flexCandidateIds.includes(room.id);
                    return (
                      <Checkbox
                        key={room.id}
                        label={`${room.name} (${formatCapacity(room.capacity)})`}
                        description={room.building.name}
                        checked={checked}
                        disabled={savingFlex}
                        onCheckedChange={(val) => {
                          setFlexCandidateIds((prev) =>
                            val === true
                              ? [...prev, room.id]
                              : prev.filter((id) => id !== room.id),
                          );
                        }}
                      />
                    );
                  })}
              </div>
            ) : null}

            <div className="flex justify-end border-t border-[var(--border-subtle)] pt-3">
              <Button
                variant="secondary"
                pending={savingFlex}
                pendingLabel="Menyimpan preferensi…"
                onClick={() => void handleSaveFlexibility()}
              >
                Simpan Preferensi Fleksibilitas
              </Button>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
