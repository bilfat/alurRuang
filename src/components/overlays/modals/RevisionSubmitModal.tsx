'use client';

// PRD Ref: M11; Design Ref: §10, §13, §14
// Revision resubmission confirmation modal showing field diffs, replaced files,
// target reviewer, approval impact disclosure, and 409 STALE_VERSION handoff.

import * as React from 'react';
import { FilePenLine, FileText } from 'lucide-react';
import { isApiError } from '@/lib/api';
import { AlertBanner, Button, Checkbox } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  RevisionSubmitModalProps,
} from '../registry';

export function RevisionSubmitModal({
  reference,
  targetReviewerLabel,
  approvalImpactNote,
  fieldDiffs,
  replacedFiles,
  onConfirmSubmit,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: RevisionSubmitModalProps & OverlayInjectedProps) {
  const [confirmed, setConfirmed] = React.useState(false);
  const [confirmError, setConfirmError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;
    if (!confirmed) {
      setConfirmError(
        'Centang pernyataan kebenaran data revisi sebelum mengirim.',
      );
      return;
    }

    submittingRef.current = true;
    setConfirmError(null);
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

      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        replace('stale-conflict', {
          title: 'Data pengajuan telah diperbarui',
          message: err.message,
          onReload: async () => {
            await onStaleConflict?.();
          },
          onBack: close,
        });
        return;
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Revisi belum berhasil dikirim. Perubahan Anda masih tersimpan di formulir.',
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
        title="Konfirmasi kirim revisi"
        description={`Pengajuan ${reference} akan diteruskan kembali ke ${targetReviewerLabel}.`}
        icon={<FilePenLine className="h-5 w-5 text-[var(--revision-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone="info"
          title="Dampak terhadap alur persetujuan"
          description={approvalImpactNote}
        />

        {fieldDiffs.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Ringkasan perubahan data
            </h3>
            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)] text-[var(--text-secondary)]">
                    <th className="px-3 py-2 font-semibold">Bagian</th>
                    <th className="px-3 py-2 font-semibold">Sebelumnya</th>
                    <th className="px-3 py-2 font-semibold">Revisi baru</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {fieldDiffs.map((row, idx) => (
                    <tr key={`${row.label}-${idx}`}>
                      <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                        {row.label}
                      </td>
                      <td className="px-3 py-2 break-words text-[var(--text-secondary)]">
                        {row.before || '—'}
                      </td>
                      <td className="px-3 py-2 break-words font-semibold text-[var(--text-primary)]">
                        {row.after || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {replacedFiles.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Dokumen yang diperbarui
            </h3>
            <ul className="space-y-2">
              {replacedFiles.map((file, idx) => (
                <li
                  key={`${file.label}-${idx}`}
                  className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3 text-[13px]"
                >
                  <FileText
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[var(--text-primary)]">
                      {file.label}
                    </p>
                    <p className="break-words text-[var(--text-secondary)]">
                      {file.filename}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <Checkbox
          label="Saya menyatakan perubahan data dan dokumen revisi sudah sesuai dengan catatan pemeriksa."
          description="Versi dokumen sebelumnya tetap disimpan sebagai riwayat dan tidak dihapus."
          checked={confirmed}
          onCheckedChange={(v) => {
            setConfirmed(v === true);
            if (confirmError) setConfirmError(null);
          }}
          disabled={pending}
          error={confirmError ?? undefined}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Revisi belum berhasil dikirim"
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
          pendingLabel="Mengirim revisi…"
        >
          Kirim Revisi
        </Button>
      </OverlayFooter>
    </form>
  );
}
