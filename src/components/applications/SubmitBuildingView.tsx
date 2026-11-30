'use client';

// PRD Ref: P11, M01, M02, M12, M20, B04; Design Ref: §9.1, §12.1
// Stage-2 submission to building manager (public facilities only):
// - Strictly guarded to facility_type === 'PUBLIC' && letter_status === 'APPROVED' && booking_status === 'NOT_SUBMITTED' && request_lifecycle === 'ACTIVE'
// - Redirects ineligible (faculty / non-ACC / already-submitted) applications back to P09 with toast
// - Blue info banner "Surat disetujui — peminjaman belum dikonfirmasi"
// - Reuses readonly data & active ACC proof, optional stage-2 docs upload, live slot check, submits via M12

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CalendarPlus,
  Eye,
  FileCheck,
  RefreshCw,
  Send,
} from 'lucide-react';
import {
  api,
  fetchAllPages,
  isApiError,
  type PublicAvailabilityEntry,
} from '@/lib/api';
import { generateId } from '@/lib/api/client';
import {
  extractWibDateAndTime,
  formatCapacity,
  formatWibInterval,
  intervalsOverlap,
  toWibIso,
} from '@/lib/ui/date-time';
import type { Application, RequiredDocumentSpec } from '@/types/domain';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Card,
  DocumentCard,
  FileUpload,
  FormErrorSummary,
  KeyValueList,
  SectionCard,
  StatusBadge,
  type UploadedFileItem,
} from '@/components/ui';

export interface SubmitBuildingViewProps {
  application: Application;
  onRefresh: () => Promise<void>;
}

interface ExtraBuildingUpload {
  localId: string;
  uploadId: string | null;
  kind: string;
  label: string;
  filename: string;
  mimeType?: string;
  sizeBytes: number;
  file: File;
  status: 'queued' | 'uploading' | 'success' | 'error';
  progress: number;
  errorMessage?: string;
}

