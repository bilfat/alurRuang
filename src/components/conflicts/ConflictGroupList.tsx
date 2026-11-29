'use client';

// PRD Ref: L10, F10, B08; Design Ref: §8.3, §12.4, §12.5
// Shared conflict groups list for LOGAS/ASUS (L10) and Kemahasiswaan Fakultas (F10).
// Supports building/faculty, room, WIB date, conflict_state, offer status, actionable-only
// toggle, single centralized search debounce, MobileFilterDrawer, URL-synced filters,
// ?from= preservation, and strict LOGAS pre-stage-2 aggregate anonymity.

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowUpRight,
  CalendarX2,
  Lock,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatWibDateTime,
  formatWibInterval,
} from '@/lib/ui/date-time';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import {
  Button,
  Checkbox,
  ConflictBadge,
  DataTable,
  FilterChip,
  SearchInput,
  Select,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type {
  AlternativeOffer,
  Building,
  ConflictGroup,
  Room,
} from '@/types/domain';

export interface ConflictGroupListProps {
  roleMode: 'logas' | 'faculty';
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  detailBasePath: string;
}

type ConflictStateFilter = '' | 'POTENTIAL' | 'SLOT_UNAVAILABLE';
type OfferFilter = '' | 'HAS_OPEN' | 'NO_OPEN' | 'ACCEPTED';

interface ConflictFiltersState {
  search: string;
  buildingId: string;
  facultyId: string;
  roomId: string;
  date: string;
  conflictState: ConflictStateFilter;
  offerFilter: OfferFilter;
  actionableOnly: boolean;
}

interface EnrichedConflictGroup {
  group: ConflictGroup;
  openOfferCount: number;
  acceptedOfferCount: number;
  totalOfferCount: number;
}

function parseInitialFilters(
  params: URLSearchParams,
  scopeBuildingId?: string,
  scopeFacultyId?: string,
): ConflictFiltersState {
  const rawState = params.get('state');
  const conflictState: ConflictStateFilter =
    rawState === 'POTENTIAL' || rawState === 'SLOT_UNAVAILABLE' ? rawState : '';

  const rawOffer = params.get('offer');
  const offerFilter: OfferFilter =
    rawOffer === 'HAS_OPEN' ||
    rawOffer === 'NO_OPEN' ||
    rawOffer === 'ACCEPTED'
      ? rawOffer
      : '';

  return {
    search: params.get('q') ?? '',
    buildingId: scopeBuildingId || params.get('building') || '',
    facultyId: scopeFacultyId || params.get('faculty') || '',
    roomId: params.get('room') ?? '',
    date: params.get('date') ?? '',
    conflictState,
    offerFilter,
    actionableOnly: params.get('actionable') === '1',
  };
}

function serializeFilters(
  filters: ConflictFiltersState,
  scopeBuildingId?: string,
  scopeFacultyId?: string,
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set('q', filters.search.trim());
  if (!scopeBuildingId && filters.buildingId) {
    params.set('building', filters.buildingId);
  }
  if (!scopeFacultyId && filters.facultyId) {
    params.set('faculty', filters.facultyId);
  }
  if (filters.roomId) params.set('room', filters.roomId);
  if (filters.date) params.set('date', filters.date);
  if (filters.conflictState) params.set('state', filters.conflictState);
  if (filters.offerFilter) params.set('offer', filters.offerFilter);
  if (filters.actionableOnly) params.set('actionable', '1');
  return params;
}

const CONFLICT_STATE_OPTIONS = [
  { value: '', label: 'Semua Status Konflik' },
  { value: 'POTENTIAL', label: 'Ada permintaan bersaing' },
  { value: 'SLOT_UNAVAILABLE', label: 'Slot asal tidak tersedia' },
];

const OFFER_FILTER_OPTIONS = [
  { value: '', label: 'Semua Status Penawaran' },
  { value: 'HAS_OPEN', label: 'Ada penawaran aktif' },
  { value: 'NO_OPEN', label: 'Belum ada penawaran aktif' },
  { value: 'ACCEPTED', label: 'Ada alternatif dipilih pemohon' },
];

export function ConflictGroupList({
  roleMode,
  scopeBuildingId,
  scopeFacultyId,
  detailBasePath,
}: ConflictGroupListProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [filters, setFilters] = React.useState<ConflictFiltersState>(() =>
    parseInitialFilters(searchParams, scopeBuildingId, scopeFacultyId),
  );
  const [searchInput, setSearchInput] = React.useState(filters.search);
  const [mobileFilterOpen, setMobileFilterOpen] = React.useState(false);
  const [draftFilters, setDraftFilters] =
    React.useState<ConflictFiltersState>(filters);

  // Sync external topbar scope changes cleanly
  const prevScopeBldRef = React.useRef(scopeBuildingId);
  React.useEffect(() => {
    if (prevScopeBldRef.current === scopeBuildingId) return;
    prevScopeBldRef.current = scopeBuildingId;
    setFilters((prev) => ({
      ...prev,
      buildingId: scopeBuildingId || '',
      roomId: '',
    }));
  }, [scopeBuildingId]);

  const prevScopeFacRef = React.useRef(scopeFacultyId);
  React.useEffect(() => {
    if (prevScopeFacRef.current === scopeFacultyId) return;
    prevScopeFacRef.current = scopeFacultyId;
    setFilters((prev) => ({
      ...prev,
      facultyId: scopeFacultyId || '',
      roomId: '',
    }));
  }, [scopeFacultyId]);

  // Single centralized debounce (SearchInputs pass debounceMs={0})
  React.useEffect(() => {
    if (searchInput === filters.search) return;
    const timer = window.setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput ? prev : { ...prev, search: searchInput },
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.search]);

  const serializedParams = React.useMemo(
    () => serializeFilters(filters, scopeBuildingId, scopeFacultyId),
    [filters, scopeBuildingId, scopeFacultyId],
  );
  const serializedQuery = serializedParams.toString();
  const lastQueryRef = React.useRef(searchParams.toString());

  React.useEffect(() => {
    if (serializedQuery !== lastQueryRef.current) {
      lastQueryRef.current = serializedQuery;
      router.replace(
        serializedQuery ? `${pathname}?${serializedQuery}` : pathname,
        { scroll: false },
      );
    }
  }, [serializedQuery, pathname, router]);

  const [items, setItems] = React.useState<EnrichedConflictGroup[]>([]);
  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refetching, setRefetching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const hasLoadedRef = React.useRef(false);

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const loadConflicts = React.useCallback(async () => {
    if (hasLoadedRef.current) {
      setRefetching(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [conflictRes, bldRes, roomRes] = await Promise.all([
        api.admin.listConflicts({
          building_id: scopeBuildingId || undefined,
          unit_id: scopeFacultyId || undefined,
        }),
        api.admin.listBuildings({
          unit_id: scopeFacultyId || undefined,
          status: 'all',
        }),
        api.admin.listRooms({
          building_id: scopeBuildingId || undefined,
          unit_id: scopeFacultyId || undefined,
          status: 'all',
        }),
      ]);

      const detailResults = await Promise.allSettled(
        conflictRes.items.map((g) => api.admin.getConflict(g.id)),
      );

      const enriched: EnrichedConflictGroup[] = conflictRes.items.map(
        (group, idx) => {
          const settled = detailResults[idx];
          const offers: AlternativeOffer[] =
            settled && settled.status === 'fulfilled' ? settled.value.offers : [];
          return {
            group,
            openOfferCount: offers.filter((o) => o.status === 'OPEN').length,
            acceptedOfferCount: offers.filter((o) => o.status === 'ACCEPTED')
              .length,
            totalOfferCount: offers.length,
          };
        },
      );

      setItems(enriched);
      setBuildings(bldRes.items);
      setRooms(roomRes.items);
      hasLoadedRef.current = true;
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Daftar konflik jadwal tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
      setRefetching(false);
    }
  }, [scopeBuildingId, scopeFacultyId]);

  React.useEffect(() => {
    void loadConflicts();
  }, [loadConflicts, refreshTick]);

  // Faculty unit options derived from scoped buildings
  const facultyOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const b of buildings) {
      if (b.owner_unit_id && b.owner_unit_name) {
        map.set(b.owner_unit_id, b.owner_unit_name);
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({
      value,
      label,
    }));
  }, [buildings]);

  const visibleRooms = React.useMemo(() => {
    return rooms.filter((r) => {
      if (filters.buildingId && r.building_id !== filters.buildingId) {
        return false;
      }
      if (filters.facultyId && r.owner_unit_id !== filters.facultyId) {
        return false;
      }
      return true;
    });
  }, [rooms, filters.buildingId, filters.facultyId]);

  const draftVisibleRooms = React.useMemo(() => {
    return rooms.filter((r) => {
      if (draftFilters.buildingId && r.building_id !== draftFilters.buildingId) {
        return false;
      }
      if (draftFilters.facultyId && r.owner_unit_id !== draftFilters.facultyId) {
        return false;
      }
      return true;
    });
  }, [rooms, draftFilters.buildingId, draftFilters.facultyId]);

  const filteredItems = React.useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return items
      .filter((entry) => {
        const g = entry.group;
        if (filters.buildingId && g.building_id !== filters.buildingId) {
          return false;
        }
        if (filters.facultyId && g.owner_unit_id !== filters.facultyId) {
          return false;
        }
        if (filters.roomId && g.room_id !== filters.roomId) return false;
        if (filters.date) {
          const wibDate = extractWibDateAndTime(g.window_start_iso)?.date;
          if (wibDate !== filters.date) return false;
        }
        if (filters.conflictState && g.conflict_state !== filters.conflictState) {
          return false;
        }
        if (filters.offerFilter === 'HAS_OPEN' && entry.openOfferCount === 0) {
          return false;
        }
        if (filters.offerFilter === 'NO_OPEN' && entry.openOfferCount > 0) {
          return false;
        }
        if (
          filters.offerFilter === 'ACCEPTED' &&
          entry.acceptedOfferCount === 0
        ) {
          return false;
        }
        if (filters.actionableOnly && g.actionable_count === 0) {
          return false;
        }
        if (q) {
          const hay = `${g.room_name} ${g.building_name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          Date.parse(b.group.updated_at) - Date.parse(a.group.updated_at),
      );
  }, [items, filters]);

  const activeFilterChips = React.useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> =
      [];

    if (filters.search.trim()) {
      chips.push({
        key: 'q',
        label: `Cari: "${filters.search.trim()}"`,
        onRemove: () => {
          setSearchInput('');
          setFilters((prev) => ({ ...prev, search: '' }));
        },
      });
    }
    if (!scopeBuildingId && filters.buildingId) {
      const b = buildings.find((item) => item.id === filters.buildingId);
      chips.push({
        key: 'building',
        label: `Gedung: ${b?.name ?? filters.buildingId}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, buildingId: '', roomId: '' })),
      });
    }
    if (!scopeFacultyId && filters.facultyId) {
      const f = facultyOptions.find((item) => item.value === filters.facultyId);
      chips.push({
        key: 'faculty',
        label: `Fakultas: ${f?.label ?? filters.facultyId}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, facultyId: '', roomId: '' })),
      });
    }
    if (filters.roomId) {
      const r = rooms.find((item) => item.id === filters.roomId);
      chips.push({
        key: 'room',
        label: `Ruangan: ${r?.name ?? filters.roomId}`,
        onRemove: () => setFilters((prev) => ({ ...prev, roomId: '' })),
      });
    }
    if (filters.date) {
      chips.push({
        key: 'date',
        label: `Tanggal: ${filters.date}`,
        onRemove: () => setFilters((prev) => ({ ...prev, date: '' })),
      });
    }
    if (filters.conflictState) {
      const label =
        filters.conflictState === 'SLOT_UNAVAILABLE'
          ? 'Slot asal tidak tersedia'
          : 'Ada permintaan bersaing';
      chips.push({
        key: 'state',
        label: `Status: ${label}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, conflictState: '' })),
      });
    }
    if (filters.offerFilter) {
      const opt = OFFER_FILTER_OPTIONS.find(
        (o) => o.value === filters.offerFilter,
      );
      chips.push({
        key: 'offer',
        label: `Penawaran: ${opt?.label ?? filters.offerFilter}`,
        onRemove: () => setFilters((prev) => ({ ...prev, offerFilter: '' })),
      });
    }
    if (filters.actionableOnly) {
      chips.push({
        key: 'actionable',
        label: 'Hanya yang dapat ditindak',
        onRemove: () =>
          setFilters((prev) => ({ ...prev, actionableOnly: false })),
      });
    }
    return chips;
  }, [
    filters,
    scopeBuildingId,
    scopeFacultyId,
    buildings,
    facultyOptions,
    rooms,
  ]);

  const resetAllFilters = () => {
    setSearchInput('');
    const cleared: ConflictFiltersState = {
      search: '',
      buildingId: scopeBuildingId || '',
      facultyId: scopeFacultyId || '',
      roomId: '',
      date: '',
      conflictState: '',
      offerFilter: '',
      actionableOnly: false,
    };
    setFilters(cleared);
    setDraftFilters(cleared);
  };

  const buildDetailHref = (conflictId: string) => {
    const currentUrl = serializedQuery
      ? `${pathname}?${serializedQuery}`
      : pathname;
    return `${detailBasePath}/${conflictId}?from=${encodeURIComponent(currentUrl)}`;
  };

  const columns: DataTableColumn<EnrichedConflictGroup>[] = [
    {
      id: 'room',
      header: 'Ruangan & Gedung',
      accessor: (entry) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-semibold text-[var(--text-primary)]">
            {entry.group.room_name}
          </p>
          <p className="text-[12px] text-[var(--text-secondary)]">
            {entry.group.building_name}
          </p>
        </div>
      ),
    },
    {
      id: 'interval',
      header: 'Rentang Waktu (WIB)',
      numeric: true,
      accessor: (entry) => (
        <span className="tabular whitespace-nowrap text-[13px] font-medium text-[var(--text-primary)]">
          {formatWibInterval(
            entry.group.window_start_iso,
            entry.group.window_end_iso,
          )}
        </span>
      ),
    },
    {
      id: 'state',
      header: 'Status Konflik',
      accessor: (entry) => (
        <div className="flex flex-col items-start gap-1">
          <ConflictBadge state={entry.group.conflict_state} />
          {entry.group.fixed_occupancy.length > 0 ? (
            <ToneBadge
              tone="unavailable"
              icon="Info"
              label={`${entry.group.fixed_occupancy.length} slot terkunci`}
            />
          ) : (
            <ToneBadge
              tone="neutral"
              icon="Circle"
              label="Belum ada slot terkunci"
            />
          )}
        </div>
      ),
    },
    {
      id: 'counts',
      header: 'Permintaan',
      numeric: true,
      accessor: (entry) => {
        const g = entry.group;
        return (
          <div className="space-y-1 text-left md:text-right">
            <p className="tabular text-[13px] font-semibold text-[var(--text-primary)]">
              {g.total_pending_count} bersaing
            </p>
            {g.actionable_count > 0 ? (
              <p className="tabular text-[12px] text-[var(--text-secondary)]">
                {g.actionable_count} dapat ditindak
                {g.pre_submit_aggregate_count > 0
                  ? ` · ${g.pre_submit_aggregate_count} pra-tahap gedung (anonim)`
                  : ''}
              </p>
            ) : (
              <div className="inline-flex items-center gap-1 rounded-full bg-[var(--neutral-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--neutral-fg)]">
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  Hanya baca · {g.pre_submit_aggregate_count} pra-tahap gedung
                  (anonim)
                </span>
              </div>
            )}
          </div>
        );
      },
    },
    {
      id: 'offers',
      header: 'Penawaran Alternatif',
      accessor: (entry) => {
        if (entry.openOfferCount > 0) {
          return (
            <ToneBadge
              tone="offer"
              icon="CalendarPlus"
              label={`${entry.openOfferCount} penawaran aktif`}
            />
          );
        }
        if (entry.acceptedOfferCount > 0) {
          return (
            <ToneBadge
              tone="info"
              icon="Check"
              label={`${entry.acceptedOfferCount} dipilih pemohon`}
            />
          );
        }
        if (entry.totalOfferCount > 0) {
          return (
            <ToneBadge
              tone="neutral"
              icon="Clock"
              label={`${entry.totalOfferCount} riwayat penawaran`}
            />
          );
        }
        return (
          <span className="text-[13px] text-[var(--text-secondary)]">
            Belum ada penawaran
          </span>
        );
      },
    },
    {
      id: 'updated',
      header: 'Diperbarui',
      numeric: true,
      accessor: (entry) => (
        <span className="tabular text-[12px] text-[var(--text-secondary)]">
          {formatWibDateTime(entry.group.updated_at)}
        </span>
      ),
    },
    {
      id: 'action',
      header: 'Aksi',
      align: 'right',
      accessor: (entry) => (
        <Link
          href={buildDetailHref(entry.group.id)}
          className="btn btn-secondary min-h-[44px] px-3 py-1.5 text-[13px] md:min-h-[36px]"
        >
          <span>
            {entry.group.actionable_count > 0
              ? 'Buka Workspace'
              : 'Lihat Ringkasan'}
          </span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const isFirstEmpty = items.length === 0;
  const activeDrawerCount = activeFilterChips.length;

  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-1">
        <h1 className="page-title text-[var(--text-primary)]">
          {roleMode === 'faculty'
            ? 'Konflik Jadwal Fakultas'
            : 'Konflik Jadwal'}
        </h1>
        <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
          {roleMode === 'faculty'
            ? 'Kelompokkan jadwal ruangan fakultas yang saling bersaing atau terhalang jadwal tetap untuk menjalankan optimasi dan mengirim penawaran alternatif.'
            : 'Kelompokkan jadwal fasilitas umum dalam gedung penugasan Anda yang saling bersaing atau terhalang jadwal tetap. Permintaan pra-tahap gedung ditampilkan hanya sebagai hitungan agregat anonim.'}
        </p>
      </div>

      <DataTable
        caption="Daftar kelompok konflik jadwal"
        columns={columns}
        rows={filteredItems}
        getRowId={(row) => row.group.id}
        loading={loading}
        refetching={refetching}
        error={error}
        onRetry={() => void loadConflicts()}
        emptyTitle={
          isFirstEmpty
            ? 'Tidak ada konflik jadwal aktif saat ini'
            : 'Tidak ada konflik jadwal sesuai filter'
        }
        emptyDescription={
          isFirstEmpty
            ? 'Seluruh permintaan peminjaman aktif dalam cakupan Anda saat ini tidak saling bertabrakan dengan permintaan lain atau jadwal tetap.'
            : 'Coba ubah atau atur ulang kriteria pencarian dan filter di atas.'
        }
        emptyAction={
          !isFirstEmpty ? (
            <Button
              variant="secondary"
              leadingIcon={<RotateCcw className="h-4 w-4" />}
              onClick={resetAllFilters}
            >
              Reset Filter
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <SearchInput
                label="Cari ruangan atau gedung"
                value={searchInput}
                onValueChange={setSearchInput}
                debounceMs={0}
                placeholder="Nama ruangan atau gedung…"
                containerClassName="min-w-[220px] flex-1"
              />

              {/* Desktop inline filters */}
              <div className="hidden flex-wrap items-end gap-3 md:flex">
                {roleMode === 'logas' && !scopeBuildingId ? (
                  <Select
                    label="Gedung"
                    value={filters.buildingId}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        buildingId: e.target.value,
                        roomId: '',
                      }))
                    }
                    options={[
                      { value: '', label: 'Semua Gedung' },
                      ...buildings.map((b) => ({
                        value: b.id,
                        label: b.name,
                      })),
                    ]}
                    containerClassName="w-[190px]"
                  />
                ) : null}

                {roleMode === 'faculty' &&
                !scopeFacultyId &&
                facultyOptions.length > 1 ? (
                  <Select
                    label="Fakultas"
                    value={filters.facultyId}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        facultyId: e.target.value,
                        roomId: '',
                      }))
                    }
                    options={[
                      { value: '', label: 'Semua Fakultas' },
                      ...facultyOptions,
                    ]}
                    containerClassName="w-[190px]"
                  />
                ) : null}

                <Select
                  label="Ruangan"
                  value={filters.roomId}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      roomId: e.target.value,
                    }))
                  }
                  options={[
                    { value: '', label: 'Semua Ruangan' },
                    ...visibleRooms.map((r) => ({
                      value: r.id,
                      label: `${r.code} · ${r.name}`,
                    })),
                  ]}
                  containerClassName="w-[200px]"
                />

                <div className="flex min-w-0 flex-col gap-1.5">
                  <label
                    htmlFor="conflict-filter-date"
                    className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
                  >
                    Tanggal (WIB)
                  </label>
                  <input
                    id="conflict-filter-date"
                    type="date"
                    value={filters.date}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        date: e.target.value,
                      }))
                    }
                    className="field tabular w-[160px] text-[16px] md:text-[14px]"
                  />
                </div>

                <Select
                  label="Status Konflik"
                  value={filters.conflictState}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      conflictState: e.target.value as ConflictStateFilter,
                    }))
                  }
                  options={CONFLICT_STATE_OPTIONS}
                  containerClassName="w-[195px]"
                />

                <Select
                  label="Status Penawaran"
                  value={filters.offerFilter}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      offerFilter: e.target.value as OfferFilter,
                    }))
                  }
                  options={OFFER_FILTER_OPTIONS}
                  containerClassName="w-[205px]"
                />
              </div>

              {/* Mobile filter trigger */}
              <div className="flex items-center gap-2 md:hidden">
                <Button
                  variant="secondary"
                  leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
                  onClick={() => {
                    setDraftFilters(filters);
                    setMobileFilterOpen(true);
                  }}
                >
                  <span>Filter</span>
                  {activeDrawerCount > 0 ? (
                    <span className="tabular ml-1 rounded-full bg-[var(--brand-50)] px-2 py-0.5 text-[12px] font-semibold text-[var(--brand-800)]">
                      {activeDrawerCount}
                    </span>
                  ) : null}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Checkbox
                label="Hanya tampilkan kelompok konflik yang dapat ditindak"
                checked={filters.actionableOnly}
                onCheckedChange={(val) =>
                  setFilters((prev) => ({
                    ...prev,
                    actionableOnly: val === true,
                  }))
                }
              />

              {activeFilterChips.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  {activeFilterChips.map((chip) => (
                    <FilterChip
                      key={chip.key}
                      label={chip.label}
                      onRemove={chip.onRemove}
                    />
                  ))}
                  <Button variant="ghost" size="sm" onClick={resetAllFilters}>
                    Reset Semua
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        }
        renderMobileCard={(entry) => {
          const g = entry.group;
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)]">
                    {g.room_name}
                  </p>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    {g.building_name}
                  </p>
                </div>
                <ConflictBadge state={g.conflict_state} />
              </div>

              <p className="tabular text-[13px] font-medium text-[var(--text-primary)]">
                {formatWibInterval(g.window_start_iso, g.window_end_iso)}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <ToneBadge
                  tone="neutral"
                  icon="Clock"
                  label={`${g.total_pending_count} bersaing · ${g.actionable_count} dapat ditindak`}
                />
                {g.fixed_occupancy.length > 0 ? (
                  <ToneBadge
                    tone="unavailable"
                    icon="Info"
                    label={`${g.fixed_occupancy.length} slot terkunci`}
                  />
                ) : null}
                {entry.openOfferCount > 0 ? (
                  <ToneBadge
                    tone="offer"
                    icon="CalendarPlus"
                    label={`${entry.openOfferCount} penawaran aktif`}
                  />
                ) : null}
              </div>

              {g.actionable_count === 0 && g.pre_submit_aggregate_count > 0 ? (
                <p className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Hanya baca · {g.pre_submit_aggregate_count} pengajuan
                    pra-tahap gedung (anonim)
                  </span>
                </p>
              ) : null}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="tabular text-[12px] text-[var(--text-secondary)]">
                  {formatWibDateTime(g.updated_at)}
                </span>
                <Link
                  href={buildDetailHref(g.id)}
                  className="btn btn-secondary min-h-[44px] px-3.5 text-[13px]"
                >
                  <span>
                    {g.actionable_count > 0
                      ? 'Buka Workspace'
                      : 'Lihat Ringkasan'}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          );
        }}
      />

      <MobileFilterDrawer
        open={mobileFilterOpen}
        onOpenChange={setMobileFilterOpen}
        title="Filter Konflik Jadwal"
        activeCount={activeDrawerCount}
        onApply={() => setFilters(draftFilters)}
        onReset={resetAllFilters}
        onCancel={() => setDraftFilters(filters)}
      >
        {roleMode === 'logas' && !scopeBuildingId ? (
          <Select
            label="Gedung"
            value={draftFilters.buildingId}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                buildingId: e.target.value,
                roomId: '',
              }))
            }
            options={[
              { value: '', label: 'Semua Gedung' },
              ...buildings.map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
        ) : null}

        {roleMode === 'faculty' &&
        !scopeFacultyId &&
        facultyOptions.length > 1 ? (
          <Select
            label="Fakultas"
            value={draftFilters.facultyId}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                facultyId: e.target.value,
                roomId: '',
              }))
            }
            options={[
              { value: '', label: 'Semua Fakultas' },
              ...facultyOptions,
            ]}
          />
        ) : null}

        <Select
          label="Ruangan"
          value={draftFilters.roomId}
          onChange={(e) =>
            setDraftFilters((prev) => ({ ...prev, roomId: e.target.value }))
          }
          options={[
            { value: '', label: 'Semua Ruangan' },
            ...draftVisibleRooms.map((r) => ({
              value: r.id,
              label: `${r.code} · ${r.name}`,
            })),
          ]}
        />

        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor="mobile-conflict-date"
            className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
          >
            Tanggal (WIB)
          </label>
          <input
            id="mobile-conflict-date"
            type="date"
            value={draftFilters.date}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, date: e.target.value }))
            }
            className="field tabular text-[16px]"
          />
        </div>

        <Select
          label="Status Konflik"
          value={draftFilters.conflictState}
          onChange={(e) =>
            setDraftFilters((prev) => ({
              ...prev,
              conflictState: e.target.value as ConflictStateFilter,
            }))
          }
          options={CONFLICT_STATE_OPTIONS}
        />

        <Select
          label="Status Penawaran"
          value={draftFilters.offerFilter}
          onChange={(e) =>
            setDraftFilters((prev) => ({
              ...prev,
              offerFilter: e.target.value as OfferFilter,
            }))
          }
          options={OFFER_FILTER_OPTIONS}
        />

        <Checkbox
          label="Hanya yang dapat ditindak"
          checked={draftFilters.actionableOnly}
          onCheckedChange={(val) =>
            setDraftFilters((prev) => ({
              ...prev,
              actionableOnly: val === true,
            }))
          }
        />
      </MobileFilterDrawer>

      {!loading && items.length > 0 && (
        <div className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
          <CalendarX2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="tabular">
            Menampilkan {filteredItems.length} dari {items.length} kelompok
            konflik aktif.
          </span>
        </div>
      )}
    </div>
  );
}
