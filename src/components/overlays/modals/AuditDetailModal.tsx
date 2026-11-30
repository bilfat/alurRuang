'use client';

// PRD Ref: M37, S06; Design Ref: §8.1, §12.6, §13
// Strictly read-only redacted audit log detail modal.
// Zero edit/delete controls; zero secrets, tokens, passwords, or private documents.

import * as React from 'react';
import { Check, Copy, ScrollText } from 'lucide-react';
import { formatWibDateTime } from '@/lib/ui/date-time';
import { copyTextSafely } from '@/components/applications/applicant-helpers';
import {
  AlertBanner,
  Button,
  KeyValueList,
  RoleBadge,
  ToneBadge,
} from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  AuditDetailModalProps,
  OverlayInjectedProps,
} from '../registry';
import type { AuditLogEntry } from '@/types/domain';

const OUTCOME_BADGE: Record<
  AuditLogEntry['outcome'],
  { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' }
> = {
  SUCCESS: { label: 'Berhasil', tone: 'success' },
  DENIED: { label: 'Ditolak', tone: 'danger' },
  CONFLICT: { label: 'Konflik', tone: 'warning' },
  ERROR: { label: 'Galat', tone: 'danger' },
};

const SENSITIVE_FIELD_RE = /password|token|secret|guest_access_code|file_body/i;

function formatDiffValue(key: string, value: unknown): string {
  if (SENSITIVE_FIELD_RE.test(key)) return '[TEREDAKSI]';
  if (value === undefined) return '—';
  if (value === null) return 'Kosong';
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak';
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? '[]' : value.join(', ');
  }
  try {
    return JSON.stringify(value);
  } catch {
    return '—';
  }
}

export function AuditDetailModal({
  entry,
  close,
}: AuditDetailModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const [copiedCorr, setCopiedCorr] = React.useState(false);

  const outcome = OUTCOME_BADGE[entry.outcome] ?? {
    label: entry.outcome,
    tone: 'neutral' as const,
  };

  const diffRows = React.useMemo(() => {
    if (!entry.redacted_diff) return [];
    return Object.entries(entry.redacted_diff).map(([field, delta]) => ({
      field,
      before: formatDiffValue(field, delta.before),
      after: formatDiffValue(field, delta.after),
    }));
  }, [entry.redacted_diff]);

  const handleCopyCorrelation = async () => {
    const ok = await copyTextSafely(entry.correlation_id);
    if (ok) {
      setCopiedCorr(true);
      toast({
        tone: 'success',
        title: 'Correlation ID disalin',
        message: entry.correlation_id,
      });
      window.setTimeout(() => setCopiedCorr(false), 2000);
    }
  };

  return (
    <>
      <OverlayHeader
        title="Detail Entri Audit Log"
        description={`${entry.action} · ${entry.entity_type} (${entry.entity_ref})`}
        icon={<ScrollText className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
      />

      <OverlayBody className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ToneBadge tone={outcome.tone} label={outcome.label} />
            <RoleBadge role={entry.actor_role} />
          </div>
          <span className="tabular text-[13px] font-medium text-[var(--text-secondary)]">
            {formatWibDateTime(entry.timestamp)}
          </span>
        </div>

        <AlertBanner
          tone="info"
          title="Catatan audit bersifat hanya baca dan tereduksi"
          description="Entri audit tidak dapat diubah atau dihapus. Seluruh kredensial, token akses, catatan internal sensitif, dan berkas privat pemohon otomatis disembunyikan."
        />

        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
          <KeyValueList
            columns={2}
            items={[
              {
                label: 'Waktu Kejadian (WIB)',
                value: formatWibDateTime(entry.timestamp),
              },
              {
                label: 'Aktor',
                value: entry.actor_label,
              },
              {
                label: 'Peran Aktor',
                value: <RoleBadge role={entry.actor_role} compact />,
              },
              {
                label: 'Unit Terkait',
                value: entry.unit_name || 'Sistem / Lintas Unit',
              },
              {
                label: 'Tipe Entitas',
                value: entry.entity_type,
                monospace: true,
              },
              {
                label: 'Referensi Entitas',
                value: entry.entity_ref,
                monospace: true,
              },
              ...(entry.revision_id || entry.revision_number
                ? [
                    {
                      label: 'Revisi Terkait',
                      value: entry.revision_number
                        ? `Versi ${entry.revision_number} (${entry.revision_id ?? '—'})`
                        : (entry.revision_id ?? '—'),
                      monospace: true,
                    },
                  ]
                : []),
              {
                label: 'Aksi Tercatat',
                value: entry.action,
                monospace: true,
              },
              {
                label: 'Correlation ID',
                value: (
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="mono-ref break-all text-[13px]">
                      {entry.correlation_id}
                    </code>
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon={
                        copiedCorr ? (
                          <Check className="h-3.5 w-3.5 text-[var(--success-fg)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )
                      }
                      onClick={() => void handleCopyCorrelation()}
                    >
                      {copiedCorr ? 'Tersalin' : 'Salin'}
                    </Button>
                  </div>
                ),
              },
              {
                label: 'Alasan / Keterangan Publik',
                value: entry.reason || '—',
                fullWidth: true,
              },
            ]}
          />
        </div>

        {diffRows.length > 0 ? (
          <div className="space-y-2">
            <p className="m-0 text-[13px] font-semibold text-[var(--text-primary)]">
              Ringkasan Perubahan Metadata (Teredaksi)
            </p>
            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              <table className="w-full min-w-[400px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)] text-[var(--text-secondary)]">
                    <th className="px-3.5 py-2.5 font-semibold">Atribut</th>
                    <th className="px-3.5 py-2.5 font-semibold">Sebelum</th>
                    <th className="px-3.5 py-2.5 font-semibold">Sesudah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {diffRows.map((row) => (
                    <tr key={row.field}>
                      <td className="mono-ref px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                        {row.field}
                      </td>
                      <td className="px-3.5 py-2.5 text-[var(--text-secondary)]">
                        {row.before}
                      </td>
                      <td className="px-3.5 py-2.5 font-semibold text-[var(--info-fg)]">
                        {row.after}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button variant="primary" onClick={close}>
          Tutup
        </Button>
      </OverlayFooter>
    </>
  );
}
