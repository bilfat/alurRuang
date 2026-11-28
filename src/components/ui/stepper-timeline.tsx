'use client';

// Multi-step progress Stepper and immutable chronological Timeline primitives.
// Design Ref: §8.2, §10

import * as React from 'react';
import { AlertCircle, Check, Circle, Clock } from 'lucide-react';

export interface StepperStep {
  id: string;
  label: string;
  description?: string;
}

export interface StepperProps {
  steps: StepperStep[];
  currentStepIndex: number; // 0-based
  completedStepIndices?: number[];
  onStepSelect?: (index: number) => void;
  className?: string;
}

export function Stepper({
  steps,
  currentStepIndex,
  completedStepIndices,
  onStepSelect,
  className = '',
}: StepperProps) {
  const total = steps.length;
  const safeIndex = Math.min(Math.max(0, currentStepIndex), Math.max(0, total - 1));
  const currentStep = steps[safeIndex];
  const progressPercent = total > 0 ? Math.round(((safeIndex + 1) / total) * 100) : 0;

  return (
    <div className={['min-w-0', className].filter(Boolean).join(' ')}>
      {/* Mobile compact summary */}
      <div className="space-y-2 md:hidden">
        <div className="flex items-baseline justify-between gap-2">
          <span className="tabular text-[13px] font-semibold text-[var(--primary)]">
            Langkah {safeIndex + 1} dari {total}
          </span>
          <span className="text-[13px] font-medium text-[var(--text-primary)]">
            {currentStep?.label}
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={safeIndex + 1}
          aria-valuemin={1}
          aria-valuemax={total}
          aria-label={`Langkah ${safeIndex + 1} dari ${total}: ${currentStep?.label ?? ''}`}
          className="h-2 w-full overflow-hidden rounded-full bg-[var(--slate-200)]"
        >
          <div
            className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Desktop horizontal stepper */}
      <ol
        aria-label="Tahapan formulir"
        className="m-0 hidden list-none items-start justify-between gap-2 p-0 md:flex"
      >
        {steps.map((step, idx) => {
          const isCompleted = completedStepIndices
            ? completedStepIndices.includes(idx)
            : idx < safeIndex;
          const isCurrent = idx === safeIndex;
          const canNavigate = Boolean(onStepSelect && (isCompleted || idx < safeIndex));

          const circle = (
            <span
              className={[
                'tabular flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-semibold transition-colors',
                isCompleted
                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--white)]'
                  : isCurrent
                    ? 'border-[var(--primary)] bg-[var(--surface-selected)] text-[var(--primary)]'
                    : 'border-[var(--slate-300)] bg-[var(--surface)] text-[var(--text-secondary)]',
              ].join(' ')}
              aria-hidden="true"
            >
              {isCompleted ? <Check className="h-4 w-4" /> : idx + 1}
            </span>
          );

          return (
            <li
              key={step.id}
              aria-current={isCurrent ? 'step' : undefined}
              className="flex min-w-0 flex-1 items-start gap-2"
            >
              {canNavigate ? (
                <button
                  type="button"
                  onClick={() => onStepSelect?.(idx)}
                  className="flex min-h-[44px] min-w-0 items-center gap-2.5 rounded-[var(--radius-md)] px-1 text-left hover:bg-[var(--surface-hover)]"
                >
                  {circle}
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] leading-[18px] font-semibold text-[var(--text-primary)]">
                      {step.label}
                    </span>
                    {step.description ? (
                      <span className="block truncate text-[12px] text-[var(--text-secondary)]">
                        {step.description}
                      </span>
                    ) : null}
                  </span>
                </button>
              ) : (
                <div className="flex min-h-[44px] min-w-0 items-center gap-2.5 px-1">
                  {circle}
                  <span className="min-w-0">
                    <span
                      className={[
                        'block truncate text-[13px] leading-[18px]',
                        isCurrent
                          ? 'font-semibold text-[var(--primary)]'
                          : 'font-medium text-[var(--text-secondary)]',
                      ].join(' ')}
                    >
                      {step.label}
                    </span>
                    {step.description ? (
                      <span className="block truncate text-[12px] text-[var(--text-secondary)]">
                        {step.description}
                      </span>
                    ) : null}
                  </span>
                </div>
              )}

              {idx < total - 1 ? (
                <div
                  aria-hidden="true"
                  className={[
                    'mt-[21px] h-[2px] flex-1 rounded-full',
                    isCompleted ? 'bg-[var(--primary)]' : 'bg-[var(--slate-200)]',
                  ].join(' ')}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export type TimelineItemState = 'completed' | 'active' | 'future' | 'error';

export interface TimelineItem {
  id: string;
  title: string;
  timestamp?: string;
  actor?: string;
  description?: React.ReactNode;
  state: TimelineItemState;
  badge?: React.ReactNode;
}

export interface TimelineProps {
  items: TimelineItem[];
  ariaLabel?: string;
  className?: string;
}

function TimelineMarker({ state }: { state: TimelineItemState }) {
  if (state === 'completed') {
    return (
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--success-bg)] text-[var(--success-fg)] ring-1 ring-[var(--success-border)]/40"
        aria-hidden="true"
      >
        <Check className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (state === 'active') {
    return (
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--info-bg)] text-[var(--info-fg)] ring-1 ring-[var(--info-border)]/45"
        aria-hidden="true"
      >
        <Clock className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (state === 'error') {
    return (
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--danger-bg)] text-[var(--danger-fg)] ring-1 ring-[var(--danger-border)]/45"
        aria-hidden="true"
      >
        <AlertCircle className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <span
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--neutral-bg)] text-[var(--neutral-fg)] ring-1 ring-[var(--neutral-border)]/35"
      aria-hidden="true"
    >
      <Circle className="h-3 w-3" />
    </span>
  );
}

export function Timeline({
  items,
  ariaLabel = 'Riwayat tahapan',
  className = '',
}: TimelineProps) {
  return (
    <ol
      aria-label={ariaLabel}
      className={['m-0 list-none space-y-0 p-0', className].filter(Boolean).join(' ')}
    >
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <li key={item.id} className="relative flex gap-3 pb-5 last:pb-0">
            <div className="flex flex-col items-center">
              <TimelineMarker state={item.state} />
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className="mt-1 w-[2px] flex-1 bg-[var(--border-subtle)]"
                />
              ) : null}
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="m-0 text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]">
                  {item.title}
                </p>
                {item.badge}
              </div>
              {item.timestamp || item.actor ? (
                <p className="tabular mt-0.5 text-[13px] leading-[20px] text-[var(--text-secondary)]">
                  {[item.timestamp, item.actor].filter(Boolean).join(' · ')}
                </p>
              ) : null}
              {item.description ? (
                <div className="mt-1.5 text-[14px] leading-[22px] text-[var(--text-primary)]">
                  {item.description}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
