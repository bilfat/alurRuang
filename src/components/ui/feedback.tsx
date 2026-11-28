'use client';

// Feedback primitives: AlertBanner, EmptyState, ErrorState, Skeleton, ToastItem, Tooltip.
// Design Ref: §8.1, §8.2, §11

import * as React from 'react';
import * as RadixTooltip from '@radix-ui/react-tooltip';
import {
  AlertCircle,
  CheckCircle2,
  Inbox,
  Info,
  RefreshCw,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { StatusTone } from '@/types/domain';
import { Button } from './button';

export interface AlertBannerProps {
  tone: Extract<StatusTone, 'info' | 'success' | 'warning' | 'danger' | 'revision' | 'neutral'>;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  role?: 'status' | 'alert';
  className?: string;
}

const BANNER_STYLES: Record<
  AlertBannerProps['tone'],
  { bg: string; fg: string; border: string }
> = {
  info: {
    bg: 'bg-[var(--info-bg)]',
    fg: 'text-[var(--info-fg)]',
    border: 'border-[var(--info-border)]/30',
  },
  success: {
    bg: 'bg-[var(--success-bg)]',
    fg: 'text-[var(--success-fg)]',
    border: 'border-[var(--success-border)]/30',
  },
  warning: {
    bg: 'bg-[var(--warning-bg)]',
    fg: 'text-[var(--warning-fg)]',
    border: 'border-[var(--warning-border)]/30',
  },
  danger: {
    bg: 'bg-[var(--danger-bg)]',
    fg: 'text-[var(--danger-fg)]',
    border: 'border-[var(--danger-border)]/35',
  },
  revision: {
    bg: 'bg-[var(--revision-bg)]',
    fg: 'text-[var(--revision-fg)]',
    border: 'border-[var(--revision-border)]/30',
  },
  neutral: {
    bg: 'bg-[var(--neutral-bg)]',
    fg: 'text-[var(--neutral-fg)]',
    border: 'border-[var(--neutral-border)]/30',
  },
};

function BannerIcon({ tone }: { tone: AlertBannerProps['tone'] }) {
  if (tone === 'success') {
    return <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />;
  }
  if (tone === 'warning' || tone === 'revision') {
    return <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />;
  }
  if (tone === 'danger') {
    return <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />;
  }
  return <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />;
}

export function AlertBanner({
  tone,
  title,
  description,
  action,
  role,
  className = '',
}: AlertBannerProps) {
  const styles = BANNER_STYLES[tone];
  const resolvedRole = role ?? (tone === 'danger' ? 'alert' : 'status');

  return (
    <div
      role={resolvedRole}
      className={[
        'rounded-[var(--radius-md)] border p-4',
        styles.bg,
        styles.fg,
        styles.border,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <BannerIcon tone={tone} />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[14px] leading-[20px] font-semibold">{title}</p>
            {description ? (
              <div className="text-[14px] leading-[22px] opacity-95">
                {description}
              </div>
            ) : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] px-6 py-10 text-center',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--slate-100)] text-[var(--text-secondary)]"
        aria-hidden="true"
      >
        {icon ?? <Inbox className="h-7 w-7" />}
      </div>
      <h3 className="heading-4 text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1.5 max-w-[46ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  description: string;
  correlationId?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title = 'Data tidak dapat dimuat',
  description,
  correlationId,
  onRetry,
  retryLabel = 'Muat ulang',
  className = '',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={[
        'flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-[var(--danger-border)]/35 bg-[var(--danger-bg)] px-6 py-8 text-center',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <AlertCircle
        className="mb-3 h-8 w-8 text-[var(--danger-fg)]"
        aria-hidden="true"
      />
      <h3 className="heading-4 text-[var(--danger-fg)]">{title}</h3>
      <p className="mt-1.5 max-w-[48ch] text-[14px] leading-[22px] text-[var(--danger-fg)]">
        {description}
      </p>
      {correlationId ? (
        <p className="mono-ref mt-2 text-[var(--danger-fg)]">
          ID rujukan: {correlationId}
        </p>
      ) : null}
      {onRetry ? (
        <div className="mt-4">
          <Button
            variant="secondary"
            leadingIcon={<RefreshCw className="h-4 w-4" />}
            onClick={onRetry}
          >
            {retryLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = 'h-4 w-full' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={['skeleton-shimmer rounded-[var(--radius-sm)]', className]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'info' | 'warning' | 'danger';
  title: string;
  description?: string;
}

export interface ToastItemProps {
  toast: ToastMessage;
  onDismiss: (id: string) => void;
}

export function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const styles = BANNER_STYLES[toast.tone];
  const role = toast.tone === 'danger' ? 'alert' : 'status';

  return (
    <div
      role={role}
      className="flex w-full max-w-[360px] items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-2)]"
    >
      <span className={styles.fg}>
        <BannerIcon tone={toast.tone} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]">
          {toast.title}
        </p>
        {toast.description ? (
          <p className="mt-0.5 text-[13px] leading-[20px] text-[var(--text-secondary)]">
            {toast.description}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Tutup notifikasi"
        onClick={() => onDismiss(toast.id)}
        className="-mt-1 -mr-1 flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export interface TooltipProps {
  content: string;
  children: React.ReactElement;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function Tooltip({ content, children, side = 'top' }: TooltipProps) {
  return (
    <RadixTooltip.Provider delayDuration={250}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content
            side={side}
            sideOffset={6}
            className="z-[var(--z-tooltip)] max-w-[240px] rounded-[var(--radius-sm)] bg-[var(--slate-800)] px-2.5 py-1.5 text-[12px] leading-[18px] font-medium text-[var(--white)] shadow-[var(--shadow-2)]"
          >
            {content}
            <RadixTooltip.Arrow className="fill-[var(--slate-800)]" />
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
