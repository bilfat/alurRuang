'use client';

// PRD Ref: M17; Design Ref: §8.1, §13
// Destructive deactivate/archive/revoke/remove confirmation with dependency guard
// and safe initial focus on Batal.

import * as React from 'react';
import { ShieldAlert } from 'lucide-react';
import { isApiError } from '@/lib/api';
import { AlertBanner, Button, Textarea } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  DeactivateConfirmModalProps,
  OverlayInjectedProps,
} from '../registry';

export function DeactivateConfirmModal({
  entityLabel,
  entityName,
  actionLabel = 'Nonaktifkan',
  title,
  description,
  dependencies = [],
  requireReason = true,
  reasonLabel = 'Alasan tindakan',
  reasonPlaceholder = 'Tuliskan alasan singkat sebagai catatan audit…',
  onConfirm,
  close,
  setPending,
  pending,
}: DeactivateConfirmModalProps & OverlayInjectedProps) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const [reason, setReason] = React.useState('');
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const blockingDeps = dependencies.filter((d) => d.blocking);
  const hasBlockingDeps = blockingDeps.length > 0;

  React.useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  const handleConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (hasBlockingDeps) return;

    const cleanReason = reason.trim();
    if (requireReason && cleanReason.length < 5) {
      setReasonError('Alasan wajib diisi minimal 5 karakter.');
      return;
    }

    setReasonError(null);
    setSubmitError(null);
    setPending(true);

    try {
      await onConfirm(cleanReason);
      setPending(false);
      close();
    } catch (err: unknown) {
      setPending(false);
      if (isApiError(err)) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Tindakan tidak dapat diproses. Silakan coba lagi.');
      }
    }
  };

  return (
    <form
      onSubmit={handleConfirm}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title={title ?? `${actionLabel} ${entityLabel}`}
        description={
          description ??
          `Periksa dampak tindakan terhadap ${entityLabel.toLowerCase()} berikut sebelum melanjutkan.`
        }
        icon={<ShieldAlert className="h-5 w-5 text-[var(--danger-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            {entityLabel}
          </p>
          <p className="mt-0.5 text-[15px] font-semibold text-[var(--text-primary)]">
            {entityName}
          </p>
        </div>

        {hasBlockingDeps ? (
          <AlertBanner
            tone="danger"
            title="Tidak dapat melanjutkan karena ketergantungan aktif"
            description={
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {blockingDeps.map((dep, idx) => (
                  <li key={`${dep.label}-${idx}`}>
                    {dep.label}
                    {typeof dep.count === 'number' ? ` (${dep.count})` : ''}
                  </li>
                ))}
              </ul>
            }
          />
        ) : dependencies.length > 0 ? (
          <AlertBanner
            tone="warning"
            title="Ringkasan dampak"
            description={
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {dependencies.map((dep, idx) => (
                  <li key={`${dep.label}-${idx}`}>
                    {dep.label}
                    {typeof dep.count === 'number' ? ` (${dep.count})` : ''}
                  </li>
                ))}
              </ul>
            }
          />
        ) : null}

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Tindakan ditolak"
            description={submitError}
          />
        ) : null}

        {requireReason && !hasBlockingDeps ? (
          <Textarea
            label={reasonLabel}
            required
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (reasonError) setReasonError(null);
            }}
            placeholder={reasonPlaceholder}
            error={reasonError ?? undefined}
            disabled={pending}
            rows={3}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button
          ref={cancelRef}
          variant="secondary"
          onClick={close}
          disabled={pending}
        >
          Batal
        </Button>
        <Button
          type="submit"
          variant="danger"
          disabled={hasBlockingDeps}
          pending={pending}
          pendingLabel="Memproses…"
        >
          {actionLabel}
        </Button>
      </OverlayFooter>
    </form>
  );
}
