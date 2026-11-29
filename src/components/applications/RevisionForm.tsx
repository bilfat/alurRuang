'use client';

// PRD Ref: P10, M01, M11, M20, M23, M25, B07; Design Ref: §10, §12.1
// Applicant revision workflow: verifies REVISION_REQUIRED state, displays reviewer public
// instructions, locks non-requested fields read-only, tags each item, directs room/time
// changes to recovery, handles M01/M25 document replacements, and submits via M11.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CalendarClock,
  Eye,
  FilePenLine,
  FileText,
  Send,
} from 'lucide-react';
import { api, fetchAllPages, isApiError } from '@/lib/api';
import { formatCapacity, formatWibInterval } from '@/lib/ui/date-time';
import type {
  Application,
  ApplicationDocument,
  RequiredDocumentSpec,
} from '@/types/domain';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Card,
  FormErrorSummary,
  NumberInput,
  SectionCard,
  StatusBadge,
  Textarea,
  TextInput,
  ToneBadge,
} from '@/components/ui';
import { getRevisionFieldLabel } from './applicant-helpers';

export interface RevisionFormProps {
  application: Application;
  onRefresh: () => Promise<void>;
}

interface PendingDocReplacement {
  kind: string;
  label: string;
  uploadId: string;
  filename: string;
  sizeBytes: number;
  file: File;
}

interface RevisionDocumentSlot {
  kind: string;
  label: string;
  allowedMimeTypes: string[];
  maxSizeMb: number;
  existingDoc?: ApplicationDocument;
}

const SERVER_FIELD_TO_REVISION_KEY: Record<string, string> = {
  event_name: 'eventName',
  eventName: 'eventName',
  event_description: 'eventDescription',
  eventDescription: 'eventDescription',
  participant_count: 'participantCount',
  participantCount: 'participantCount',
  notes: 'notes',
  change_summary: 'changeSummary',
  changeSummary: 'changeSummary',
};

const KNOWN_REVISION_FIELD_IDS = new Set([
  'eventName',
  'eventDescription',
  'participantCount',
  'notes',
  'changeSummary',
]);

const NON_DOC_REVISION_FIELDS = new Set([
  'event_name',
  'event_description',
  'participant_count',
  'required_amenities',
  'notes',
  'schedule',
  'start_iso',
  'end_iso',
  'room_id',
]);

function mapRevisionServerFieldErrors(
  fieldErrors: Record<string, string>,
): Record<string, string> {
  const mapped: Record<string, string> = {};
  for (const [key, message] of Object.entries(fieldErrors)) {
    const normalizedKey = SERVER_FIELD_TO_REVISION_KEY[key] ?? key;
    if (!mapped[normalizedKey]) {
      mapped[normalizedKey] = message;
    }
  }
  return mapped;
}

