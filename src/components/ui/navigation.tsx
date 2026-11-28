'use client';

// Navigation primitives: Tabs, FilterChip, Breadcrumb.
// Design Ref: §7.2, §8.1, §8.2

import * as React from 'react';
import Link from 'next/link';
import * as RadixTabs from '@radix-ui/react-tabs';
import { ChevronRight, X } from 'lucide-react';

export interface TabItem {
  value: string;
  label: string;
  count?: number;
  disabled?: boolean;
  content?: React.ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onValueChange: (nextValue: string) => void;
  ariaLabel?: string;
  className?: string;
}

export function Tabs({
  items,
  value,
  onValueChange,
  ariaLabel = 'Tab konten',
  className = '',
}: TabsProps) {
  const hasContent = items.some((item) => item.content !== undefined);

  return (
    <RadixTabs.Root
      value={value}
      onValueChange={onValueChange}
      className={['min-w-0', className].filter(Boolean).join(' ')}
    >
      <RadixTabs.List
        aria-label={ariaLabel}
        className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border-subtle)]"
      >
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.value}
            value={item.value}
            disabled={item.disabled}
            className="relative inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 border-b-2 border-transparent px-3.5 py-2.5 text-[14px] leading-[20px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] data-[state=active]:border-[var(--primary)] data-[state=active]:font-semibold data-[state=active]:text-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' ? (
              <span className="tabular rounded-full bg-[var(--slate-100)] px-2 py-0.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                {item.count}
              </span>
            ) : null}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>

      {hasContent
        ? items.map((item) => (
            <RadixTabs.Content
              key={item.value}
              value={item.value}
              className="pt-4 focus-visible:outline-none"
            >
              {item.content}
            </RadixTabs.Content>
          ))
        : null}
    </RadixTabs.Root>
  );
}

export interface FilterChipProps {
  label: string;
  onRemove?: () => void;
  removeLabel?: string;
  className?: string;
}

export function FilterChip({
  label,
  onRemove,
  removeLabel,
  className = '',
}: FilterChipProps) {
  return (
    <span
      className={[
        'inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[var(--primary)]/30 bg-[var(--surface-selected)] py-0.5 pr-0.5 pl-3 text-[13px] leading-[18px] font-medium text-[var(--brand-800)] md:min-h-[34px] md:gap-1.5 md:py-1 md:pr-1.5',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span>{label}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel ?? `Hapus filter ${label}`}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--brand-800)] hover:bg-[var(--brand-100)] md:h-7 md:min-h-0 md:w-7 md:min-w-0"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </span>
  );
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  onNavigate?: (href: string) => void;
  className?: string;
}

export function Breadcrumb({
  items,
  onNavigate,
  className = '',
}: BreadcrumbProps) {
  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Jalur navigasi"
      className={['min-w-0', className].filter(Boolean).join(' ')}
    >
      <ol className="m-0 flex flex-wrap items-center gap-1.5 p-0 text-[13px] leading-[20px] text-[var(--text-secondary)]">
        {items.map((item, idx) => {
          const isCurrent = idx === items.length - 1;
          return (
            <li
              key={`${item.label}-${idx}`}
              className="inline-flex min-w-0 items-center gap-1.5"
            >
              {idx > 0 ? (
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
              ) : null}
              {isCurrent || !item.href ? (
                <span
                  aria-current={isCurrent ? 'page' : undefined}
                  title={item.label}
                  className="max-w-[240px] truncate font-semibold text-[var(--text-primary)]"
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  href={item.href}
                  title={item.label}
                  onClick={
                    onNavigate
                      ? (event) => {
                          if (
                            event.defaultPrevented ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey ||
                            event.button !== 0
                          ) {
                            return;
                          }
                          event.preventDefault();
                          onNavigate(item.href!);
                        }
                      : undefined
                  }
                  className="max-w-[200px] truncate text-[var(--text-secondary)] no-underline hover:text-[var(--primary)] hover:underline"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
