'use client';

// PRD Ref: M28; Design Ref: §12.3, §12.4, §12.5, §12.6, §13
// Read-only reference detail modal for facility metadata preview and redacted historical decisions.

import * as React from 'react';
import Link from 'next/link';
import { Building2, History } from 'lucide-react';
import {
  AlertBanner,
  Button,
  KeyValueList,
  ToneBadge,
} from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  ReadonlyReferenceModalProps,
} from '../registry';

export function ReadonlyReferenceModal({
  mode,
  title,
  subtitle,
  badges = [],
  items,
  photoUrl,
  photoAlt,
  notice,
  actions = [],
  close,
  pending,
}: ReadonlyReferenceModalProps & OverlayInjectedProps) {
  const isFacility = mode === 'facility';

  return (
    <>
      <OverlayHeader
        title={title}
        description={subtitle}
        icon={
          isFacility ? (
            <Building2 className="h-5 w-5 text-[var(--primary)]" />
          ) : (
            <History className="h-5 w-5 text-[var(--primary)]" />
          )
        }
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        {badges.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {badges.map((badge, idx) => (
              <ToneBadge
                key={`${badge.label}-${idx}`}
                tone={badge.tone}
                label={badge.label}
              />
            ))}
          </div>
        ) : null}

        {isFacility && photoUrl ? (
          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--slate-100)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoUrl}
              alt={photoAlt ?? title}
              className="aspect-[16/10] w-full object-cover"
            />
          </div>
        ) : null}

        {notice ? (
          <AlertBanner
            tone={isFacility ? 'info' : 'neutral'}
            title={
              isFacility
                ? 'Mode pratinjau hanya baca'
                : 'Ringkasan historis tereduksi'
            }
            description={notice}
          />
        ) : null}

        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
          <KeyValueList items={items} columns={2} />
        </div>
      </OverlayBody>

      <OverlayFooter>
        {actions.map((action, idx) =>
          action.href ? (
            <Link
              key={`${action.label}-${idx}`}
              href={action.href}
              onClick={close}
              className={`btn ${
                action.variant === 'primary' ? 'btn-primary' : 'btn-secondary'
              } min-h-[44px] px-4 py-2.5 text-[14px]`}
            >
              {action.label}
            </Link>
          ) : (
            <Button
              key={`${action.label}-${idx}`}
              variant={action.variant ?? 'secondary'}
              onClick={() => {
                close();
                action.onClick?.();
              }}
            >
              {action.label}
            </Button>
          ),
        )}
        <Button
          variant={actions.some((a) => a.variant === 'primary') ? 'secondary' : 'primary'}
          onClick={close}
        >
          Tutup
        </Button>
      </OverlayFooter>
    </>
  );
}