export function RevisionForm({ application: app, onRefresh }: RevisionFormProps) {
  const router = useRouter();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const isRevisionState =
    app.request_lifecycle === 'ACTIVE' &&
    (app.letter_status === 'REVISION_REQUIRED' ||
      app.booking_status === 'REVISION_REQUIRED');

  const requestedFields = React.useMemo(
    () => new Set(app.requested_revision_fields ?? []),
    [app.requested_revision_fields],
  );
  const allowAllEditable = requestedFields.size === 0;

  const isFieldEditable = (key: string) =>
    allowAllEditable || requestedFields.has(key);

  const [eventName, setEventName] = React.useState(app.event_name);
  const [eventDescription, setEventDescription] = React.useState(
    app.event_description,
  );
  const [participantCount, setParticipantCount] = React.useState(
    String(app.participant_count),
  );
  const [notes, setNotes] = React.useState(app.notes ?? '');
  const [changeSummary, setChangeSummary] = React.useState('');
  const [replacements, setReplacements] = React.useState<
    Record<string, PendingDocReplacement>
  >({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  // Keep form synced when application version reloads after stale conflict
  React.useEffect(() => {
    setEventName(app.event_name);
    setEventDescription(app.event_description);
    setParticipantCount(String(app.participant_count));
    setNotes(app.notes ?? '');
  }, [app.version, app.event_name, app.event_description, app.participant_count, app.notes]);

  const activeDocs = React.useMemo(
    () => (app.documents ?? []).filter((d) => d.is_active),
    [app.documents],
  );
  const [policyDocs, setPolicyDocs] = React.useState<RequiredDocumentSpec[]>([]);

  React.useEffect(() => {
    let cancelled = false;
    fetchAllPages((page, page_size) =>
      api.public.listFacilities({
        building_id: app.building_id,
        page,
        page_size,
      }),
    )
      .then((items) => {
        if (cancelled) return;
        const matched = items.find((f) => f.id === app.room_id);
        setPolicyDocs(matched?.policy.required_documents ?? []);
      })
      .catch(() => {
        // Fallback to active documents and requested_revision_fields
      });
    return () => {
      cancelled = true;
    };
  }, [app.building_id, app.room_id]);

  const documentSlots = React.useMemo<RevisionDocumentSlot[]>(() => {
    const policyByKind = new Map(policyDocs.map((spec) => [spec.kind, spec]));
    const slots: RevisionDocumentSlot[] = [];
    const seenKinds = new Set<string>();

    for (const doc of activeDocs) {
      seenKinds.add(doc.kind);
      const spec = policyByKind.get(doc.kind);
      slots.push({
        kind: doc.kind,
        label: doc.label,
        allowedMimeTypes: spec?.allowed_mime_types ?? ['application/pdf'],
        maxSizeMb: spec
          ? Math.max(1, Math.round(spec.max_size_bytes / (1024 * 1024)))
          : 10,
        existingDoc: doc,
      });
    }

    for (const spec of policyDocs) {
      if (spec.stage === 'BUILDING_SUBMIT' && app.booking_status === 'NOT_SUBMITTED') {
        continue;
      }
      if (seenKinds.has(spec.kind)) continue;
      seenKinds.add(spec.kind);
      slots.push({
        kind: spec.kind,
        label: spec.label,
        allowedMimeTypes: spec.allowed_mime_types,
        maxSizeMb: Math.max(1, Math.round(spec.max_size_bytes / (1024 * 1024))),
      });
    }

    for (const field of app.requested_revision_fields ?? []) {
      if (NON_DOC_REVISION_FIELDS.has(field) || seenKinds.has(field)) continue;
      seenKinds.add(field);
      slots.push({
        kind: field,
        label: getRevisionFieldLabel(field),
        allowedMimeTypes: ['application/pdf'],
        maxSizeMb: 10,
      });
    }

    return slots;
  }, [activeDocs, policyDocs, app.requested_revision_fields, app.booking_status]);

  const fieldDiffs = React.useMemo(() => {
    const diffs: Array<{ label: string; before: string; after: string }> = [];
    if (eventName.trim() !== app.event_name) {
      diffs.push({
        label: 'Nama Kegiatan',
        before: app.event_name,
        after: eventName.trim(),
      });
    }
    if (eventDescription.trim() !== app.event_description) {
      diffs.push({
        label: 'Tujuan & Deskripsi',
        before: app.event_description,
        after: eventDescription.trim(),
      });
    }
    if (Number(participantCount) !== app.participant_count) {
      diffs.push({
        label: 'Jumlah Peserta',
        before: formatCapacity(app.participant_count),
        after: formatCapacity(Number(participantCount || 0)),
      });
    }
    if ((notes.trim() || '') !== (app.notes || '')) {
      diffs.push({
        label: 'Catatan Tambahan',
        before: app.notes || '—',
        after: notes.trim() || '—',
      });
    }
    return diffs;
  }, [app, eventName, eventDescription, participantCount, notes]);

  const replacedFilesList = React.useMemo(
    () =>
      Object.values(replacements).map((r) => ({
        label: r.label,
        filename: r.filename,
      })),
    [replacements],
  );

  const isDirty =
    fieldDiffs.length > 0 ||
    replacedFilesList.length > 0 ||
    changeSummary.trim().length > 0;

  React.useEffect(() => {
    if (!isDirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  if (!isRevisionState) {
    return (
      <div className="mx-auto max-w-[680px] space-y-6 px-4 py-10 md:px-6">
        <Card padding="lg" className="space-y-4">
          <AlertBanner
            tone="info"
            title="Pengajuan tidak sedang berada pada tahap revisi"
            description="Halaman revisi hanya aktif ketika petugas meminta perbaikan data atau dokumen pada pengajuan ini."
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

  const isLetterRevision = app.letter_status === 'REVISION_REQUIRED';
  const targetReviewerLabel = isLetterRevision
    ? app.approval_route === 'PUBLIC_TWO_STAGE'
      ? 'Admin Ditmawa'
      : app.owner_unit_name
    : app.owner_unit_name;

  const coreDocReplaced = Boolean(
    replacements.surat_permohonan || replacements.proposal,
  );
  const isMaterialChange =
    eventName.trim() !== app.event_name || coreDocReplaced;

  const approvalImpactNote = isLetterRevision
    ? `Pengajuan akan kembali diperiksa oleh ${targetReviewerLabel}. Versi revisi baru akan tercatat tanpa menghapus riwayat sebelumnya.`
    : isMaterialChange
      ? 'Karena Anda mengubah nama kegiatan atau dokumen surat/proposal utama, persetujuan surat aktif akan diperiksa ulang sesuai kebijakan.'
      : `Perbaikan operasional ini akan dikirim kembali ke ${targetReviewerLabel} sambil mempertahankan persetujuan surat aktif.`;

  const handleOpenReplaceDoc = (slot: RevisionDocumentSlot) => {
    const existing = slot.existingDoc;
    openOverlay('file-replace', {
      fileLabel: slot.label,
      currentFilename:
        replacements[slot.kind]?.filename ??
        existing?.filename ??
        'Belum ada berkas terunggah',
      currentVersion: existing?.version,
      currentSizeBytes:
        replacements[slot.kind]?.sizeBytes ?? existing?.size_bytes,
      allowedMimeTypes: slot.allowedMimeTypes,
      maxSizeMb: slot.maxSizeMb,
      allowRemove: Boolean(replacements[slot.kind]),
      onReplace: async (file) => {
        const uploaded = await api.public.uploadTemporaryFile(file, {
          kind: slot.kind,
          label: slot.label,
          filename: file.name,
          mime_type: file.type || 'application/pdf',
        });
        setReplacements((prev) => ({
          ...prev,
          [slot.kind]: {
            kind: slot.kind,
            label: slot.label,
            uploadId: uploaded.upload_id,
            filename: uploaded.filename,
            sizeBytes: uploaded.size_bytes,
            file,
          },
        }));
        toast({
          tone: 'info',
          title: 'Berkas pengganti siap dikirim',
          message: existing
            ? 'Berkas lama tetap aktif hingga Anda mengirim revisi.'
            : 'Berkas tambahan siap disertakan saat Anda mengirim revisi.',
        });
      },
      onRemove: () => {
        setReplacements((prev) => {
          const next = { ...prev };
          delete next[slot.kind];
          return next;
        });
      },
    });
  };

  const handleBackGuard = (targetHref: string) => {
    if (!isDirty) {
      router.push(targetHref);
      return;
    }
    openOverlay('dirty-guard', {
      title: 'Tinggalkan halaman revisi?',
      message:
        'Perubahan yang belum dikirim akan hilang, sementara data dan dokumen tersimpan sebelumnya tetap aman.',
      onConfirmLeave: () => router.push(targetHref),
    });
  };

  const handleOpenSubmitModal = () => {
    const nextErrors: Record<string, string> = {};
    if (eventName.trim().length < 3) {
      nextErrors.eventName = 'Nama kegiatan minimal 3 karakter.';
    }
    if (eventDescription.trim().length < 10) {
      nextErrors.eventDescription = 'Deskripsi kegiatan minimal 10 karakter.';
    }
    const pCount = Number(participantCount);
    if (!Number.isInteger(pCount) || pCount < 1) {
      nextErrors.participantCount = 'Jumlah peserta minimal 1 orang.';
    }
    if (fieldDiffs.length === 0 && replacedFilesList.length === 0) {
      nextErrors.general =
        'Lakukan minimal satu perbaikan data atau unggah dokumen pengganti sebelum mengirim revisi.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    openOverlay('revision-submit', {
      reference: app.reference,
      targetReviewerLabel,
      approvalImpactNote,
      fieldDiffs,
      replacedFiles: replacedFilesList,
      onStaleConflict: onRefresh,
      onConfirmSubmit: async () => {
        try {
          await api.guest.reviseApplication({
            expected_version: app.version,
            event_name: eventName.trim(),
            event_description: eventDescription.trim(),
            participant_count: Number(participantCount),
            notes: notes.trim(),
            replacement_upload_ids: Object.values(replacements).map((r) => ({
              kind: r.kind,
              upload_id: r.uploadId,
            })),
            change_summary:
              changeSummary.trim() || 'Pengiriman ulang revisi pemohon.',
          });
          await onRefresh();
          toast({
            tone: 'success',
            title: 'Revisi berhasil dikirim',
            message: `Pengajuan ${app.reference} telah diteruskan kembali ke ${targetReviewerLabel}.`,
          });
          router.push(`/pengajuan/${app.id}`);
        } catch (err: unknown) {
          if (isApiError(err) && err.status === 422 && err.field_errors) {
            setErrors(mapRevisionServerFieldErrors(err.field_errors));
          }
          throw err;
        }
      },
    });
  };

  const errorList = Object.entries(errors).map(([key, message]) => ({
    fieldId: KNOWN_REVISION_FIELD_IDS.has(key) ? `rev-${key}` : undefined,
    message,
  }));

  return (
    <div className="mx-auto max-w-[var(--public-max)] space-y-6 px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
      <Breadcrumb
        items={[
          { label: 'Beranda', href: '/' },
          { label: app.reference, href: `/pengajuan/${app.id}` },
          { label: 'Revisi Pengajuan' },
        ]}
        onNavigate={handleBackGuard}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="letter" value={app.letter_status} prefixLabel="Surat" />
            <StatusBadge kind="booking" value={app.booking_status} prefixLabel="Booking" />
          </div>
          <h1 className="page-title text-[var(--text-primary)]">
            Revisi Pengajuan {app.reference}
          </h1>
          <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Perbaiki hanya bagian yang diminta pemeriksa. Kolom lain dikunci hanya baca agar konsistensi pengajuan tetap terjaga.
          </p>
        </div>

        <Button
          variant="secondary"
          leadingIcon={<ArrowLeft className="h-4 w-4" />}
          onClick={() => handleBackGuard(`/pengajuan/${app.id}`)}
        >
          Kembali ke Detail
        </Button>
      </div>

      {/* Reviewer instructions */}
      <AlertBanner
        tone="revision"
        title="Instruksi perbaikan dari pemeriksa"
        description={
          <div className="space-y-2">
            <p>
              {app.latest_public_reason ||
                'Mohon periksa kelengkapan data dan dokumen sesuai catatan pemeriksa.'}
            </p>
            {app.requested_revision_fields &&
            app.requested_revision_fields.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {app.requested_revision_fields.map((field) => (
                  <ToneBadge
                    key={field}
                    tone="revision"
                    icon="FilePenLine"
                    label={getRevisionFieldLabel(field)}
                  />
                ))}
              </div>
            ) : null}
          </div>
        }
      />

      {/* Room / schedule change redirect notice */}
      <AlertBanner
        tone="info"
        title="Perlu mengubah ruangan atau jadwal WIB?"
        description="Perubahan ruangan atau jam kegiatan bersifat material dan dapat memengaruhi alur persetujuan. Gunakan halaman Pemulihan Pengajuan untuk membandingkan dampak perubahan."
        action={
          <Link
            href={`/pengajuan/${app.id}/pemulihan`}
            className="btn btn-secondary min-h-[44px] text-[13px]"
          >
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
            <span>Buka Pemulihan</span>
          </Link>
        }
      />

      {errorList.length > 0 ? <FormErrorSummary errors={errorList} /> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <SectionCard
            title="Data Kegiatan"
            description="Bagian bertanda Hanya baca tidak diminta untuk diubah oleh pemeriksa."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3.5 py-2.5 text-[13px]">
                <span className="font-medium text-[var(--text-primary)]">
                  Ruangan & Jadwal: {app.room_name} ({formatWibInterval(app.start_iso, app.end_iso)})
                </span>
                <ToneBadge tone="neutral" icon="Check" label="Dipertahankan" />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-end">
                  <ToneBadge
                    tone={isFieldEditable('event_name') ? 'revision' : 'neutral'}
                    icon={isFieldEditable('event_name') ? 'FilePenLine' : 'Check'}
                    label={
                      isFieldEditable('event_name')
                        ? 'Perlu ditinjau'
                        : 'Dipertahankan'
                    }
                  />
                </div>
                <TextInput
                  id="rev-eventName"
                  label="Nama Kegiatan"
                  value={eventName}
                  readOnly={!isFieldEditable('event_name')}
                  disabled={!isFieldEditable('event_name')}
                  onChange={(e) => setEventName(e.target.value)}
                  error={errors.eventName}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-end">
                  <ToneBadge
                    tone={
                      isFieldEditable('participant_count')
                        ? 'revision'
                        : 'neutral'
                    }
                    icon={
                      isFieldEditable('participant_count')
                        ? 'FilePenLine'
                        : 'Check'
                    }
                    label={
                      isFieldEditable('participant_count')
                        ? 'Perlu ditinjau'
                        : 'Dipertahankan'
                    }
                  />
                </div>
                <NumberInput
                  id="rev-participantCount"
                  label="Perkiraan Jumlah Peserta"
                  unit="orang"
                  min={1}
                  value={participantCount}
                  readOnly={!isFieldEditable('participant_count')}
                  disabled={!isFieldEditable('participant_count')}
                  onChange={(e) => setParticipantCount(e.target.value)}
                  error={errors.participantCount}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-end">
                  <ToneBadge
                    tone={
                      isFieldEditable('event_description')
                        ? 'revision'
                        : 'neutral'
                    }
                    icon={
                      isFieldEditable('event_description')
                        ? 'FilePenLine'
                        : 'Check'
                    }
                    label={
                      isFieldEditable('event_description')
                        ? 'Perlu ditinjau'
                        : 'Dipertahankan'
                    }
                  />
                </div>
                <Textarea
                  id="rev-eventDescription"
                  label="Tujuan & Deskripsi Kegiatan"
                  value={eventDescription}
                  readOnly={!isFieldEditable('event_description')}
                  disabled={!isFieldEditable('event_description')}
                  onChange={(e) => setEventDescription(e.target.value)}
                  maxLength={2000}
                  showCount
                  error={errors.eventDescription}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-end">
                  <ToneBadge
                    tone={isFieldEditable('notes') ? 'revision' : 'neutral'}
                    icon={isFieldEditable('notes') ? 'FilePenLine' : 'Check'}
                    label={
                      isFieldEditable('notes')
                        ? 'Perlu ditinjau'
                        : 'Dipertahankan'
                    }
                  />
                </div>
                <Textarea
                  id="rev-notes"
                  label="Catatan Tambahan"
                  value={notes}
                  readOnly={!isFieldEditable('notes')}
                  disabled={!isFieldEditable('notes')}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={1000}
                  showCount
                  error={errors.notes}
                />
              </div>

              <Textarea
                id="rev-changeSummary"
                label="Ringkasan Perbaikan untuk Pemeriksa (Opsional)"
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="Jelaskan singkat poin yang telah diperbaiki…"
                maxLength={500}
                showCount
              />
            </div>
          </SectionCard>

          <SectionCard
            title="Dokumen Pengajuan"
            description="Dokumen lama tetap tersimpan sebagai riwayat; berkas pengganti akan tercatat sebagai versi baru."
          >
            <div className="space-y-3">
              {documentSlots.map((slot) => {
                const doc = slot.existingDoc;
                const needsReplace = requestedFields.has(slot.kind);
                const pendingRepl = replacements[slot.kind];
                return (
                  <div
                    key={doc?.id ?? `slot-${slot.kind}`}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {slot.label}
                        </p>
                        <ToneBadge
                          tone={
                            pendingRepl
                              ? 'info'
                              : needsReplace
                                ? 'revision'
                                : 'neutral'
                          }
                          icon={
                            pendingRepl
                              ? 'FilePenLine'
                              : needsReplace
                                ? 'FilePenLine'
                                : 'Check'
                          }
                          label={
                            pendingRepl
                              ? doc
                                ? 'Berkas pengganti siap'
                                : 'Berkas siap diunggah'
                              : needsReplace
                                ? doc
                                  ? 'Perlu diganti'
                                  : 'Perlu diunggah'
                                : doc
                                  ? 'Dipertahankan'
                                  : 'Opsional'
                          }
                        />
                      </div>
                      <p className="break-words text-[13px] text-[var(--text-secondary)]">
                        {doc
                          ? `Aktif saat ini: ${doc.filename} (v${doc.version})`
                          : 'Belum ada berkas terunggah pada pengajuan awal.'}
                      </p>
                      {pendingRepl ? (
                        <p className="break-words text-[13px] font-medium text-[var(--info-fg)]">
                          {doc ? 'Pengganti' : 'Siap diunggah'}: {pendingRepl.filename}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {doc ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          leadingIcon={<Eye className="h-4 w-4" />}
                          onClick={() =>
                            openOverlay('document-viewer', {
                              mode: 'private-document',
                              documentId: doc.id,
                              title: doc.label,
                              version: doc.version,
                              filename: doc.filename,
                            })
                          }
                        >
                          Pratinjau
                        </Button>
                      ) : null}
                      <Button
                        variant={needsReplace ? 'primary' : 'secondary'}
                        size="sm"
                        leadingIcon={<FileText className="h-4 w-4" />}
                        onClick={() => handleOpenReplaceDoc(slot)}
                      >
                        {pendingRepl
                          ? 'Ubah Pengganti'
                          : doc
                            ? 'Ganti Berkas'
                            : 'Unggah Berkas'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        </div>

        {/* Right sticky diff & submit card */}
        <aside className="min-w-0 lg:col-span-4">
          <div className="sticky top-[calc(var(--navbar-height)+24px)] space-y-4">
            <Card padding="lg" elevated className="space-y-4">
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
                <FilePenLine
                  className="h-5 w-5 text-[var(--revision-fg)]"
                  aria-hidden="true"
                />
                <h2 className="heading-4 text-[var(--text-primary)]">
                  Ringkasan Perubahan
                </h2>
              </div>

              {fieldDiffs.length === 0 && replacedFilesList.length === 0 ? (
                <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                  Belum ada perubahan data atau berkas yang disiapkan.
                </p>
              ) : (
                <ul className="space-y-2 text-[13px]">
                  {fieldDiffs.map((diff) => (
                    <li
                      key={diff.label}
                      className="rounded-[var(--radius-md)] bg-[var(--slate-50)] p-2.5"
                    >
                      <p className="font-semibold text-[var(--text-primary)]">
                        {diff.label}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                        Sebelum: {diff.before}
                      </p>
                      <p className="text-[12px] font-medium text-[var(--info-fg)]">
                        Sesudah: {diff.after}
                      </p>
                    </li>
                  ))}
                  {replacedFilesList.map((file) => (
                    <li
                      key={file.label}
                      className="rounded-[var(--radius-md)] bg-[var(--info-bg)]/60 p-2.5 text-[var(--info-fg)]"
                    >
                      <p className="font-semibold">{file.label}</p>
                      <p className="break-words text-[12px]">
                        Berkas baru: {file.filename}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                <Button
                  variant="primary"
                  fullWidth
                  leadingIcon={<Send className="h-4 w-4" />}
                  onClick={handleOpenSubmitModal}
                >
                  Kirim Revisi
                </Button>
                <Button
                  variant="secondary"
                  fullWidth
                  onClick={() => handleBackGuard(`/pengajuan/${app.id}`)}
                >
                  Batal
                </Button>
              </div>
            </Card>
          </div>
        </aside>
      </div>
    </div>
  );
}
