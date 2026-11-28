'use client';

// PRD Ref: M25; Design Ref: §8.1, §10, §13
// Document replace / draft remove modal preserving existing file until server mutation succeeds.

import * as React from 'react';
import { FileText, Trash2, UploadCloud } from 'lucide-react';
import { isApiError } from '@/lib/api';
import { formatBytes } from '@/lib/ui/date-time';
import { AlertBanner, Button } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type { FileReplaceModalProps, OverlayInjectedProps } from '../registry';

export function FileReplaceModal({
  fileLabel,
  currentFilename,
  currentVersion,
  currentSizeBytes,
  allowedMimeTypes = ['application/pdf'],
  maxSizeMb = 10,
  allowRemove = false,
  onReplace,
  onRemove,
  close,
  setPending,
  pending,
}: FileReplaceModalProps & OverlayInjectedProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [validationError, setValidationError] = React.useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [removing, setRemoving] = React.useState(false);

  const acceptAttr = allowedMimeTypes.join(',');
  const maxBytes = maxSizeMb * 1024 * 1024;

  const validateAndSelect = (file: File | null) => {
    setSubmitError(null);
    if (!file) {
      setSelectedFile(null);
      setValidationError(null);
      return;
    }

    if (
      allowedMimeTypes.length > 0 &&
      file.type &&
      !allowedMimeTypes.includes(file.type)
    ) {
      setSelectedFile(null);
      setValidationError(
        `Format berkas tidak sesuai. Format yang diizinkan: ${allowedMimeTypes
          .map((m) => m.replace('application/', '').replace('image/', '').toUpperCase())
          .join(', ')}.`,
      );
      return;
    }

    if (file.size <= 0 || file.size > maxBytes) {
      setSelectedFile(null);
      setValidationError(
        `Ukuran berkas harus lebih dari 0 B dan maksimal ${maxSizeMb} MB.`,
      );
      return;
    }

    setValidationError(null);
    setSelectedFile(file);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedFile) {
      setValidationError('Pilih berkas pengganti terlebih dahulu.');
      return;
    }

    setSubmitError(null);
    setPending(true);
    try {
      await onReplace(selectedFile);
      setPending(false);
      close();
    } catch (err: unknown) {
      setPending(false);
      if (isApiError(err)) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError(
          'Gagal mengunggah berkas pengganti. Berkas sebelumnya tetap dipertahankan.',
        );
      }
    }
  };

  const handleRemove = async () => {
    if (!onRemove) return;
    setSubmitError(null);
    setRemoving(true);
    setPending(true);
    try {
      await onRemove();
      setRemoving(false);
      setPending(false);
      close();
    } catch (err: unknown) {
      setRemoving(false);
      setPending(false);
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Gagal menghapus draf berkas. Silakan coba lagi.',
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
        title={`Ganti berkas: ${fileLabel}`}
        description="Berkas sebelumnya tetap aktif sampai unggahan pengganti berhasil disimpan."
        icon={<UploadCloud className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
          <div className="flex items-start gap-3">
            <FileText
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium text-[var(--text-secondary)]">
                Berkas saat ini
              </p>
              <p className="break-words text-[14px] font-semibold text-[var(--text-primary)]">
                {currentFilename}
              </p>
              <p className="tabular mt-0.5 text-[12px] text-[var(--text-secondary)]">
                {[
                  typeof currentVersion === 'number'
                    ? `Versi ${currentVersion}`
                    : null,
                  typeof currentSizeBytes === 'number'
                    ? formatBytes(currentSizeBytes)
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept={acceptAttr}
            disabled={pending}
            onChange={(e) => validateAndSelect(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
          <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-[var(--border-control)] bg-[var(--slate-50)]/60 p-6 text-center">
            <UploadCloud
              className="h-7 w-7 text-[var(--primary)]"
              aria-hidden="true"
            />
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              {selectedFile ? selectedFile.name : 'Pilih berkas pengganti'}
            </p>
            <p className="tabular text-[12px] text-[var(--text-secondary)]">
              {selectedFile
                ? `Ukuran berkas: ${formatBytes(selectedFile.size)}`
                : `Maksimal ${maxSizeMb} MB · Format: ${allowedMimeTypes
                    .map((m) =>
                      m.replace('application/', '').replace('image/', '').toUpperCase(),
                    )
                    .join(', ')}`}
            </p>
            <div className="pt-1">
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => fileInputRef.current?.click()}
              >
                {selectedFile ? 'Pilih Berkas Lain' : 'Pilih File'}
              </Button>
            </div>
          </div>

          {validationError ? (
            <p role="alert" className="text-[13px] text-[var(--danger-fg)]">
              {validationError}
            </p>
          ) : null}
        </div>

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Unggahan belum berhasil"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        {allowRemove && onRemove ? (
          <Button
            variant="danger"
            disabled={pending}
            pending={removing}
            pendingLabel="Menghapus…"
            leadingIcon={<Trash2 className="h-4 w-4" />}
            onClick={handleRemove}
            className="sm:mr-auto"
          >
            Hapus Draf
          </Button>
        ) : null}
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={!selectedFile}
          pending={pending && !removing}
          pendingLabel="Mengunggah…"
        >
          Simpan Berkas
        </Button>
      </OverlayFooter>
    </form>
  );
}
