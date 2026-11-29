'use client';

// PRD Ref: M08, D03, B03; Design Ref: §9, §12.3, §13
// Ditmawa letter approval modal: enforces full administrative checklist,
// separates public vs internal notes, optional/required ACC proof upload,
// explicit Info Blue notice that ACC != confirmed booking, and 409 -> M20 handling.

import * as React from 'react';
import { FileCheck } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { formatWibInterval } from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  Checkbox,
  FileUpload,
  Textarea,
  type UploadedFileItem,
} from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  ApproveLetterModalProps,
  OverlayInjectedProps,
} from '../registry';

const CHECKLIST_ITEMS = [
  {
    id: 'identity',
    label: 'Identitas pemohon, organisasi, dan kontak yang dicantumkan telah sesuai.',
  },
  {
    id: 'documents',
    label: 'Kelengkapan surat permohonan dan proposal kegiatan telah diperiksa.',
  },
  {
    id: 'schedule',
    label: 'Jadwal dan tujuan kegiatan telah sesuai ketentuan kemahasiswaan.',
  },
] as const;

export function ApproveLetterModal({
  applicationId,
  reference,
  eventName,
  roomName,
  buildingName,
  startIso,
  endIso,
  version,
  requiresProofUpload = false,
  onApproved,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: ApproveLetterModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const [checkedMap, setCheckedMap] = React.useState<Record<string, boolean>>({
    identity: false,
    documents: false,
    schedule: false,
  });
  const [reasonPublic, setReasonPublic] = React.useState('');
  const [reasonInternal, setReasonInternal] = React.useState('');
  const [proofFiles, setProofFiles] = React.useState<UploadedFileItem[]>([]);
  const [uploadedProofId, setUploadedProofId] = React.useState<string | null>(
    null,
  );
  const [checklistError, setChecklistError] = React.useState<string | null>(null);
  const [proofError, setProofError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const submittingRef = React.useRef(false);
  const lastFileRef = React.useRef<File | null>(null);

  const allChecked = CHECKLIST_ITEMS.every((item) => Boolean(checkedMap[item.id]));
  const isUploadingProof = proofFiles.some((f) => f.status === 'uploading');

  const handleToggleChecklist = (id: string, checked: boolean) => {
    setCheckedMap((prev) => ({ ...prev, [id]: checked }));
    if (checklistError) setChecklistError(null);
  };

  const uploadProofFile = async (file: File) => {
    const tempId = `local_${Date.now()}`;
    lastFileRef.current = file;
    setProofError(null);
    setUploadedProofId(null);
    setProofFiles([
      {
        id: tempId,
        filename: file.name,
        sizeBytes: file.size,
        mimeType: file.type,
        status: 'uploading',
        progress: 45,
      },
    ]);

    try {
      const res = await api.public.uploadTemporaryFile(file, {
        kind: 'bukti_acc_ditmawa',
        label: 'Bukti Persetujuan Surat Ditmawa',
        filename: file.name,
        mime_type: file.type || 'application/pdf',
      });
      setUploadedProofId(res.upload_id);
      setProofFiles([
        {
          id: res.upload_id,
          filename: res.filename,
          sizeBytes: res.size_bytes,
          mimeType: res.mime_type,
          status: 'success',
          progress: 100,
        },
      ]);
    } catch (err: unknown) {
      const message = isApiError(err)
        ? err.message
        : 'Gagal mengunggah berkas bukti persetujuan.';
      setProofFiles([
        {
          id: tempId,
          filename: file.name,
          sizeBytes: file.size,
          mimeType: file.type,
          status: 'error',
          errorMessage: message,
        },
      ]);
      setProofError(message);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending || isUploadingProof) return;

    let hasError = false;
    if (!allChecked) {
      setChecklistError(
        'Centang seluruh daftar pemeriksaan administratif sebelum menyetujui surat.',
      );
      hasError = true;
    }
    if (requiresProofUpload && !uploadedProofId) {
      setProofError(
        'Kebijakan ruangan mewajibkan unggahan berkas PDF bukti persetujuan surat.',
      );
      hasError = true;
    }
    if (hasError) return;

    submittingRef.current = true;
    setChecklistError(null);
    setProofError(null);
    setSubmitError(null);
    setPending(true);

    try {
      const res = await api.admin.decideApplication(applicationId, {
        action: 'APPROVE',
        expected_version: version,
        checklist_confirmed: true,
        reason_public: reasonPublic.trim() || undefined,
        reason_internal: reasonInternal.trim() || undefined,
        proof_upload_id: uploadedProofId ?? undefined,
      });

      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'info',
        title: 'Surat disetujui',
        message:
          'Status surat kini Surat disetujui. Pemohon dapat melanjutkan pengajuan ke pengelola gedung.',
      });
      onApproved?.(res.data);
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
        if (err.field_errors.checklist_confirmed) {
          setChecklistError(err.field_errors.checklist_confirmed);
        }
        if (err.field_errors.proof_upload_id) {
          setProofError(err.field_errors.proof_upload_id);
        }
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Persetujuan surat belum dapat diproses. Silakan coba lagi.',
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
        title="Setujui surat permohonan"
        description={`Referensi ${reference} · Versi v${version}`}
        icon={<FileCheck className="h-5 w-5 text-[var(--info-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-5">
        <AlertBanner
          tone="info"
          title="Persetujuan surat belum mengonfirmasi ruangan"
          description="Menyetujui surat belum mengonfirmasi peminjaman ruangan. Pemohon tetap harus mengajukan ke pengelola gedung."
        />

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
          <p className="tabular mt-0.5 text-[var(--text-secondary)]">
            {formatWibInterval(startIso, endIso)}
          </p>
        </div>

        <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
          <legend className="px-1 text-[14px] font-semibold text-[var(--text-primary)]">
            Pemeriksaan administratif wajib
            <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
              *
            </span>
          </legend>
          <div className="divide-y divide-[var(--border-subtle)]">
            {CHECKLIST_ITEMS.map((item) => (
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

        <FileUpload
          label={
            requiresProofUpload
              ? 'Lampiran bukti persetujuan surat (Wajib)'
              : 'Lampiran bukti persetujuan surat (Opsional)'
          }
          description="Unggah berkas surat persetujuan bertanda tangan/stempel bila tersedia untuk diteruskan ke tahap gedung."
          accept="application/pdf,.pdf"
          maxSizeLabel="PDF maks. 10 MB"
          required={requiresProofUpload}
          disabled={pending}
          files={proofFiles}
          onFilesSelected={(picked) => {
            if (picked[0]) {
              void uploadProofFile(picked[0]);
            }
          }}
          onRetryFile={() => {
            if (lastFileRef.current) {
              void uploadProofFile(lastFileRef.current);
            }
          }}
          onRemoveFile={() => {
            setProofFiles([]);
            setUploadedProofId(null);
            setProofError(null);
            lastFileRef.current = null;
          }}
          error={proofError ?? undefined}
        />

        <div className="space-y-4">
          <Textarea
            label="Catatan Publik (terlihat pemohon)"
            value={reasonPublic}
            onChange={(e) => setReasonPublic(e.target.value)}
            placeholder="Contoh: Surat disetujui. Silakan lanjutkan pengajuan ke pengelola gedung dengan melampirkan denah ruangan."
            helperText="Opsional. Catatan ini ditampilkan langsung pada halaman status pemohon."
            maxLength={1000}
            showCount
            disabled={pending}
          />

          <Textarea
            label="Catatan Internal (khusus petugas)"
            value={reasonInternal}
            onChange={(e) => setReasonInternal(e.target.value)}
            placeholder="Catatan verifikasi internal antar petugas Ditmawa atau pengelola gedung…"
            helperText="Opsional. Hanya terlihat oleh petugas berwenang, tidak pernah tampil untuk pemohon."
            maxLength={1000}
            showCount
            disabled={pending}
          />
        </div>

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Persetujuan surat belum berhasil disimpan"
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
          disabled={isUploadingProof}
          pendingLabel="Menyetujui surat…"
        >
          Setujui Surat
        </Button>
      </OverlayFooter>
    </form>
  );
}
