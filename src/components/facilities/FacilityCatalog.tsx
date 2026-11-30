'use client';

// Public Facility Catalog with dependent filters, live WIB availability overlay,
// URL-synced non-sensitive query params, desktop inline filters, and MobileFilterDrawer.
// PRD Ref: P02, T57; Design Ref: §4.1, §8.1, §8.2, §10

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Building2,
  Calendar,
  RotateCcw,
  SearchX,
  SlidersHorizontal,
} from 'lucide-react';
import {
  api,
  fetchAllPages,
  isApiError,
  type PublicAvailabilityEntry,
  type PublicFacilityItem,
} from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  intervalsOverlap,
  isPastEndTime,
  toWibIso,
} from '@/lib/ui/date-time';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import {
  AlertBanner,
  Button,
  Checkbox,
  DateTimePicker,
  EmptyState,
  ErrorState,
  FilterChip,
  NumberInput,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  ToneBadge,
} from '@/components/ui';
import type { Building, FacilityType, OpeningHourWindow } from '@/types/domain';
import {
  FacilityCard,
  type FacilityCardSlotStatus,
} from './FacilityCard';

export type FacilitySortKey =
  | 'name_asc'
  | 'name_desc'
  | 'capacity_desc'
  | 'capacity_asc';

interface CatalogFilters {
  search: string;
  type: '' | FacilityType;
  buildingId: string;
  minCapacity: string;
  amenities: string[];
  date: string;
  startTime: string;
  endTime: string;
  sort: FacilitySortKey;
  page: number;
}

const DEFAULT_PAGE_SIZE = 9;

const SORT_OPTIONS: Array<{ value: FacilitySortKey; label: string }> = [
  { value: 'name_asc', label: 'Nama Ruangan (A–Z)' },
  { value: 'name_desc', label: 'Nama Ruangan (Z–A)' },
  { value: 'capacity_desc', label: 'Kapasitas Terbesar' },
  { value: 'capacity_asc', label: 'Kapasitas Terkecil' },
];

function getTodayWibDate(): string {
  return extractWibDateAndTime(new Date().toISOString())?.date ?? '2026-12-01';
}

function getWibDayOfWeek(dateYmd: string): OpeningHourWindow['day_of_week'] {
  const d = new Date(`${dateYmd}T12:00:00+07:00`);
  return d.getUTCDay() as OpeningHourWindow['day_of_week'];
}

function parseFiltersFromParams(params: URLSearchParams): CatalogFilters {
  const rawType = params.get('type');
  const type: '' | FacilityType =
    rawType === 'PUBLIC' || rawType === 'FACULTY' ? rawType : '';
  const rawSort = params.get('sort');
  const sort: FacilitySortKey =
    rawSort === 'name_asc' ||
    rawSort === 'name_desc' ||
    rawSort === 'capacity_desc' ||
    rawSort === 'capacity_asc'
      ? rawSort
      : 'name_asc';
  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const amenitiesParam = params.get('amenities') ?? '';
  const amenities = amenitiesParam
    ? amenitiesParam
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean)
    : [];

  return {
    search: params.get('q') ?? '',
    type,
    buildingId: params.get('building') ?? '',
    minCapacity: params.get('capacity') ?? '',
    amenities,
    date: params.get('date') ?? '',
    startTime: params.get('start') ?? '',
    endTime: params.get('end') ?? '',
    sort,
    page,
  };
}

