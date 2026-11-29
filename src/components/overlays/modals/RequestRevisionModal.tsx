'use client';

// PRD Ref: M09, D03, L03, F03; Design Ref: §12.3, §13
// Reusable request-revision modal for Ditmawa, LOGAS/ASUS, and Faculty:
// enforces >=1 revision target field, mandatory 5-1000 char public instruction,
// optional internal note, approval-impact preview, and 409 -> M20 handling.

import * as React from 'react';
import { FilePenLine } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { getRevisionFieldLabel } from '@/components/applications/applicant-helpers';
import { AlertBanner, Button, Checkbox, Textarea } from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  AdminReviewRoleMode,
  OverlayInjectedProps,
  RequestRevisionModalProps,
} from '../registry';

function getRevisionFieldGroups(roleMode: AdminReviewRoleMode): Array<{
  title: string;
  fields: Array<{ key: string; label: string }>;
}> {
  const toField = (key: string) => ({
    key,
    label: getRevisionFieldLabel(key),
  });

  const dataFields = [
    toField('event_name'),
    toField('event_description'),
    toField('participant_count'),
    toField('required_amenities'),
    toField('schedule'),
    toField('notes'),
  ];

  const docFields = [
    toField('surat_permohonan'),
    toField('proposal'),
    toField('dokumen_pendukung'),
    ...(roleMode === 'logas'
      ? [toField('layout_ruangan'), toField('surat_izin_keramaian')]
      : []),
  ];

  return [
    { title: 'Data kegiatan & jadwal', fields: dataFields },
    { title: 'Dokumen lampiran', fields: docFields },
  ];
}

function getApprovalImpactCopy(roleMode: AdminReviewRoleMode): {
  title: string;
  description: string;
} {
  if (roleMode === 'ditmawa') {
    return {
      title: 'Dampak pada status surat',
      description:
        'Status surat berubah menjadi Surat perlu revisi. Pemohon perlu memperbaiki bagian yang ditandai dan mengirim ulang agar masuk kembali ke antrean pemeriksaan Ditmawa.',
    };
  }
  if (roleMode === 'logas') {
    return {
      title: 'Dampak pada tahap pengelola gedung',
      description:
        'Status peminjaman berubah menjadi Peminjaman perlu revisi. Perubahan non-material langsung kembali ke gedung, sedangkan perubahan ruangan atau jadwal dapat memerlukan validasi ulang surat Ditmawa.',
    };
  }
  return {
    title: 'Dampak pada pengajuan fakultas',
    description:
      'Status surat dan peminjaman berubah menjadi Perlu revisi hingga pemohon mengirimkan perbaikan data atau dokumen yang diminta.',
  };
}

export function RequestRevisionModal({
  applicationId,
  reference,
  eventName,
  roleMode,
  version,
  initialSelectedFields = [],
  onSubmitted,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: RequestRevisionModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const [selectedFields, setSelectedFields] = React.useState<string[]>(
    () => [...new Set(initialSelectedFields)],
  );
  const [reasonPublic, setReasonPublic] = React.useState('');
  const [reasonInternal, setReasonInternal] = React.useState('');
  const [fieldsError, setFieldsError] = React.useState<string | null>(null);
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const fieldGroups = React.useMemo(
    () => getRevisionFieldGroups(roleMode),
    [roleMode],
  );
  const impactCopy = getApprovalImpactCopy(roleMode);

  const toggleField = (fieldKey: string, checked: boolean) => {
    setSelectedFields((prev) =>
      checked
        ? prev.includes(fieldKey)
          ? prev
          : [...prev, fieldKey]
        : prev.filter((k) => k !== fieldKey),
    );
    if (fieldsError) setFieldsError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const cleanedPublic = reasonPublic.trim();
    let hasError = false;

    if (selectedFields.length === 0) {
      setFieldsError('Pilih minimal satu bagian atau dokumen yang perlu direvisi.');
      hasError = true;
    }
    if (cleanedPublic.length < 5 || cleanedPublic.length > 1000) {
      setReasonError(
        'Instruksi revisi untuk pemohon wajib diisi antara 5 hingga 1.000 karakter.',
      );
      hasError = true;
    }
    if (hasError) return;

    submittingRef.current = true;
    setFieldsError(null);
    setReasonError(null);
    setSubmitError(null);
    setPending(true);

    try {
      const res = await api.admin.decideApplication(applicationId, {
        action: 'REQUEST_REVISION',
        expected_version: version,
        requested_revision_fields: selectedFields,
        reason_public: cleanedPublic,
        reason_internal: reasonInternal.trim() || undefined,
      });

      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'info',
        title: 'Permintaan revisi dikirim',
        message: `Instruksi revisi untuk ${reference} telah disampaikan kepada pemohon.`,
      });
      onSubmitted?.(res.data);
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

      if (isApiError(err) && err.field_errors) {
        if (err.field_errors.requested_revision_fields) {
          setFieldsError(err.field_errors.requested_revision_fields);
        }
        if (err.field_errors.reason_public) {
          setReasonError(err.field_errors.reason_public);
        }
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Permintaan revisi belum dapat dikirim. Silakan coba lagi.',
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
        title="Minta revisi pengajuan"
        description={`${reference} · ${eventName} · Versi v${version}`}
        icon={<FilePenLine className="h-5 w-5 text-[var(--revision-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-5">
        <AlertBanner
          tone="info"
          title={impactCopy.title}
          description={impactCopy.description}
        />

        <fieldset className="space-y-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
          <legend className="px-1 text-[14px] font-semibold text-[var(--text-primary)]">
            Bagian atau dokumen yang perlu direvisi
            <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
              *
            </span>
          </legend>

          {fieldGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
                {group.title}
              </p>
              <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                {group.fields.map((field) => (
                  <Checkbox
                    key={field.key}
                    label={field.label}
                    checked={selectedFields.includes(field.key)}
                    onCheckedChange={(val) =>
                      toggleField(field.key, val === true)
                    }
                    disabled={pending}
                  />
                ))}
              </div>
            </div>
          ))}

          {fieldsError ? (
            <p
              role="alert"
              className="text-[13px] font-medium text-[var(--danger-fg)]"
            >
              {fieldsError}
            </p>
          ) : null}
        </fieldset>

        <Textarea
          label="Instruksi Revisi Publik (terlihat pemohon)"
          required
          value={reasonPublic}
          onChange={(e) => {
            setReasonPublic(e.target.value);
            if (reasonError) setReasonError(null);
          }}
          placeholder="Jelaskan secara spesifik perbaikan data, jadwal, atau dokumen yang harus dilengkapi pemohon…"
          helperText="Wajib 5–1.000 karakter. Ditampilkan langsung kepada pemohon pada halaman revisi."
          error={reasonError ?? undefined}
          maxLength={1000}
          showCount
          disabled={pending}
        />

        <Textarea
          label="Catatan Internal (khusus petugas)"
          value={reasonInternal}
          onChange={(e) => setReasonInternal(e.target.value)}
          placeholder="Catatan internal untuk tindak lanjut pemeriksaan ulang…"
          helperText="Opsional. Hanya terlihat oleh petugas berwenang."
          maxLength={1000}
          showCount
          disabled={pending}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Permintaan revisi belum berhasil dikirim"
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
          pendingLabel="Mengirim permintaan revisi…"
        >
          Kirim Permintaan Revisi
        </Button>
      </OverlayFooter>
    </form>
  );
}
