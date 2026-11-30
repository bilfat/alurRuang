'use client';

// PRD Ref: S06, M37; Design Ref: §8.3, §10, §12.6
// Strictly read-only, redacted Audit Log Viewer:
// filters date (WIB), actor/search, role, unit, action type, outcome;
// dense readable table with horizontal scroll container on mobile + visible first column;
// row click opens M37 (AuditDetailModal).

import * as React from 'react';
import { Eye, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { api, fetchAllPages, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatWibDateTime,
} from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import {
  AlertBanner,
  Button,
  EmptyState,
  ErrorState,
  FilterChip,
  Pagination,
  RoleBadge,
  SearchInput,
  Select,
  Skeleton,
  TextInput,
  ToneBadge,
} from '@/components/ui';
import type { AuditLogEntry, RoleCode, Unit } from '@/types/domain';

const ROLE_OPTIONS = [
  { value: '', label: 'Semua Peran' },
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
  { value: 'DITMAWA', label: 'Admin Ditmawa' },
  { value: 'LOGAS', label: 'Admin LOGAS/ASUS' },
  { value: 'FACULTY', label: 'Admin Fakultas' },
  { value: 'PUBLIC', label: 'Pemohon' },
];

const OUTCOME_OPTIONS = [
  { value: '', label: 'Semua Hasil' },
  { value: 'SUCCESS', label: 'Berhasil' },
  { value: 'DENIED', label: 'Ditolak' },
  { value: 'CONFLICT', label: 'Konflik' },
  { value: 'ERROR', label: 'Galat' },
];

const OUTCOME_BADGE: Record<
  AuditLogEntry['outcome'],
  { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' }
> = {
  SUCCESS: { label: 'Berhasil', tone: 'success' },
  DENIED: { label: 'Ditolak', tone: 'danger' },
  CONFLICT: { label: 'Konflik', tone: 'warning' },
  ERROR: { label: 'Galat', tone: 'danger' },
};

export function AuditLogViewer() {
  const { openOverlay } = useOverlay();

  const [logs, setLogs] = React.useState<AuditLogEntry[]>([]);
  const [units, setUnits] = React.useState<Unit[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState('');
  const [unitFilter, setUnitFilter] = React.useState('');
  const [actionFilter, setActionFilter] = React.useState('');
  const [outcomeFilter, setOutcomeFilter] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  // Mobile drawer drafts
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [draftDateFrom, setDraftDateFrom] = React.useState('');
  const [draftDateTo, setDraftDateTo] = React.useState('');
  const [draftRole, setDraftRole] = React.useState('');
  const [draftUnit, setDraftUnit] = React.useState('');
  const [draftAction, setDraftAction] = React.useState('');
  const [draftOutcome, setDraftOutcome] = React.useState('');

  React.useEffect(() => {
    if (searchInput === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const loadLogs = React.useCallback(async () => {
    setError(null);
    try {
      const [allLogs, unitRes] = await Promise.all([
        fetchAllPages((page, page_size) =>
          api.super.listAuditLogs({ page, page_size }),
        ),
        api.super.listUnits(),
      ]);
      setLogs(allLogs);
      setUnits(unitRes.items);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Audit log sistem tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshTick]);

  const availableActions = React.useMemo(() => {
    const set = new Set(logs.map((l) => l.action));
    return Array.from(set).sort();
  }, [logs]);

  const unitMap = React.useMemo(
    () => new Map(units.map((u) => [u.id, u])),
    [units],
  );

  const filteredLogs = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return logs.filter((entry) => {
      if (roleFilter && entry.actor_role !== (roleFilter as RoleCode)) {
        return false;
      }
      if (unitFilter && entry.unit_id !== unitFilter) return false;
      if (actionFilter && entry.action !== actionFilter) return false;
      if (
        outcomeFilter &&
        entry.outcome !== (outcomeFilter as AuditLogEntry['outcome'])
      ) {
        return false;
      }
      const wibDate = extractWibDateAndTime(entry.timestamp)?.date ?? '';
      if (dateFrom && wibDate && wibDate < dateFrom) return false;
      if (dateTo && wibDate && wibDate > dateTo) return false;

      if (q) {
        const hay = [
          entry.actor_label,
          entry.action,
          entry.entity_type,
          entry.entity_ref,
          entry.correlation_id,
          entry.reason ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    logs,
    roleFilter,
    unitFilter,
    actionFilter,
    outcomeFilter,
    dateFrom,
    dateTo,
    debouncedSearch,
  ]);

  const totalItems = filteredLogs.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedLogs = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, safePage, pageSize]);

  const openAuditDetail = React.useCallback(
    async (entry: AuditLogEntry) => {
      try {
        const latest = await api.super.getAuditLog(entry.id);
        openOverlay('audit-detail', { entry: latest.data });
      } catch {
        openOverlay('audit-detail', { entry });
      }
    },
    [openOverlay],
  );

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setDateFrom('');
    setDateTo('');
    setRoleFilter('');
    setUnitFilter('');
    setActionFilter('');
    setOutcomeFilter('');
    setPage(1);
  };

  const activeChips = React.useMemo(() => {
    const chips: Array<{ id: string; label: string; onRemove: () => void }> =
      [];
    if (debouncedSearch.trim()) {
      chips.push({
        id: 'search',
        label: `Cari: "${debouncedSearch.trim()}"`,
        onRemove: () => {
          setSearchInput('');
          setDebouncedSearch('');
          setPage(1);
        },
      });
    }
    if (dateFrom) {
      chips.push({
        id: 'dateFrom',
        label: `Dari: ${dateFrom}`,
        onRemove: () => {
          setDateFrom('');
          setPage(1);
        },
      });
    }
    if (dateTo) {
      chips.push({
        id: 'dateTo',
        label: `Sampai: ${dateTo}`,
        onRemove: () => {
          setDateTo('');
          setPage(1);
        },
      });
    }
    if (roleFilter) {
      chips.push({
        id: 'role',
        label: `Peran: ${roleFilter}`,
        onRemove: () => {
          setRoleFilter('');
          setPage(1);
        },
      });
    }
    if (unitFilter) {
      chips.push({
        id: 'unit',
        label: `Unit: ${unitMap.get(unitFilter)?.code ?? unitFilter}`,
        onRemove: () => {
          setUnitFilter('');
          setPage(1);
        },
      });
    }
    if (actionFilter) {
      chips.push({
        id: 'action',
        label: `Aksi: ${actionFilter}`,
        onRemove: () => {
          setActionFilter('');
          setPage(1);
        },
      });
    }
    if (outcomeFilter) {
      chips.push({
        id: 'outcome',
        label: `Hasil: ${OUTCOME_BADGE[outcomeFilter as AuditLogEntry['outcome']]?.label ?? outcomeFilter}`,
        onRemove: () => {
          setOutcomeFilter('');
          setPage(1);
        },
      });
    }
    return chips;
  }, [
    debouncedSearch,
    dateFrom,
    dateTo,
    roleFilter,
    unitFilter,
    actionFilter,
    outcomeFilter,
    unitMap,
  ]);

  const activeFilterCount =
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0) +
    (roleFilter ? 1 : 0) +
    (unitFilter ? 1 : 0) +
    (actionFilter ? 1 : 0) +
    (outcomeFilter ? 1 : 0);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Audit Log Sistem
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Jejak aktivitas tata kelola dan operasional sistem dalam zona waktu
            WIB. Seluruh entri bersifat hanya baca dan telah tereduksi.
          </p>
        </div>

        <ToneBadge tone="neutral" icon="Info" label="Mode hanya baca" />
      </div>

      <AlertBanner
        tone="info"
        title="Redaksi data sensitif aktif"
        description="Audit log tidak menampilkan kata sandi, token aktivasi, kode akses tamu, berkas unggahan pribadi, atau catatan internal sensitif."
      />

      {/* Filter Card */}
      <div className="min-w-0 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]">
        <div className="space-y-3 border-b border-[var(--border-subtle)] p-4">
          <div className="flex flex-col gap-3 md:grid md:grid-cols-12 md:items-end">
            <div className="min-w-0 md:col-span-4">
              <SearchInput
                label="Cari aktor, entitas, atau correlation ID"
                value={searchInput}
                onValueChange={setSearchInput}
                debounceMs={0}
                placeholder="Nama aktor, referensi, aksi, atau CORR-…"
              />
            </div>

            <div className="hidden min-w-0 md:col-span-2 md:block">
              <TextInput
                label="Dari tanggal (WIB)"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="hidden min-w-0 md:col-span-2 md:block">
              <TextInput
                label="Sampai tanggal"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="hidden min-w-0 md:col-span-2 md:block">
              <Select
                label="Peran"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                options={ROLE_OPTIONS}
              />
            </div>

            <div className="hidden min-w-0 md:col-span-2 md:block">
              <Select
                label="Hasil"
                value={outcomeFilter}
                onChange={(e) => {
                  setOutcomeFilter(e.target.value);
                  setPage(1);
                }}
                options={OUTCOME_OPTIONS}
              />
            </div>

            <div className="flex items-center justify-end md:hidden">
              <Button
                variant="secondary"
                fullWidth
                leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
                onClick={() => {
                  setDraftDateFrom(dateFrom);
                  setDraftDateTo(dateTo);
                  setDraftRole(roleFilter);
                  setDraftUnit(unitFilter);
                  setDraftAction(actionFilter);
                  setDraftOutcome(outcomeFilter);
                  setDrawerOpen(true);
                }}
              >
                Filter Lanjutan
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </Button>
            </div>
          </div>

          <div className="hidden gap-3 md:grid md:grid-cols-12">
            <div className="min-w-0 md:col-span-4">
              <Select
                label="Unit terkait"
                value={unitFilter}
                onChange={(e) => {
                  setUnitFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'Semua Unit' },
                  ...units.map((u) => ({ value: u.id, label: u.name })),
                ]}
              />
            </div>
            <div className="min-w-0 md:col-span-4">
              <Select
                label="Jenis aksi"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'Semua Aksi' },
                  ...availableActions.map((act) => ({
                    value: act,
                    label: act,
                  })),
                ]}
              />
            </div>
          </div>

          {activeChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <FilterChip
                  key={chip.id}
                  label={chip.label}
                  onRemove={chip.onRemove}
                />
              ))}
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[var(--radius-sm)] px-2 text-[13px] font-medium text-[var(--primary)] hover:underline md:min-h-[36px]"
              >
                Reset semua
              </button>
            </div>
          ) : null}
        </div>

        {/* Dense readable table with horizontal scroll container on mobile + visible first column */}
        {error ? (
          <div className="p-4">
            <ErrorState description={error} onRetry={() => void loadLogs()} />
          </div>
        ) : loading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
        ) : pagedLogs.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="Tidak ada entri audit yang cocok"
              description="Sesuaikan filter atau kata kunci pencarian untuk menampilkan entri audit lainnya."
              action={
                activeChips.length > 0 ? (
                  <Button
                    variant="secondary"
                    leadingIcon={<RotateCcw className="h-4 w-4" />}
                    onClick={resetFilters}
                  >
                    Reset Filter
                  </Button>
                ) : undefined
              }
              className="border-0"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <caption className="sr-only">
                Tabel entri audit log sistem hanya baca
              </caption>
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)]">
                  <th
                    scope="col"
                    className="sticky left-0 z-10 h-11 bg-[var(--slate-50)] px-3.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Waktu (WIB)
                  </th>
                  <th
                    scope="col"
                    className="h-11 px-3.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Aktor &amp; Peran
                  </th>
                  <th
                    scope="col"
                    className="h-11 px-3.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Aksi &amp; Entitas
                  </th>
                  <th
                    scope="col"
                    className="h-11 px-3.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Unit
                  </th>
                  <th
                    scope="col"
                    className="h-11 px-3.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Hasil
                  </th>
                  <th
                    scope="col"
                    className="h-11 px-3.5 text-right text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Detail
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {pagedLogs.map((entry) => {
                  const badge = OUTCOME_BADGE[entry.outcome] ?? {
                    label: entry.outcome,
                    tone: 'neutral' as const,
                  };
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => void openAuditDetail(entry)}
                      className="group cursor-pointer transition-colors hover:bg-[var(--slate-50)]"
                    >
                      <td className="tabular sticky left-0 bg-[var(--surface)] px-3.5 py-3 text-[13px] whitespace-nowrap text-[var(--text-secondary)] transition-colors group-hover:bg-[var(--slate-50)]">
                        {formatWibDateTime(entry.timestamp)}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                            {entry.actor_label}
                          </span>
                          <RoleBadge role={entry.actor_role} compact />
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <p className="mono-ref m-0 text-[13px] font-semibold text-[var(--text-primary)]">
                          {entry.action}
                        </p>
                        <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                          {entry.entity_type} · {entry.entity_ref}
                          {entry.revision_number
                            ? ` · Versi ${entry.revision_number}`
                            : ''}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 text-[13px] text-[var(--text-secondary)]">
                        {entry.unit_name || 'Sistem'}
                      </td>
                      <td className="px-3.5 py-3">
                        <ToneBadge tone={badge.tone} label={badge.label} />
                      </td>
                      <td
                        className="px-3.5 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="ghost"
                          size="sm"
                          leadingIcon={<Eye className="h-4 w-4" />}
                          onClick={() => void openAuditDetail(entry)}
                        >
                          Detail
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalItems > 0 ? (
          <div className="border-t border-[var(--border-subtle)] px-4 py-3">
            <Pagination
              page={safePage}
              pageSize={pageSize}
              total={totalItems}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
            />
          </div>
        ) : null}
      </div>

      <MobileFilterDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Filter Audit Log"
        activeCount={activeFilterCount}
        onApply={() => {
          setDateFrom(draftDateFrom);
          setDateTo(draftDateTo);
          setRoleFilter(draftRole);
          setUnitFilter(draftUnit);
          setActionFilter(draftAction);
          setOutcomeFilter(draftOutcome);
          setPage(1);
        }}
        onReset={() => {
          setDraftDateFrom('');
          setDraftDateTo('');
          setDraftRole('');
          setDraftUnit('');
          setDraftAction('');
          setDraftOutcome('');
          resetFilters();
        }}
      >
        <TextInput
          label="Dari tanggal (WIB)"
          type="date"
          value={draftDateFrom}
          onChange={(e) => setDraftDateFrom(e.target.value)}
        />
        <TextInput
          label="Sampai tanggal (WIB)"
          type="date"
          value={draftDateTo}
          onChange={(e) => setDraftDateTo(e.target.value)}
        />
        <Select
          label="Peran"
          value={draftRole}
          onChange={(e) => setDraftRole(e.target.value)}
          options={ROLE_OPTIONS}
        />
        <Select
          label="Unit terkait"
          value={draftUnit}
          onChange={(e) => setDraftUnit(e.target.value)}
          options={[
            { value: '', label: 'Semua Unit' },
            ...units.map((u) => ({ value: u.id, label: u.name })),
          ]}
        />
        <Select
          label="Jenis aksi"
          value={draftAction}
          onChange={(e) => setDraftAction(e.target.value)}
          options={[
            { value: '', label: 'Semua Aksi' },
            ...availableActions.map((act) => ({ value: act, label: act })),
          ]}
        />
        <Select
          label="Hasil"
          value={draftOutcome}
          onChange={(e) => setDraftOutcome(e.target.value)}
          options={OUTCOME_OPTIONS}
        />
      </MobileFilterDrawer>
    </div>
  );
}
