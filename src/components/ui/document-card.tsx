'use client';

// Authorized document metadata card with preview/download triggers and version/impact badges.
// Design Ref: §8.2, §10, §15.6

import * as React from 'react';
import { Download, Eye, FileText } from 'lucide-react';
import type { ApplicationDocument, DocumentImpactKind } from '@/types/domain';
import { formatBytes, formatWibDateTime } from '@/lib/ui/date-time';
import { ToneBadge } from './badges';
import { Button } from './button';

export interface DocumentCardProps {
  document: ApplicationDocument;
  onPreview?: (doc: ApplicationDocument) => void;
  onDownload?: (doc: ApplicationDocument) => void;
  previewPending?: boolean;
  downloadPending?: boolean;
  historical?: boolean;
  className?: string;
}

function getImpactPresentation(impact: DocumentImpactKind) {
  switch (impact) {
    case 'KEEP':
      return { tone: 'success' as const, label: 'Tetap dipakai' };
    case 'REVIEW':
      return { tone: 'warning' as const, label: 'Perlu diperiksa ulang' };
    case 'REPLACE':
      return { tone: 'revision' as const, label: 'Perlu diganti' };
  }
}

export function DocumentCard({
  document,
  onPreview,
  onDownload,
  previewPending = false,
  downloadPending = false,
  historical = false,
  className = '',
}: DocumentCardProps) {
  const impactBadge = document.impact
    ? getImpactPresentation(document.impact)
    : null;

  return (
    <article
      className={[
        'flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--slate-100)] text-[var(--primary)]"
          aria-hidden="true"
        >
          <FileText className="h-5 w-5" />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]">
              {document.label}
            </h3>
            <span className="tabular rounded-full bg-[var(--slate-100)] px-2 py-0.5 text-[12px] font-medium text-[var(--text-secondary)]">
              v{document.version}
            </span>
            {historical || !document.is_active ? (
              <ToneBadge tone="neutral" icon="Archive" label="Versi historis" />
            ) : null}
            {impactBadge ? (
              <ToneBadge
                tone={impactBadge.tone}
                icon="Info"
                label={impactBadge.label}
              />
            ) : null}
          </div>

          <p className="m-0 break-words text-[13px] leading-[20px] text-[var(--text-primary)]">
            {document.filename}
          </p>

          <p className="tabular m-0 text-[12px] leading-[18px] text-[var(--text-secondary)]">
            {formatBytes(document.size_bytes)} · Diunggah{' '}
            {formatWibDateTime(document.uploaded_at)}
          </p>
        </div>
      </div>

      {onPreview || onDownload ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {onPreview ? (
            <Button
              variant="secondary"
              size="sm"
              pending={previewPending}
              leadingIcon={<Eye className="h-4 w-4" />}
              onClick={() => onPreview(document)}
            >
              Pratinjau
            </Button>
          ) : null}
          {onDownload ? (
            <Button
              variant="ghost"
              size="sm"
              pending={downloadPending}
              leadingIcon={<Download className="h-4 w-4" />}
              onClick={() => onDownload(document)}
            >
              Unduh
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
