'use client';

// Responsive DataTable (desktop semantic table + <768px stacked card list) and Pagination.
// Design Ref: §8.3, §17

import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Button } from './button';
import { EmptyState, ErrorState, Skeleton } from './feedback';

export type SortDirection = 'asc' | 'desc';

export interface DataTableColumn<T> {
  id: string;
  header: string;
  accessor: (row: T) => React.ReactNode;
  align?: 'left' | 'right';
  numeric?: boolean;
  sortable?: boolean;
  hideInMobileCard?: boolean;
  mobileLabel?: string;
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableProps<T> {
  caption?: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  loading?: boolean;
  refetching?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  sortBy?: string;
  sortDirection?: SortDirection;
  onSortChange?: (columnId: string, nextDirection: SortDirection) => void;
  renderMobileCard?: (row: T) => React.ReactNode;
  toolbar?: React.ReactNode;
  footer?: React.ReactNode;
  skeletonRowCount?: number;
  className?: string;
}

export function DataTable<T>({
  caption,
  columns,
  rows,
  getRowId,
  loading = false,
  refetching = false,
  error = null,
  onRetry,
  emptyTitle = 'Belum ada data',
  emptyDescription = 'Belum ada catatan yang sesuai untuk ditampilkan saat ini.',
  emptyAction,
  sortBy,
  sortDirection = 'asc',
  onSortChange,
  renderMobileCard,
  toolbar,
  footer,
  skeletonRowCount = 5,
  className = '',
}: DataTableProps<T>) {
  const handleSortClick = (columnId: string) => {
    if (!onSortChange) return;
    const nextDirection: SortDirection =
      sortBy === columnId && sortDirection === 'asc' ? 'desc' : 'asc';
    onSortChange(columnId, nextDirection);
  };

  return (
    <div
      aria-busy={loading || refetching || undefined}
      className={[
        'min-w-0 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {toolbar ? (
        <div className="border-b border-[var(--border-subtle)] p-4">
          {toolbar}
        </div>
      ) : null}

      {refetching ? (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-[var(--border-subtle)] bg-[var(--info-bg)] px-4 py-1.5 text-[12px] font-medium text-[var(--info-fg)]"
        >
          Memperbarui data…
        </div>
      ) : null}

      {error ? (
        <div className="p-4">
          <ErrorState description={error} onRetry={onRetry} />
        </div>
      ) : loading ? (
        <div className="space-y-3 p-4" aria-label="Memuat daftar data">
          {Array.from({ length: skeletonRowCount }).map((_, idx) => (
            <Skeleton key={idx} className="h-12 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={emptyTitle}
            description={emptyDescription}
            action={emptyAction}
            className="border-0"
          />
        </div>
      ) : (
        <>
          {/* Mobile stacked card view (<768px) */}
          <div className="divide-y divide-[var(--border-subtle)] md:hidden">
            {rows.map((row) => {
              const rowId = getRowId(row);
              if (renderMobileCard) {
                return (
                  <div key={rowId} className="p-4">
                    {renderMobileCard(row)}
                  </div>
                );
              }
              return (
                <div key={rowId} className="space-y-2.5 p-4">
                  {columns
                    .filter((col) => !col.hideInMobileCard)
                    .map((col) => (
                      <div
                        key={col.id}
                        className="flex flex-wrap items-baseline justify-between gap-2"
                      >
                        <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                          {col.mobileLabel ?? col.header}
                        </span>
                        <div
                          className={[
                            'min-w-0 text-[14px] text-[var(--text-primary)]',
                            col.numeric ? 'tabular' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {col.accessor(row)}
                        </div>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>

          {/* Desktop table view (>=768px) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              {caption ? <caption className="sr-only">{caption}</caption> : null}
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)]">
                  {columns.map((col) => {
                    const isSorted = sortBy === col.id;
                    const ariaSort = col.sortable
                      ? isSorted
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                      : undefined;

                    return (
                      <th
                        key={col.id}
                        scope="col"
                        aria-sort={ariaSort}
                        className={[
                          'h-11 px-3.5 text-[12px] leading-[18px] font-semibold text-[var(--text-secondary)]',
                          col.align === 'right' ? 'text-right' : 'text-left',
                          col.headerClassName ?? '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {col.sortable && onSortChange ? (
                          <button
                            type="button"
                            onClick={() => handleSortClick(col.id)}
                            className={[
                              'inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-sm)] px-1 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                              col.align === 'right' ? 'ml-auto' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            <span>{col.header}</span>
                            {isSorted ? (
                              sortDirection === 'asc' ? (
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {rows.map((row) => (
                  <tr
                    key={getRowId(row)}
                    className="transition-colors hover:bg-[var(--slate-50)]"
                  >
                    {columns.map((col) => (
                      <td
                        key={col.id}
                        className={[
                          'min-h-[56px] px-3.5 py-3 text-[14px] leading-[22px] text-[var(--text-primary)]',
                          col.align === 'right' ? 'text-right' : 'text-left',
                          col.numeric ? 'tabular' : '',
                          col.cellClassName ?? '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {col.accessor(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {footer ? (
        <div className="border-t border-[var(--border-subtle)] px-4 py-3">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
  className = '',
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startItem = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(total, safePage * pageSize);

  return (
    <nav
      aria-label="Navigasi halaman"
      className={[
        'flex flex-wrap items-center justify-between gap-3 text-[13px] text-[var(--text-secondary)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <p className="tabular m-0">
        {total === 0
          ? 'Menampilkan 0 data'
          : `Menampilkan ${startItem}–${endItem} dari ${new Intl.NumberFormat('id-ID').format(total)}`}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        {onPageSizeChange ? (
          <label className="inline-flex items-center gap-2">
            <span>Per halaman</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="field tabular min-h-[44px] w-auto py-1 pr-7 pl-2.5 text-[16px] md:min-h-[36px] md:text-[13px]"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            disabled={safePage <= 1}
            leadingIcon={<ChevronLeft className="h-4 w-4" />}
            onClick={() => onPageChange(safePage - 1)}
          >
            Sebelumnya
          </Button>
          <span className="tabular px-2 font-medium text-[var(--text-primary)]">
            {safePage} / {totalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={safePage >= totalPages}
            trailingIcon={<ChevronRight className="h-4 w-4" />}
            onClick={() => onPageChange(safePage + 1)}
          >
            Berikutnya
          </Button>
        </div>
      </div>
    </nav>
  );
}
