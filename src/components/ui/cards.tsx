'use client';

// Card containers, KPI summary cards, and responsive KeyValueList.
// Design Ref: §4.1, §8.2

import * as React from 'react';
import Link from 'next/link';
import { Skeleton } from './feedback';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'sm' | 'md' | 'lg' | 'none';
  elevated?: boolean;
}

const PADDING_MAP: Record<NonNullable<CardProps['padding']>, string> = {
  none: 'p-0',
  sm: 'p-4',
  md: 'p-4 md:p-5',
  lg: 'p-5 md:p-6',
};

export function Card({
  padding = 'md',
  elevated = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={[
        'min-w-0 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]',
        elevated ? 'shadow-[var(--shadow-1)]' : '',
        PADDING_MAP[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface SectionCardProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className = '',
  bodyClassName = '',
  id,
}: SectionCardProps) {
  return (
    <section
      id={id}
      className={[
        'min-w-0 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-4 md:px-5">
        <div className="min-w-0 flex-1">
          <h2 className="heading-4 text-[var(--text-primary)]">{title}</h2>
          {description ? (
            <p className="mt-1 text-[13px] leading-[20px] text-[var(--text-secondary)]">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className={['p-4 md:p-5', bodyClassName].filter(Boolean).join(' ')}>
        {children}
      </div>
    </section>
  );
}

export interface KPICardProps {
  label: string;
  value?: number | string | null;
  caption?: string;
  icon?: React.ReactNode;
  href?: string;
  loading?: boolean;
  error?: boolean;
  className?: string;
}

export function KPICard({
  label,
  value,
  caption,
  icon,
  href,
  loading = false,
  error = false,
  className = '',
}: KPICardProps) {
  const formattedValue =
    typeof value === 'number'
      ? new Intl.NumberFormat('id-ID').format(value)
      : value ?? '—';

  const inner = (
    <div className="flex min-h-[112px] flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[13px] leading-[20px] font-medium text-[var(--text-secondary)]">
          {label}
        </span>
        {icon ? (
          <span
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--slate-100)] text-[var(--primary)]"
            aria-hidden="true"
          >
            {icon}
          </span>
        ) : null}
      </div>
      <div>
        {loading ? (
          <Skeleton className="h-9 w-20" />
        ) : error ? (
          <p className="text-[14px] font-medium text-[var(--danger-fg)]">
            Belum diketahui
          </p>
        ) : (
          <p className="tabular font-[var(--font-heading)] text-[28px] leading-[36px] font-bold tracking-[-0.025em] text-[var(--text-primary)] md:text-[32px] md:leading-[40px]">
            {formattedValue}
          </p>
        )}
        {caption ? (
          <p className="mt-1 text-[12px] leading-[18px] text-[var(--text-secondary)]">
            {caption}
          </p>
        ) : null}
      </div>
    </div>
  );

  const cardClasses = [
    'block min-w-0 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4 md:p-5 transition-colors',
    href
      ? 'hover:border-[var(--border-control)] hover:bg-[var(--surface-hover)]/40 no-underline'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (href) {
    return (
      <Link href={href} className={cardClasses}>
        {inner}
      </Link>
    );
  }

  return <div className={cardClasses}>{inner}</div>;
}

export interface KeyValueItem {
  key?: string;
  label: string;
  value: React.ReactNode;
  fullWidth?: boolean;
  monospace?: boolean;
}

export interface KeyValueListProps {
  items: KeyValueItem[];
  columns?: 1 | 2;
  className?: string;
}

export function KeyValueList({
  items,
  columns = 2,
  className = '',
}: KeyValueListProps) {
  return (
    <dl
      className={[
        'grid grid-cols-1 gap-x-6 gap-y-3',
        columns === 2 ? 'md:grid-cols-2' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {items.map((item, idx) => (
        <div
          key={item.key ?? `${item.label}-${idx}`}
          className={[
            'min-w-0 space-y-1',
            item.fullWidth && columns === 2 ? 'md:col-span-2' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <dt className="text-[13px] leading-[20px] font-medium text-[var(--text-secondary)]">
            {item.label}
          </dt>
          <dd
            className={[
              'm-0 break-words text-[14px] leading-[22px] text-[var(--text-primary)]',
              item.monospace ? 'mono-ref' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {item.value === null || item.value === undefined || item.value === ''
              ? '—'
              : item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