function serializeFiltersToParams(filters: CatalogFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set('q', filters.search.trim());
  if (filters.type) params.set('type', filters.type);
  if (filters.buildingId) params.set('building', filters.buildingId);
  if (filters.minCapacity.trim()) params.set('capacity', filters.minCapacity.trim());
  if (filters.amenities.length > 0) {
    params.set('amenities', filters.amenities.join(','));
  }
  if (filters.date) params.set('date', filters.date);
  if (filters.startTime) params.set('start', filters.startTime);
  if (filters.endTime) params.set('end', filters.endTime);
  if (filters.sort !== 'name_asc') params.set('sort', filters.sort);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

function countActiveFilters(filters: CatalogFilters): number {
  let count = 0;
  if (filters.search.trim()) count += 1;
  if (filters.type) count += 1;
  if (filters.buildingId) count += 1;
  if (filters.minCapacity.trim()) count += 1;
  if (filters.amenities.length > 0) count += filters.amenities.length;
  if (filters.date) count += 1;
  return count;
}

export interface FacilityCatalogProps {
  syncUrl?: boolean;
  pageSize?: number;
}

export function FacilityCatalog({
  syncUrl = true,
  pageSize = DEFAULT_PAGE_SIZE,
}: FacilityCatalogProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [filters, setFilters] = React.useState<CatalogFilters>(() =>
    parseFiltersFromParams(new URLSearchParams(searchParams.toString())),
  );
  const [searchInputValue, setSearchInputValue] = React.useState(filters.search);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [draftFilters, setDraftFilters] = React.useState<CatalogFilters>(filters);
  const [showAdvancedDesktop, setShowAdvancedDesktop] = React.useState(
    () =>
      Boolean(
        filters.amenities.length > 0 ||
          filters.date ||
          filters.minCapacity,
      ),
  );

  // Catalog & metadata state
  const [facilities, setFacilities] = React.useState<PublicFacilityItem[]>([]);
  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [amenitiesCatalog, setAmenitiesCatalog] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Live slot availability map (only fetched when date + start + end are valid)
  const [availabilityEntries, setAvailabilityEntries] = React.useState<
    PublicAvailabilityEntry[]
  >([]);
  const [availLoading, setAvailLoading] = React.useState(false);
  const [availError, setAvailError] = React.useState<string | null>(null);

  // Live DB updates
  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  // Load buildings and public config once (and on DB refresh)
  React.useEffect(() => {
    let cancelled = false;

    Promise.all([api.public.listBuildings(), api.public.getPublicConfig()])
      .then(([bldList, cfg]) => {
        if (cancelled) return;
        setBuildings(bldList);
        setAmenitiesCatalog(cfg.amenities_catalog);
      })
      .catch(() => {
        // Non-blocking: main facility fetch handles visible ErrorState
      });

    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  // Single centralized search debounce (avoids duplicate timers from mobile + desktop inputs
  // and skips redundant page resets when filters.search already matches)
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInputValue
          ? prev
          : { ...prev, search: searchInputValue, page: 1 },
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInputValue]);

  const handleSearchInputChange = React.useCallback((nextValue: string) => {
    setSearchInputValue(nextValue);
    if (nextValue === '') {
      setFilters((prev) =>
        prev.search === '' ? prev : { ...prev, search: '', page: 1 },
      );
    }
  }, []);

  // Keep URL synced with active non-sensitive filters
  const lastSerializedRef = React.useRef<string>(searchParams.toString());
  React.useEffect(() => {
    if (!syncUrl) return;
    const nextParams = serializeFiltersToParams(filters);
    const nextQuery = nextParams.toString();
    if (nextQuery !== lastSerializedRef.current) {
      lastSerializedRef.current = nextQuery;
      const target = nextQuery ? `${pathname}?${nextQuery}` : pathname;
      router.replace(target, { scroll: false });
    }
  }, [filters, pathname, router, syncUrl]);

  // Fetch matching facilities from engine API
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    const parsedCap = filters.minCapacity.trim()
      ? Number(filters.minCapacity)
      : undefined;

    fetchAllPages((page, page_size) =>
      api.public.listFacilities({
        search: filters.search.trim() || undefined,
        facility_type: filters.type || undefined,
        building_id: filters.buildingId || undefined,
        min_capacity:
          typeof parsedCap === 'number' && Number.isFinite(parsedCap) && parsedCap > 0
            ? parsedCap
            : undefined,
        amenities: filters.amenities.length > 0 ? filters.amenities : undefined,
        page,
        page_size,
      }),
    )
      .then((items) => {
        if (cancelled) return;
        setFacilities(items);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(
          isApiError(err)
            ? err.message
            : 'Katalog fasilitas tidak dapat dimuat saat ini.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    filters.search,
    filters.type,
    filters.buildingId,
    filters.minCapacity,
    filters.amenities,
    refreshTick,
  ]);

  const hasValidSlotFilter = Boolean(
    filters.date &&
      filters.startTime &&
      filters.endTime &&
      filters.startTime < filters.endTime,
  );
  const hasInvalidSlotRange = Boolean(
    filters.date &&
      filters.startTime &&
      filters.endTime &&
      filters.startTime >= filters.endTime,
  );

  // Fetch live public availability ONLY when complete valid date + start + end selected
  React.useEffect(() => {
    if (!hasValidSlotFilter) {
      setAvailabilityEntries([]);
      setAvailLoading(false);
      setAvailError(null);
      return;
    }

    let cancelled = false;
    setAvailLoading(true);
    setAvailError(null);

    api.public
      .getAvailability({
        building_id: filters.buildingId || undefined,
        date_from: `${filters.date}T00:00:00+07:00`,
        date_to: `${filters.date}T23:59:59+07:00`,
      })
      .then((res) => {
        if (cancelled) return;
        setAvailabilityEntries(res.entries);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setAvailError(
          isApiError(err)
            ? err.message
            : 'Gagal memeriksa status ketersediaan slot.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setAvailLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [hasValidSlotFilter, filters.date, filters.buildingId, refreshTick]);

  // Dependent building options filtered by selected facility type
  const filteredBuildings = React.useMemo(() => {
    if (!filters.type) return buildings;
    return buildings.filter((b) => b.facility_type === filters.type);
  }, [buildings, filters.type]);

  const draftBuildings = React.useMemo(() => {
    if (!draftFilters.type) return buildings;
    return buildings.filter((b) => b.facility_type === draftFilters.type);
  }, [buildings, draftFilters.type]);

  // Sort facilities client-side
  const sortedFacilities = React.useMemo(() => {
    const copy = [...facilities];
    copy.sort((a, b) => {
      switch (filters.sort) {
        case 'name_desc':
          return b.name.localeCompare(a.name, 'id');
        case 'capacity_desc':
          return b.capacity - a.capacity || a.name.localeCompare(b.name, 'id');
        case 'capacity_asc':
          return a.capacity - b.capacity || a.name.localeCompare(b.name, 'id');
        case 'name_asc':
        default:
          return a.name.localeCompare(b.name, 'id');
      }
    });
    return copy;
  }, [facilities, filters.sort]);

  const totalItems = sortedFacilities.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(filters.page, totalPages);
  const paginatedFacilities = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedFacilities.slice(start, start + pageSize);
  }, [sortedFacilities, safePage, pageSize]);

  // Evaluate live slot status per room when valid date+time chosen
  const getRoomSlotStatus = React.useCallback(
    (facility: PublicFacilityItem): FacilityCardSlotStatus | undefined => {
      if (!hasValidSlotFilter) return undefined;
      if (availLoading) {
        return {
          state: 'LOADING',
          date: filters.date,
          startTime: filters.startTime,
          endTime: filters.endTime,
        };
      }
      if (availError) return undefined;

      const startIso = toWibIso(filters.date, filters.startTime);
      const endIso = toWibIso(filters.date, filters.endTime);

      if (isPastEndTime(startIso)) {
        return {
          state: 'PAST',
          startIso,
          endIso,
          date: filters.date,
          startTime: filters.startTime,
          endTime: filters.endTime,
        };
      }

      const dow = getWibDayOfWeek(filters.date);
      const win = facility.policy.opening_hours.find((w) => w.day_of_week === dow);
      if (
        !win ||
        !win.is_open ||
        filters.startTime < win.open_time ||
        filters.endTime > win.close_time
      ) {
        return {
          state: 'CLOSED',
          startIso,
          endIso,
          date: filters.date,
          startTime: filters.startTime,
          endTime: filters.endTime,
        };
      }

      const buffer = facility.policy.buffer_minutes;
      const roomOverlaps = availabilityEntries.filter(
        (e) =>
          e.room_id === facility.id &&
          intervalsOverlap(startIso, endIso, e.start_iso, e.end_iso, buffer),
      );

      const blocked = roomOverlaps.find((e) => e.state === 'BLOCKED');
      if (blocked) {
        return {
          state: 'BLOCKED',
          label: blocked.label_public,
          startIso,
          endIso,
          date: filters.date,
          startTime: filters.startTime,
          endTime: filters.endTime,
        };
      }

      const confirmed = roomOverlaps.find((e) => e.state === 'CONFIRMED');
      if (confirmed) {
        return {
          state: 'CONFIRMED',
          startIso,
          endIso,
          date: filters.date,
          startTime: filters.startTime,
          endTime: filters.endTime,
        };
      }

      const pendingCount = roomOverlaps
        .filter((e) => e.state === 'PENDING')
        .reduce((sum, e) => sum + Math.max(1, e.pending_count), 0);

      if (pendingCount > 0) {
        return {
          state: 'PENDING',
          pendingCount,
          startIso,
          endIso,
          date: filters.date,
          startTime: filters.startTime,
          endTime: filters.endTime,
        };
      }

      return {
        state: 'AVAILABLE',
        startIso,
        endIso,
        date: filters.date,
        startTime: filters.startTime,
        endTime: filters.endTime,
      };
    },
    [
      hasValidSlotFilter,
      availLoading,
      availError,
      filters.date,
      filters.startTime,
      filters.endTime,
      availabilityEntries,
    ],
  );

  const activeFilterCount = countActiveFilters(filters);
  const hasActiveFilters = activeFilterCount > 0;

  const updateFilters = (patch: Partial<CatalogFilters>) => {
    setFilters((prev) => ({
      ...prev,
      ...patch,
      page: patch.page ?? 1,
    }));
  };

  const handleTypeChange = (nextType: '' | FacilityType) => {
    setFilters((prev) => {
      const stillValidBuilding =
        !nextType ||
        !prev.buildingId ||
        buildings.some(
          (b) => b.id === prev.buildingId && b.facility_type === nextType,
        );
      return {
        ...prev,
        type: nextType,
        buildingId: stillValidBuilding ? prev.buildingId : '',
        page: 1,
      };
    });
  };

  const toggleAmenity = (amenity: string) => {
    setFilters((prev) => {
      const exists = prev.amenities.includes(amenity);
      return {
        ...prev,
        amenities: exists
          ? prev.amenities.filter((a) => a !== amenity)
          : [...prev.amenities, amenity],
        page: 1,
      };
    });
  };

  const handleResetAll = () => {
    const empty: CatalogFilters = {
      search: '',
      type: '',
      buildingId: '',
      minCapacity: '',
      amenities: [],
      date: '',
      startTime: '',
      endTime: '',
      sort: 'name_asc',
      page: 1,
    };
    setSearchInputValue('');
    setFilters(empty);
    setDraftFilters(empty);
  };

  const handleOpenMobileDrawer = () => {
    setDraftFilters({ ...filters, search: searchInputValue });
    setDrawerOpen(true);
  };

  const handleApplyDrawer = () => {
    setSearchInputValue(draftFilters.search);
    setFilters({ ...draftFilters, page: 1 });
  };

  const handleResetDrawer = () => {
    const empty: CatalogFilters = {
      search: '',
      type: '',
      buildingId: '',
      minCapacity: '',
      amenities: [],
      date: '',
      startTime: '',
      endTime: '',
      sort: draftFilters.sort,
      page: 1,
    };
    setDraftFilters(empty);
  };

  const selectedBuildingName =
    buildings.find((b) => b.id === filters.buildingId)?.name ??
    filters.buildingId;
  const [todayWib, setTodayWib] = React.useState('');
  React.useEffect(() => {
    setTodayWib(getTodayWibDate());
  }, []);

  return (
    <div className="space-y-6">
      {/* Top toolbar: mobile search + filter drawer button (<1024px) */}
      <div className="flex flex-col gap-3 lg:hidden">
        <div className="flex items-stretch gap-2">
          <SearchInput
            value={searchInputValue}
            onValueChange={handleSearchInputChange}
            debounceMs={0}
            placeholder="Cari ruangan, gedung, atau perlengkapan…"
            aria-label="Cari fasilitas"
            containerClassName="flex-1"
          />
          <Button
            variant="secondary"
            leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
            onClick={handleOpenMobileDrawer}
            className="shrink-0"
          >
            <span>Filter</span>
            {activeFilterCount > 0 ? (
              <span className="tabular ml-1 rounded-full bg-[var(--brand-50)] px-1.5 py-0.5 text-[12px] font-semibold text-[var(--brand-800)]">
                {activeFilterCount}
              </span>
            ) : null}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="tabular text-[13px] font-medium text-[var(--text-secondary)]">
            {loading
              ? 'Memuat katalog…'
              : `${totalItems} ruangan ditemukan`}
          </p>
          <select
            aria-label="Urutkan fasilitas"
            value={filters.sort}
            onChange={(e) =>
              updateFilters({ sort: e.target.value as FacilitySortKey })
            }
            className="field min-h-[44px] w-auto py-1.5 pr-8 pl-3 text-[16px] md:text-[13px]"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Desktop inline filter bar (>=1024px) */}
      <section
        aria-label="Penyaringan katalog fasilitas"
        className="hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[var(--shadow-1)] lg:block"
      >
        <div className="grid grid-cols-12 items-end gap-4">
          <SearchInput
            label="Kata kunci"
            value={searchInputValue}
            onValueChange={handleSearchInputChange}
            debounceMs={0}
            placeholder="Nama ruangan, kode, gedung, atau fasilitas…"
            containerClassName="col-span-4"
          />

          <Select
            label="Jenis Fasilitas"
            value={filters.type}
            onChange={(e) =>
              handleTypeChange(e.target.value as '' | FacilityType)
            }
            options={[
              { value: '', label: 'Semua Fasilitas' },
              { value: 'PUBLIC', label: 'Fasilitas Umum (2 Tahap)' },
              { value: 'FACULTY', label: 'Fasilitas Fakultas (1 Tahap)' },
            ]}
            containerClassName="col-span-3"
          />

          <Select
            label="Gedung / Fakultas"
            value={filters.buildingId}
            onChange={(e) => updateFilters({ buildingId: e.target.value })}
            options={[
              { value: '', label: 'Semua Gedung' },
              ...filteredBuildings.map((b) => ({
                value: b.id,
                label:
                  b.facility_type === 'FACULTY' && b.owner_unit_name
                    ? `${b.name} — ${b.owner_unit_name}`
                    : b.name,
              })),
            ]}
            containerClassName="col-span-3"
          />

          <div className="col-span-2 flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
              onClick={() => setShowAdvancedDesktop((s) => !s)}
              aria-expanded={showAdvancedDesktop}
              fullWidth
            >
              {showAdvancedDesktop ? 'Tutup Lanjutan' : 'Filter Lanjutan'}
            </Button>
          </div>
        </div>

        {showAdvancedDesktop ? (
          <div className="mt-4 space-y-4 border-t border-[var(--border-subtle)] pt-4">
            <div className="grid grid-cols-12 items-start gap-4">
              <NumberInput
                label="Kapasitas Minimal"
                unit="orang"
                min={1}
                placeholder="Contoh: 50"
                value={filters.minCapacity}
                onChange={(e) => updateFilters({ minCapacity: e.target.value })}
                containerClassName="col-span-3"
              />

              <div className="col-span-9">
                <DateTimePicker
                  label="Cek Ketersediaan pada Tanggal & Jam (Opsional)"
                  dateValue={filters.date}
                  startTimeValue={filters.startTime}
                  endTimeValue={filters.endTime}
                  minDate={todayWib || undefined}
                  onDateChange={(val) => updateFilters({ date: val })}
                  onStartTimeChange={(val) => updateFilters({ startTime: val })}
                  onEndTimeChange={(val) => updateFilters({ endTime: val })}
                  error={
                    hasInvalidSlotRange
                      ? 'Jam selesai harus lebih akhir daripada jam mulai.'
                      : undefined
                  }
                />
              </div>
            </div>

            {amenitiesCatalog.length > 0 ? (
              <div className="space-y-2">
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Perlengkapan Wajib
                </p>
                <div className="flex flex-wrap gap-2">
                  {amenitiesCatalog.map((item) => {
                    const checked = filters.amenities.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => toggleAmenity(item)}
                        className={[
                          'inline-flex min-h-[38px] cursor-pointer items-center rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors',
                          checked
                            ? 'border-[var(--primary)] bg-[var(--surface-selected)] text-[var(--brand-800)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-control)] hover:text-[var(--text-primary)]',
                        ].join(' ')}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3.5">
          <p className="tabular text-[13px] font-medium text-[var(--text-secondary)]">
            {loading
              ? 'Memuat daftar fasilitas…'
              : `Menampilkan ${totalItems} fasilitas aktif yang dapat dipinjam`}
          </p>
          <div className="flex items-center gap-3">
            {hasActiveFilters ? (
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={handleResetAll}
              >
                Reset Filter
              </Button>
            ) : null}
            <label className="inline-flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
              <span>Urutkan</span>
              <select
                value={filters.sort}
                onChange={(e) =>
                  updateFilters({ sort: e.target.value as FacilitySortKey })
                }
                className="field min-h-[36px] w-auto py-1 pr-8 pl-2.5 text-[13px]"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>

      {/* Active filter chips bar */}
      {hasActiveFilters ? (
        <div
          aria-label="Filter aktif"
          className="flex flex-wrap items-center gap-2"
        >
          {filters.search.trim() ? (
            <FilterChip
              label={`Kata kunci: "${filters.search.trim()}"`}
              onRemove={() => {
                setSearchInputValue('');
                updateFilters({ search: '' });
              }}
            />
          ) : null}
          {filters.type ? (
            <FilterChip
              label={`Jenis: ${filters.type === 'PUBLIC' ? 'Fasilitas Umum' : 'Fasilitas Fakultas'}`}
              onRemove={() => handleTypeChange('')}
            />
          ) : null}
          {filters.buildingId ? (
            <FilterChip
              label={`Gedung: ${selectedBuildingName}`}
              onRemove={() => updateFilters({ buildingId: '' })}
            />
          ) : null}
          {filters.minCapacity.trim() ? (
            <FilterChip
              label={`Kapasitas ≥ ${filters.minCapacity} orang`}
              onRemove={() => updateFilters({ minCapacity: '' })}
            />
          ) : null}
          {filters.amenities.map((amenity) => (
            <FilterChip
              key={amenity}
              label={`Perlengkapan: ${amenity}`}
              onRemove={() => toggleAmenity(amenity)}
            />
          ))}
          {filters.date ? (
            <FilterChip
              label={
                hasValidSlotFilter
                  ? `Jadwal: ${filters.date} (${filters.startTime.replace(':', '.')}–${filters.endTime.replace(':', '.')} WIB)`
                  : `Tanggal: ${filters.date}`
              }
              onRemove={() =>
                updateFilters({ date: '', startTime: '', endTime: '' })
              }
            />
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={handleResetAll}
          >
            Reset Filter
          </Button>
        </div>
      ) : null}

      {/* Non-blocking availability warning if slot check errored */}
      {availError ? (
        <AlertBanner
          tone="warning"
          title="Status ketersediaan slot sementara tidak termuat"
          description={`${availError} Daftar ruangan tetap ditampilkan; Anda dapat memeriksa detail slot di halaman ruangan atau kalender.`}
        />
      ) : null}

      {/* Unified availability + conflict awareness legend (FR-04) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 text-[12px] text-[var(--text-secondary)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-[var(--text-primary)]">
            Status Pencarian &amp; Konflik Slot:
          </span>
          <ToneBadge
            tone="success"
            icon="Check"
            label="Tersedia pada slot"
          />
          <ToneBadge
            tone="warning"
            icon="TriangleAlert"
            label="Ada permintaan pending (belum terkunci)"
          />
          <ToneBadge
            tone="danger"
            icon="CalendarX2"
            label="Sudah dikonfirmasi"
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          leadingIcon={<Calendar className="h-4 w-4" />}
          onClick={() => {
            const q = new URLSearchParams();
            if (filters.buildingId) q.set('building', filters.buildingId);
            if (filters.date) q.set('date', filters.date);
            router.push(
              q.toString() ? `/kalender?${q.toString()}` : '/kalender',
            );
          }}
        >
          Lihat Matriks Kalender
        </Button>
      </div>

      {/* Partial date/time hint */}
      {filters.date && !hasValidSlotFilter && !hasInvalidSlotRange ? (
        <AlertBanner
          tone="info"
          title="Lengkapi jam mulai dan jam selesai (WIB)"
          description="Pilih jam mulai serta jam selesai agar sistem dapat mengecek status ketersediaan langsung pada setiap kartu ruangan."
        />
      ) : null}

      {/* Main catalog results */}
      {errorMessage ? (
        <ErrorState
          title="Katalog fasilitas tidak dapat dimuat"
          description={errorMessage}
          onRetry={() => setRefreshTick((t) => t + 1)}
        />
      ) : loading ? (
        <div
          aria-busy="true"
          aria-label="Memuat daftar fasilitas"
          className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]"
            >
              <Skeleton className="aspect-[16/9] w-full rounded-none" />
              <div className="space-y-3 p-5">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-4 w-2/3" />
                <div className="flex gap-2 pt-2">
                  <Skeleton className="h-10 flex-1" />
                  <Skeleton className="h-10 flex-1" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : paginatedFacilities.length === 0 ? (
        hasActiveFilters ? (
          <EmptyState
            icon={<SearchX className="h-7 w-7" />}
            title="Tidak ada fasilitas yang sesuai dengan filter"
            description="Coba ubah kata kunci pencarian, kurangi syarat perlengkapan, atau reset filter untuk melihat seluruh ruangan kampus yang tersedia."
            action={
              <Button
                variant="primary"
                leadingIcon={<RotateCcw className="h-4 w-4" />}
                onClick={handleResetAll}
              >
                Reset Filter
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Building2 className="h-7 w-7" />}
            title="Belum ada fasilitas yang dipublikasikan"
            description="Saat ini belum ada ruangan aktif yang membuka peminjaman pada katalog publik. Silakan periksa kembali secara berkala atau hubungi pengelola fasilitas."
            action={
              <Button
                variant="secondary"
                leadingIcon={<Calendar className="h-4 w-4" />}
                onClick={() => router.push('/kalender')}
              >
                Buka Kalender Fasilitas
              </Button>
            }
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {paginatedFacilities.map((facility) => (
              <FacilityCard
                key={facility.id}
                facility={facility}
                headingAs="h2"
                slotStatus={getRoomSlotStatus(facility)}
              />
            ))}
          </div>

          {totalItems > pageSize ? (
            <Pagination
              page={safePage}
              pageSize={pageSize}
              total={totalItems}
              onPageChange={(nextPage) => updateFilters({ page: nextPage })}
              className="border-t border-[var(--border-subtle)] pt-4"
            />
          ) : null}
        </>
      )}

      {/* Mobile & tablet filter drawer (<1024px) */}
      <MobileFilterDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Filter Fasilitas"
        activeCount={countActiveFilters(draftFilters)}
        onApply={handleApplyDrawer}
        onReset={handleResetDrawer}
        onCancel={() => setDraftFilters(filters)}
      >
        <Select
          label="Jenis Fasilitas"
          value={draftFilters.type}
          onChange={(e) => {
            const nextType = e.target.value as '' | FacilityType;
            const validBld =
              !nextType ||
              !draftFilters.buildingId ||
              buildings.some(
                (b) =>
                  b.id === draftFilters.buildingId &&
                  b.facility_type === nextType,
              );
            setDraftFilters((prev) => ({
              ...prev,
              type: nextType,
              buildingId: validBld ? prev.buildingId : '',
            }));
          }}
          options={[
            { value: '', label: 'Semua Fasilitas' },
            { value: 'PUBLIC', label: 'Fasilitas Umum (2 Tahap)' },
            { value: 'FACULTY', label: 'Fasilitas Fakultas (1 Tahap)' },
          ]}
        />

        <Select
          label="Gedung / Fakultas"
          value={draftFilters.buildingId}
          onChange={(e) =>
            setDraftFilters((prev) => ({ ...prev, buildingId: e.target.value }))
          }
          options={[
            { value: '', label: 'Semua Gedung' },
            ...draftBuildings.map((b) => ({
              value: b.id,
              label:
                b.facility_type === 'FACULTY' && b.owner_unit_name
                  ? `${b.name} — ${b.owner_unit_name}`
                  : b.name,
            })),
          ]}
        />

        <NumberInput
          label="Kapasitas Minimal"
          unit="orang"
          min={1}
          placeholder="Contoh: 50"
          value={draftFilters.minCapacity}
          onChange={(e) =>
            setDraftFilters((prev) => ({
              ...prev,
              minCapacity: e.target.value,
            }))
          }
        />

        <DateTimePicker
          label="Cek Slot Tanggal & Jam (Opsional)"
          dateValue={draftFilters.date}
          startTimeValue={draftFilters.startTime}
          endTimeValue={draftFilters.endTime}
          minDate={todayWib || undefined}
          onDateChange={(date) =>
            setDraftFilters((prev) => ({ ...prev, date }))
          }
          onStartTimeChange={(startTime) =>
            setDraftFilters((prev) => ({ ...prev, startTime }))
          }
          onEndTimeChange={(endTime) =>
            setDraftFilters((prev) => ({ ...prev, endTime }))
          }
        />

        {amenitiesCatalog.length > 0 ? (
          <fieldset className="space-y-1 border-0 p-0">
            <legend className="mb-1 text-[14px] font-semibold text-[var(--text-primary)]">
              Perlengkapan Wajib
            </legend>
            <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3">
              {amenitiesCatalog.map((item) => {
                const checked = draftFilters.amenities.includes(item);
                return (
                  <Checkbox
                    key={item}
                    label={item}
                    checked={checked}
                    onCheckedChange={(next) => {
                      const isChecked = next === true;
                      setDraftFilters((prev) => ({
                        ...prev,
                        amenities: isChecked
                          ? Array.from(new Set([...prev.amenities, item]))
                          : prev.amenities.filter((a) => a !== item),
                      }));
                    }}
                  />
                );
              })}
            </div>
          </fieldset>
        ) : null}
      </MobileFilterDrawer>
    </div>
  );
}