export function SubmitBuildingView({
  application: app,
  onRefresh,
}: SubmitBuildingViewProps) {
  const router = useRouter();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const isEligible =
    app.facility_type === 'PUBLIC' &&
    app.letter_status === 'APPROVED' &&
    app.booking_status === 'NOT_SUBMITTED' &&
    app.request_lifecycle === 'ACTIVE';

  const redirectedRef = React.useRef(false);
  const idempotencyKeyRef = React.useRef(generateId('idem_submit_bld'));

  const [checkingSlot, setCheckingSlot] = React.useState(false);
  const [slotEntries, setSlotEntries] = React.useState<
    PublicAvailabilityEntry[]
  >([]);
  const [roomBufferMinutes, setRoomBufferMinutes] = React.useState(0);
  const [stage2Specs, setStage2Specs] = React.useState<RequiredDocumentSpec[]>(
    [],
  );
  const [stage2UploadsByKind, setStage2UploadsByKind] = React.useState<
    Record<string, ExtraBuildingUpload>
  >({});
  const [stage2Errors, setStage2Errors] = React.useState<
    Record<string, string>
  >({});
  const [slotError, setSlotError] = React.useState<string | null>(null);
  const [extraUploads, setExtraUploads] = React.useState<ExtraBuildingUpload[]>(
    [],
  );

  React.useEffect(() => {
    if (!isEligible && !redirectedRef.current) {
      redirectedRef.current = true;
      const reasonMessage =
        app.facility_type === 'FACULTY'
          ? 'Fasilitas fakultas menggunakan alur satu tahap dan tidak memerlukan pengajuan terpisah ke pengelola gedung.'
          : app.letter_status !== 'APPROVED'
            ? 'Pengajuan ke pengelola gedung hanya tersedia setelah surat disetujui oleh Ditmawa.'
            : 'Pengajuan ini sudah diteruskan ke pengelola gedung atau tidak lagi aktif.';

      toast({
        tone: 'info',
        title: 'Tahap pengajuan ke gedung tidak tersedia',
        message: reasonMessage,
      });
      router.replace(`/pengajuan/${app.id}`);
    }
  }, [isEligible, app.id, app.facility_type, app.letter_status, router, toast]);

  const checkLiveSlot = React.useCallback(async () => {
    if (!isEligible) return;
    const parts = extractWibDateAndTime(app.start_iso);
    if (!parts) return;
    setCheckingSlot(true);
    setSlotError(null);
    try {
      const [res, allFacilities] = await Promise.all([
        api.public.getAvailability({
          room_id: app.room_id,
          date_from: toWibIso(parts.date, '00:00'),
          date_to: toWibIso(parts.date, '23:59'),
        }),
        fetchAllPages((page, page_size) =>
          api.public.listFacilities({ page, page_size }),
        ),
      ]);
      const matchedRoom = allFacilities.find((f) => f.id === app.room_id);
      setRoomBufferMinutes(matchedRoom?.policy.buffer_minutes ?? 0);
      setStage2Specs(
        matchedRoom?.policy.required_documents.filter(
          (d) => d.stage === 'BUILDING_SUBMIT',
        ) ?? [],
      );
      setSlotEntries(res.entries);
    } catch (err: unknown) {
      setSlotError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal memeriksa ketersediaan terbaru ruangan.',
      );
    } finally {
      setCheckingSlot(false);
    }
  }, [isEligible, app.room_id, app.start_iso]);

  React.useEffect(() => {
    void checkLiveSlot();
  }, [checkLiveSlot]);

  if (!isEligible) {
    return (
      <div className="mx-auto max-w-[640px] px-4 py-12 md:px-6">
        <Card padding="lg" className="space-y-4">
          <AlertBanner
            tone="info"
            title="Mengalihkan ke detail pengajuan"
            description={
              app.facility_type === 'FACULTY'
                ? 'Fasilitas fakultas diproses langsung melalui alur satu tahap tanpa pengajuan terpisah ke gedung.'
                : 'Tahap pengajuan ke pengelola gedung hanya tersedia saat surat fasilitas umum telah disetujui dan belum diajukan ke gedung.'
            }
          />
          <Link
            href={`/pengajuan/${app.id}`}
            className="btn btn-primary min-h-[44px]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Buka Detail Pengajuan</span>
          </Link>
        </Card>
      </div>
    );
  }

  const fixedConflict = slotEntries.find(
    (entry) =>
      (entry.state === 'CONFIRMED' || entry.state === 'BLOCKED') &&
      intervalsOverlap(
        app.start_iso,
        app.end_iso,
        entry.start_iso,
        entry.end_iso,
        roomBufferMinutes,
      ),
  );
  const isSlotUnavailable =
    app.conflict_state === 'SLOT_UNAVAILABLE' || Boolean(fixedConflict);

  let pendingCount = 0;
  for (const entry of slotEntries) {
    if (
      entry.state === 'PENDING' &&
      intervalsOverlap(
        app.start_iso,
        app.end_iso,
        entry.start_iso,
        entry.end_iso,
        roomBufferMinutes,
      )
    ) {
      pendingCount += entry.pending_count;
    }
  }
  // Subtract self from aggregate pending count
  const competingPendingCount = Math.max(0, pendingCount - 1);

  const activeDocs = (app.documents ?? []).filter((d) => d.is_active);
  const accDoc = activeDocs.find((d) => d.kind === 'bukti_acc_ditmawa');

  const handleUploadExtra = async (file: File) => {
    const localId = generateId('bld_doc');
    const entry: ExtraBuildingUpload = {
      localId,
      uploadId: null,
      kind: 'dokumen_gedung_tambahan',
      label: 'Lampiran Operasional Gedung',
      filename: file.name,
      sizeBytes: file.size,
      file,
      status: 'uploading',
      progress: 45,
    };
    setExtraUploads((prev) => [...prev, entry]);

    try {
      const uploaded = await api.public.uploadTemporaryFile(file, {
        kind: entry.kind,
        label: entry.label,
        filename: file.name,
        mime_type: file.type || 'application/pdf',
      });
      setExtraUploads((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                uploadId: uploaded.upload_id,
                status: 'success',
                progress: 100,
              }
            : item,
        ),
      );
    } catch (err: unknown) {
      setExtraUploads((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                status: 'error',
                progress: 0,
                errorMessage:
                  isApiError(err) || err instanceof Error
                    ? err.message
                    : 'Unggahan gagal.',
              }
            : item,
        ),
      );
    }
  };

  const readyStage2Uploads = Object.values(stage2UploadsByKind).filter(
    (u) => u.status === 'success' && u.uploadId,
  );
  const readyExtraUploads = extraUploads.filter(
    (u) => u.status === 'success' && u.uploadId,
  );
  const allExtraUploads = [...readyStage2Uploads, ...readyExtraUploads];
  const hasUploading =
    extraUploads.some((u) => u.status === 'uploading') ||
    Object.values(stage2UploadsByKind).some((u) => u.status === 'uploading');

  const handleUploadStage2Spec = async (
    spec: RequiredDocumentSpec,
    file: File,
  ) => {
    const localId = generateId('bld_spec_doc');
    setStage2Errors((prev) => {
      const next = { ...prev };
      delete next[spec.kind];
      return next;
    });

    const initial: ExtraBuildingUpload = {
      localId,
      uploadId: null,
      kind: spec.kind,
      label: spec.label,
      filename: file.name,
      mimeType: file.type || 'application/pdf',
      sizeBytes: file.size,
      file,
      status: 'uploading',
      progress: 45,
    };
    setStage2UploadsByKind((prev) => ({ ...prev, [spec.kind]: initial }));

    try {
      const uploaded = await api.public.uploadTemporaryFile(file, {
        kind: spec.kind,
        label: spec.label,
        filename: file.name,
        mime_type: file.type || 'application/pdf',
      });
      setStage2UploadsByKind((prev) => ({
        ...prev,
        [spec.kind]: {
          ...initial,
          uploadId: uploaded.upload_id,
          status: 'success',
          progress: 100,
        },
      }));
    } catch (err: unknown) {
      setStage2UploadsByKind((prev) => ({
        ...prev,
        [spec.kind]: {
          ...initial,
          status: 'error',
          progress: 0,
          errorMessage:
            isApiError(err) || err instanceof Error
              ? err.message
              : 'Unggahan gagal.',
        },
      }));
    }
  };

  const handleOpenBuildingSubmitModal = () => {
    const nextStage2Errors: Record<string, string> = {};
    for (const spec of stage2Specs) {
      const existingActive = activeDocs.some((d) => d.kind === spec.kind);
      const uploadedSlot = stage2UploadsByKind[spec.kind];
      if (
        spec.required &&
        !existingActive &&
        (!uploadedSlot || uploadedSlot.status !== 'success' || !uploadedSlot.uploadId)
      ) {
        nextStage2Errors[spec.kind] =
          `Dokumen wajib "${spec.label}" harus diunggah sebelum melanjutkan.`;
      }
    }
    if (Object.keys(nextStage2Errors).length > 0) {
      setStage2Errors(nextStage2Errors);
      return;
    }

    if (isSlotUnavailable) {
      openOverlay('conflict-warning', {
        variant: 'SLOT_UNAVAILABLE',
        roomName: app.room_name,
        buildingName: app.building_name,
        startIso: app.start_iso,
        endIso: app.end_iso,
        explanation:
          'Slot ruangan sudah terisi oleh jadwal tetap. Pilih alternatif ruangan atau waktu terlebih dahulu.',
        onViewAlternatives: () =>
          router.push(`/pengajuan/${app.id}/alternatif`),
        onChooseOther: () => router.push(`/pengajuan/${app.id}/pemulihan`),
      });
      return;
    }

    openOverlay('building-submit', {
      reference: app.reference,
      eventName: app.event_name,
      roomName: app.room_name,
      buildingName: app.building_name,
      startIso: app.start_iso,
      endIso: app.end_iso,
      accProofSummary: accDoc
        ? `Surat disetujui Ditmawa · Lampiran: ${accDoc.filename}`
        : `Surat disetujui Ditmawa (Revisi versi ${app.active_revision_number})`,
      forwardedDocs: activeDocs.map((d) => ({
        label: d.label,
        filename: d.filename,
      })),
      extraDocs: allExtraUploads.map((u) => ({
        label: u.label,
        filename: u.filename,
      })),
      onStaleConflict: onRefresh,
      onViewAlternatives: () => router.push(`/pengajuan/${app.id}/alternatif`),
      onSlotConflict: () => router.push(`/pengajuan/${app.id}/pemulihan`),
      onConfirmSubmit: async () => {
        await api.guest.submitToBuilding({
          expected_version: app.version,
          idempotency_key: idempotencyKeyRef.current,
          additional_upload_ids: allExtraUploads.map((u) => u.uploadId!),
        });
        await onRefresh();
        toast({
          tone: 'success',
          title: 'Diajukan ke pengelola gedung',
          message:
            'Pengajuan telah masuk antrean pengelola gedung untuk konfirmasi jadwal.',
        });
        router.push(`/pengajuan/${app.id}`);
      },
    });
  };

  const fileUploadItems: UploadedFileItem[] = extraUploads.map((u) => ({
    id: u.localId,
    filename: u.filename,
    sizeBytes: u.sizeBytes,
    status: u.status,
    progress: u.progress,
    errorMessage: u.errorMessage,
  }));

  return (
    <div className="mx-auto max-w-[880px] space-y-6 px-4 py-8 md:px-6 md:py-10">
      <Breadcrumb
        items={[
          { label: 'Beranda', href: '/' },
          { label: app.reference, href: `/pengajuan/${app.id}` },
          { label: 'Ajukan ke Pengelola Gedung' },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="letter" value={app.letter_status} prefixLabel="Surat" />
            <StatusBadge kind="booking" value={app.booking_status} prefixLabel="Booking" />
          </div>
          <h1 className="page-title text-[var(--text-primary)]">
            Ajukan ke Pengelola Gedung
          </h1>
          <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Teruskan data dan surat yang telah disetujui Ditmawa ke{' '}
            {app.owner_unit_name} tanpa perlu mengisi ulang formulir dari awal.
          </p>
        </div>

        <Link
          href={`/pengajuan/${app.id}`}
          className="btn btn-secondary min-h-[44px]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Detail</span>
        </Link>
      </div>

      {/* Explicit Blue Info Banner: ACC != Confirmed */}
      <AlertBanner
        tone="info"
        title="Surat disetujui — peminjaman belum dikonfirmasi"
        description="Persetujuan surat dari Ditmawa belum mengunci ruangan. Anda perlu mengirim tahap kedua ini agar pengelola gedung dapat meninjau ketersediaan dan mengonfirmasi booking."
      />

      {/* Live slot check feedback */}
      <div aria-live="polite">
        {checkingSlot ? (
          <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 text-[13px] text-[var(--text-secondary)]">
            <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Memeriksa ketersediaan jadwal terbaru…</span>
          </div>
        ) : slotError ? (
          <AlertBanner
            tone="danger"
            title="Status ketersediaan belum dapat diverifikasi"
            description={slotError}
            action={
              <Button variant="secondary" size="sm" onClick={checkLiveSlot}>
                Periksa Ulang
              </Button>
            }
          />
        ) : isSlotUnavailable ? (
          <AlertBanner
            tone="danger"
            title="Slot ruangan saat ini sudah tidak tersedia"
            description="Jadwal yang Anda ajukan telah terisi jadwal tetap sebelum diteruskan ke gedung. Pilih alternatif jadwal atau ruangan terlebih dahulu."
            action={
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/pengajuan/${app.id}/alternatif`}
                  className="btn btn-primary min-h-[44px] text-[13px]"
                >
                  <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Lihat Alternatif</span>
                </Link>
                <Link
                  href={`/pengajuan/${app.id}/pemulihan`}
                  className="btn btn-secondary min-h-[44px] text-[13px]"
                >
                  <span>Ubah Jadwal</span>
                </Link>
              </div>
            }
          />
        ) : competingPendingCount > 0 ? (
          <AlertBanner
            tone="warning"
            title={`Ada ${competingPendingCount} pengajuan lain pada jadwal yang sama`}
            description="Anda tetap dapat meneruskan pengajuan ke pengelola gedung. Pengelola akan memeriksa seluruh permintaan yang masuk."
          />
        ) : (
          <AlertBanner
            tone="success"
            title="Slot ruangan masih tersedia untuk diteruskan"
            description="Tidak ditemukan bentrok jadwal tetap saat pemeriksaan terakhir."
          />
        )}
      </div>

      {/* Reused Readonly Summary */}
      <SectionCard
        title="Ringkasan Data yang Diteruskan (Hanya Baca)"
        description="Seluruh data berikut berasal dari pengajuan versi aktif yang telah disetujui suratnya."
      >
        <KeyValueList
          columns={2}
          items={[
            { label: 'Nomor Referensi', value: app.reference, monospace: true },
            { label: 'Nama Kegiatan', value: app.event_name },
            {
              label: 'Gedung & Ruangan',
              value: `${app.room_name} · ${app.building_name}`,
            },
            {
              label: 'Jadwal (WIB)',
              value: formatWibInterval(app.start_iso, app.end_iso),
            },
            { label: 'Pemohon', value: app.applicant.full_name },
            {
              label: 'Jumlah Peserta',
              value: formatCapacity(app.participant_count),
            },
          ]}
        />
      </SectionCard>

      {/* Active ACC & Forwarded Docs */}
      <SectionCard
        title="Bukti Persetujuan Surat & Dokumen Terlampir"
        description="Dokumen berikut otomatis diteruskan ke pengelola gedung."
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--info-border)]/30 bg-[var(--info-bg)] p-3.5 text-[var(--info-fg)]">
            <div className="flex items-start gap-2.5">
              <FileCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold">
                  Persetujuan Surat Ditmawa Aktif
                </p>
                <p className="text-[13px]">
                  Berlaku untuk revisi versi {app.active_revision_number}.
                </p>
              </div>
            </div>
            {accDoc ? (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Eye className="h-4 w-4" />}
                onClick={() =>
                  openOverlay('document-viewer', {
                    mode: 'private-document',
                    documentId: accDoc.id,
                    title: accDoc.label,
                    version: accDoc.version,
                    filename: accDoc.filename,
                  })
                }
              >
                Pratinjau Bukti ACC
              </Button>
            ) : null}
          </div>

          {activeDocs.map((doc) => (
            <DocumentCard
              key={doc.id}
              document={doc}
              onPreview={(target) =>
                openOverlay('document-viewer', {
                  mode: 'private-document',
                  documentId: target.id,
                  title: target.label,
                  version: target.version,
                  filename: target.filename,
                })
              }
            />
          ))}
        </div>
      </SectionCard>

      {/* Required / Configured Stage-2 Building Documents */}
      {stage2Specs.length > 0 ? (
        <SectionCard
          title="Dokumen Persyaratan Pengelola Gedung"
          description="Dokumen khusus tahap kedua yang ditetapkan oleh kebijakan ruangan tujuan."
        >
          <div className="space-y-4">
            {Object.keys(stage2Errors).length > 0 ? (
              <FormErrorSummary
                errors={Object.entries(stage2Errors).map(([kind, message]) => ({
                  fieldId: `stage2-doc-${kind}`,
                  message,
                }))}
              />
            ) : null}

            {stage2Specs.map((spec) => {
              const slot = stage2UploadsByKind[spec.kind];
              const maxMb = Math.max(
                1,
                Math.round(spec.max_size_bytes / (1024 * 1024)),
              );
              const items: UploadedFileItem[] = slot
                ? [
                    {
                      id: slot.localId,
                      filename: slot.filename,
                      sizeBytes: slot.sizeBytes,
                      mimeType: slot.mimeType,
                      status: slot.status,
                      progress: slot.progress,
                      errorMessage: slot.errorMessage,
                    },
                  ]
                : [];
              return (
                <div
                  key={spec.kind}
                  id={`stage2-doc-${spec.kind}`}
                  className="space-y-2 border-t border-[var(--border-subtle)] pt-4 first:border-t-0 first:pt-0"
                >
                  <FileUpload
                    label={spec.label}
                    description={spec.description}
                    required={spec.required}
                    accept={spec.allowed_mime_types.join(',')}
                    maxSizeLabel={`Format PDF · Maks. ${maxMb} MB`}
                    files={items}
                    error={stage2Errors[spec.kind]}
                    onFilesSelected={(picked) => {
                      const file = picked[0];
                      if (file) void handleUploadStage2Spec(spec, file);
                    }}
                    onRetryFile={() => {
                      if (slot?.file) {
                        void handleUploadStage2Spec(spec, slot.file);
                      }
                    }}
                    onRemoveFile={() =>
                      setStage2UploadsByKind((prev) => {
                        const next = { ...prev };
                        delete next[spec.kind];
                        return next;
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        </SectionCard>
      ) : null}

      {/* Optional extra stage-2 building documents */}
      <SectionCard
        title="Lampiran Operasional Tambahan (Opsional)"
        description="Unggah denah tata letak kursi, rincian peralatan, atau berkas tambahan jika dibutuhkan oleh pengelola gedung."
      >
        <FileUpload
          label="Dokumen Tambahan untuk Pengelola Gedung"
          accept="application/pdf,.pdf"
          maxSizeLabel="Format PDF · Maks. 10 MB"
          multiple
          files={fileUploadItems}
          onFilesSelected={(picked) => {
            for (const f of picked) {
              void handleUploadExtra(f);
            }
          }}
          onRetryFile={(id) => {
            const target = extraUploads.find((u) => u.localId === id);
            if (target) {
              setExtraUploads((prev) => prev.filter((u) => u.localId !== id));
              void handleUploadExtra(target.file);
            }
          }}
          onRemoveFile={(id) =>
            setExtraUploads((prev) => prev.filter((u) => u.localId !== id))
          }
        />
      </SectionCard>

      {/* Footer Action Bar */}
      <Card padding="md" elevated>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href={`/pengajuan/${app.id}`}
            className="btn btn-secondary min-h-[44px]"
          >
            Kembali
          </Link>
          <Button
            variant="primary"
            disabled={checkingSlot || hasUploading || isSlotUnavailable}
            leadingIcon={<Send className="h-4 w-4" />}
            onClick={handleOpenBuildingSubmitModal}
          >
            Ajukan ke Pengelola Gedung
          </Button>
        </div>
      </Card>
    </div>
  );
}
