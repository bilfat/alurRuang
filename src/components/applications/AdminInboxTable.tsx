'use client';

// PRD Ref: D02, L02, F02, T45; Design Ref: §8.1, §8.3, §10, §12.3–12.5
// Shared operational application inbox reused across Ditmawa (D02), LOGAS/ASUS (L02),
// and Kemahasiswaan Fakultas (F02). Zero bulk actions, zero inline row ACC,
// single centralized search debounce, URL-synced filters, and ?from= return preservation.

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowUpRight,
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
  Pagination,
  SearchInput,
  Select,
  StatusBadge,
  Tabs,
  type DataTableColumn,
  type SortDirection,
  type TabItem,
} from '@/components/ui';
import type {
  Application,
  BookingStatus,
  Building,
  CancellationStatus,
  Room,
} from '@/types/domain';

export type AdminWorkspaceRoleMode = 'ditmawa' | 'logas' | 'faculty';

export interface AdminInboxTableProps {
  roleMode: AdminWorkspaceRoleMode;
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  detailBasePath: string;
  title?: string;
  description?: string;
  headerAction?: React.ReactNode;
}

type ConflictFilterValue = '' | 'ANY' | 'POTENTIAL' | 'SLOT_UNAVAILABLE';

interface InboxFiltersState {
  tab: string;
  search: string;
  buildingId: string;
  roomId: string;
  date: string;
  conflict: ConflictFilterValue;
  bookingStatus: '' | BookingStatus;
  cancellationStatus: '' | CancellationStatus;
  unsubmittedOnly: boolean;
  sortBy: 'created_at' | 'start_iso' | 'updated_at';
  sortDir: SortDirection;
  page: number;
  pageSize: number;
}

interface RoleTabSpec {
  value: string;
  label: string;
  matches: (app: Application) => boolean;
}

function getRoleTabs(roleMode: AdminWorkspaceRoleMode): RoleTabSpec[] {
  if (roleMode === 'ditmawa') {
    return [
      {
        value: 'pending_review',
        label: 'Menunggu Review',
        matches: (a) =>
          a.request_lifecycle === 'ACTIVE' &&
          a.letter_status === 'PENDING_REVIEW',
      },
      {
        value: 'revision',
        label: 'Perlu Revisi',
        matches: (a) =>
          a.request_lifecycle === 'ACTIVE' &&
          a.letter_status === 'REVISION_REQUIRED',
      },
      {
        value: 'approved',
        label: 'ACC',
        matches: (a) => a.letter_status === 'APPROVED',
      },
      {
        value: 'closed',
        label: 'Ditolak/Dibatalkan',
        matches: (a) => a.request_lifecycle === 'CLOSED',
      },
      {
        value: 'all',
        label: 'Semua',
        matches: () => true,
      },
    ];
  }

  if (roleMode === 'logas') {
    return [
      {
        value: 'pending_review',
        label: 'Menunggu Konfirmasi',
        matches: (a) =>
          a.request_lifecycle === 'ACTIVE' && a.booking_status === 'PENDING',
      },
      {
        value: 'revision',
        label: 'Perlu Revisi',
        matches: (a) =>
          a.request_lifecycle === 'ACTIVE' &&
          a.booking_status === 'REVISION_REQUIRED',
      },
      {
        value: 'confirmed',
        label: 'Terkonfirmasi',
        matches: (a) => a.booking_status === 'CONFIRMED',
      },
      {
        value: 'closed',
        label: 'Ditolak/Dibatalkan',
        matches: (a) => a.request_lifecycle === 'CLOSED',
      },
      {
        value: 'all',
        label: 'Semua',
        matches: () => true,
      },
    ];
  }

  return [
    {
      value: 'pending_review',
      label: 'Menunggu Review',
      matches: (a) =>
        a.request_lifecycle === 'ACTIVE' &&
        a.letter_status === 'PENDING_REVIEW' &&
        a.booking_status === 'PENDING',
    },
    {
      value: 'revision',
      label: 'Perlu Revisi',
      matches: (a) =>
        a.request_lifecycle === 'ACTIVE' &&
        (a.letter_status === 'REVISION_REQUIRED' ||
          a.booking_status === 'REVISION_REQUIRED'),
    },
    {
      value: 'confirmed',
      label: 'Terkonfirmasi',
      matches: (a) => a.booking_status === 'CONFIRMED',
    },
    {
      value: 'closed',
      label: 'Ditolak/Dibatalkan',
      matches: (a) => a.request_lifecycle === 'CLOSED',
    },
    {
      value: 'all',
      label: 'Semua',
      matches: () => true,
    },
  ];
}

function getDefaultMeta(roleMode: AdminWorkspaceRoleMode): {
  title: string;
  description: string;
} {
  if (roleMode === 'ditmawa') {
    return {
      title: 'Pengajuan Surat Fasilitas Umum',
      description:
        'Tinjau pengajuan surat kegiatan mahasiswa secara terurut. Semua keputusan dilakukan melalui halaman detail pengajuan.',
    };
  }
  if (roleMode === 'logas') {
    return {
      title: 'Pengajuan Peminjaman per Gedung',
      description:
        'Kelola pengajuan tahap gedung yang sudah disetujui suratnya untuk konfirmasi jadwal operasional.',
    };
  }
  return {
    title: 'Pengajuan Peminjaman Fakultas',
    description:
      'Tinjau dan proses pengajuan surat sekaligus peminjaman ruangan di lingkungan fakultas Anda.',
  };
}

const VALID_BOOKING_STATUSES: BookingStatus[] = [
  'NOT_SUBMITTED',
  'PENDING',
  'REVISION_REQUIRED',
  'CONFIRMED',
  'REJECTED',
  'CANCELLED',
];

const VALID_CANCELLATION_STATUSES: CancellationStatus[] = [
  'NONE',
  'REQUESTED',
  'APPROVED',
  'DENIED',
];

function parseInitialFilters(
  params: URLSearchParams,
  validTabs: string[],
  scopeBuildingId?: string,
): InboxFiltersState {
  const rawTab = params.get('tab') ?? 'pending_review';
  const tab = validTabs.includes(rawTab) ? rawTab : 'pending_review';

  const rawConflict = params.get('conflict');
  const conflict: ConflictFilterValue =
    rawConflict === 'ANY' ||
    rawConflict === 'POTENTIAL' ||
    rawConflict === 'SLOT_UNAVAILABLE'
      ? rawConflict
      : '';

  const rawBooking = params.get('booking') ?? '';
  const bookingStatus = VALID_BOOKING_STATUSES.includes(
    rawBooking as BookingStatus,
  )
    ? (rawBooking as BookingStatus)
    : '';

  const rawCancel = params.get('cancel') ?? '';
  const cancellationStatus = VALID_CANCELLATION_STATUSES.includes(
    rawCancel as CancellationStatus,
  )
    ? (rawCancel as CancellationStatus)
    : '';

  const unsubmittedOnly = params.get('unsubmitted') === '1';
  const resolvedTab =
    unsubmittedOnly &&
    validTabs.includes('approved') &&
    tab !== 'approved' &&
    tab !== 'all'
      ? 'approved'
      : tab;

  const rawSort = params.get('sort');
  const sortBy: InboxFiltersState['sortBy'] =
    rawSort === 'created_at' ||
    rawSort === 'start_iso' ||
    rawSort === 'updated_at'
      ? rawSort
      : resolvedTab === 'pending_review'
        ? 'created_at'
        : 'updated_at';

  const rawDir = params.get('dir');
  const sortDir: SortDirection =
    rawDir === 'asc' || rawDir === 'desc'
      ? rawDir
      : resolvedTab === 'pending_review'
        ? 'asc'
        : 'desc';

  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  const rawSize = Number(params.get('pageSize'));
  const pageSize =
    rawSize === 10 || rawSize === 20 || rawSize === 50 ? rawSize : 20;

  return {
    tab: resolvedTab,
    search: params.get('q') ?? '',
    buildingId: scopeBuildingId || params.get('building') || '',
    roomId: params.get('room') ?? '',
    date: params.get('date') ?? '',
    conflict,
    bookingStatus,
    cancellationStatus,
    unsubmittedOnly,
    sortBy,
    sortDir,
    page,
    pageSize,
  };
}

function serializeFilters(
  filters: InboxFiltersState,
  scopeBuildingId?: string,
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.tab !== 'pending_review') params.set('tab', filters.tab);
  if (filters.search.trim()) params.set('q', filters.search.trim());
  if (!scopeBuildingId && filters.buildingId) {
    params.set('building', filters.buildingId);
  }
  if (filters.roomId) params.set('room', filters.roomId);
  if (filters.date) params.set('date', filters.date);
  if (filters.conflict) params.set('conflict', filters.conflict);
  if (filters.bookingStatus) params.set('booking', filters.bookingStatus);
  if (filters.cancellationStatus) {
    params.set('cancel', filters.cancellationStatus);
  }
  if (filters.unsubmittedOnly) params.set('unsubmitted', '1');
  const defaultSort = filters.tab === 'pending_review' ? 'created_at' : 'updated_at';
  const defaultDir = filters.tab === 'pending_review' ? 'asc' : 'desc';
  if (filters.sortBy !== defaultSort) params.set('sort', filters.sortBy);
  if (filters.sortDir !== defaultDir) params.set('dir', filters.sortDir);
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 20) params.set('pageSize', String(filters.pageSize));
  return params;
}

const BOOKING_FILTER_OPTIONS = [
  { value: '', label: 'Semua Status Booking' },
  { value: 'NOT_SUBMITTED', label: 'Belum diajukan ke gedung' },
  { value: 'PENDING', label: 'Menunggu konfirmasi gedung' },
  { value: 'REVISION_REQUIRED', label: 'Peminjaman perlu revisi' },
  { value: 'CONFIRMED', label: 'Booking terkonfirmasi' },
  { value: 'REJECTED', label: 'Peminjaman ditolak' },
  { value: 'CANCELLED', label: 'Booking dibatalkan' },
];

const CANCELLATION_FILTER_OPTIONS = [
  { value: '', label: 'Semua Status Pembatalan' },
  { value: 'REQUESTED', label: 'Pembatalan menunggu keputusan' },
  { value: 'APPROVED', label: 'Pembatalan disetujui' },
  { value: 'DENIED', label: 'Pembatalan ditolak' },
];

const CONFLICT_FILTER_OPTIONS = [
  { value: '', label: 'Semua Status Konflik' },
  { value: 'ANY', label: 'Ada konflik (Semua)' },
  { value: 'POTENTIAL', label: 'Permintaan bersaing' },
  { value: 'SLOT_UNAVAILABLE', label: 'Slot asal tidak tersedia' },
];

async function fetchAllScopedApplications(params: {
  building_id?: string;
  unit_id?: string;
}): Promise<Application[]> {
  const first = await api.admin.listApplications({
    ...params,
    page: 1,
    page_size: 50,
  });
  const all = [...first.items];
  const totalPages = Math.ceil(first.total / 50);
  for (let p = 2; p <= totalPages; p += 1) {
    const next = await api.admin.listApplications({
      ...params,
      page: p,
      page_size: 50,
    });
    all.push(...next.items);
  }
  return all;
}

export function AdminInboxTable({
  roleMode,
  scopeBuildingId,
  scopeFacultyId,
  detailBasePath,
  title,
  description,
  headerAction,
}: AdminInboxTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const roleTabs = React.useMemo(() => getRoleTabs(roleMode), [roleMode]);
  const validTabValues = React.useMemo(
    () => roleTabs.map((t) => t.value),
    [roleTabs],
  );
  const defaultMeta = getDefaultMeta(roleMode);

  const [filters, setFilters] = React.useState<InboxFiltersState>(() =>
    parseInitialFilters(searchParams, validTabValues, scopeBuildingId),
  );
  // Raw immediate input for SearchInput; debounced centrally into filters.search
  const [searchInput, setSearchInput] = React.useState(filters.search);
  const [mobileFilterOpen, setMobileFilterOpen] = React.useState(false);
  const [draftFilters, setDraftFilters] = React.useState<InboxFiltersState>(
    filters,
  );

  // Sync external scope changes cleanly
  const prevScopeBldRef = React.useRef(scopeBuildingId);
  React.useEffect(() => {
    if (prevScopeBldRef.current === scopeBuildingId) return;
    prevScopeBldRef.current = scopeBuildingId;
    setFilters((prev) => ({
      ...prev,
      buildingId: scopeBuildingId || '',
      roomId: '',
      page: 1,
    }));
  }, [scopeBuildingId]);

  const prevScopeFacRef = React.useRef(scopeFacultyId);
  React.useEffect(() => {
    if (prevScopeFacRef.current === scopeFacultyId) return;
    prevScopeFacRef.current = scopeFacultyId;
    setFilters((prev) => ({
      ...prev,
      buildingId: '',
      roomId: '',
      page: 1,
    }));
  }, [scopeFacultyId]);

  // Single centralized debounce for search input (desktop & mobile SearchInputs use debounceMs={0})
  React.useEffect(() => {
    if (searchInput === filters.search) return;
    const timer = window.setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput
          ? prev
          : { ...prev, search: searchInput, page: 1 },
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.search]);

  // URL sync for non-sensitive query params
  const serializedParams = React.useMemo(
    () => serializeFilters(filters, scopeBuildingId),
    [filters, scopeBuildingId],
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

  // Data loading & DB reactivity
  const [allApps, setAllApps] = React.useState<Application[]>([]);
  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refetching, setRefetching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const hasLoadedOnceRef = React.useRef(false);

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const loadData = React.useCallback(async () => {
    if (hasLoadedOnceRef.current) {
      setRefetching(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [apps, bldRes, roomRes] = await Promise.all([
        fetchAllScopedApplications({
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
      setAllApps(apps);
      setBuildings(bldRes.items);
      setRooms(roomRes.items);
      hasLoadedOnceRef.current = true;
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Daftar pengajuan tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
      setRefetching(false);
    }
  }, [scopeBuildingId, scopeFacultyId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  // Dependent room options
  const visibleRooms = React.useMemo(() => {
    if (!filters.buildingId) return rooms;
    return rooms.filter((r) => r.building_id === filters.buildingId);
  }, [rooms, filters.buildingId]);

  const draftVisibleRooms = React.useMemo(() => {
    if (!draftFilters.buildingId) return rooms;
    return rooms.filter((r) => r.building_id === draftFilters.buildingId);
  }, [rooms, draftFilters.buildingId]);

  // Filter applications (first apply non-tab filters for accurate tab counts, or compute tab counts over scoped set)
  const applyNonTabFilters = React.useCallback(
    (list: Application[], state: InboxFiltersState) => {
      const q = state.search.trim().toLowerCase();
      return list.filter((app) => {
        if (state.buildingId && app.building_id !== state.buildingId) {
          return false;
        }
        if (state.roomId && app.room_id !== state.roomId) return false;
        if (state.date) {
          const appDate = extractWibDateAndTime(app.start_iso)?.date;
          if (appDate !== state.date) return false;
        }
        if (state.conflict === 'ANY' && app.conflict_state === 'NONE') {
          return false;
        }
        if (
          (state.conflict === 'POTENTIAL' ||
            state.conflict === 'SLOT_UNAVAILABLE') &&
          app.conflict_state !== state.conflict
        ) {
          return false;
        }
        if (
          state.bookingStatus &&
          app.booking_status !== state.bookingStatus
        ) {
          return false;
        }
        if (
          state.cancellationStatus &&
          app.cancellation_status !== state.cancellationStatus
        ) {
          return false;
        }
        if (roleMode === 'ditmawa' && state.unsubmittedOnly) {
          if (
            app.request_lifecycle !== 'ACTIVE' ||
            app.letter_status !== 'APPROVED' ||
            app.booking_status !== 'NOT_SUBMITTED'
          ) {
            return false;
          }
        }
        if (q) {
          const hay = [
            app.reference,
            app.event_name,
            app.applicant.full_name,
            app.applicant.organization_name ?? '',
            app.room_name,
            app.building_name,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },
    [roleMode],
  );

  // Tab counts across the scoped dataset (unfiltered by search/dropdown so badges reflect queue totals)
  const tabItems: TabItem[] = React.useMemo(() => {
    return roleTabs.map((spec) => ({
      value: spec.value,
      label: spec.label,
      count: allApps.filter(spec.matches).length,
    }));
  }, [roleTabs, allApps]);

  const activeTabSpec = React.useMemo(
    () => roleTabs.find((t) => t.value === filters.tab) ?? roleTabs[0]!,
    [roleTabs, filters.tab],
  );

  const filteredAndSorted = React.useMemo(() => {
    const byTab = allApps.filter(activeTabSpec.matches);
    const byFilters = applyNonTabFilters(byTab, filters);

    return [...byFilters].sort((a, b) => {
      const aVal = Date.parse(a[filters.sortBy]);
      const bVal = Date.parse(b[filters.sortBy]);
      const diff = (Number.isFinite(aVal) ? aVal : 0) - (Number.isFinite(bVal) ? bVal : 0);
      return filters.sortDir === 'asc' ? diff : -diff;
    });
  }, [allApps, activeTabSpec, applyNonTabFilters, filters]);

  const totalItems = filteredAndSorted.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / filters.pageSize));
  const safePage = Math.min(filters.page, totalPages);
  const pagedRows = React.useMemo(() => {
    const start = (safePage - 1) * filters.pageSize;
    return filteredAndSorted.slice(start, start + filters.pageSize);
  }, [filteredAndSorted, safePage, filters.pageSize]);

  // Active filter chips
  const activeChips = React.useMemo(() => {
    const chips: Array<{ id: string; label: string; onRemove: () => void }> = [];
    if (filters.search.trim()) {
      chips.push({
        id: 'search',
        label: `Cari: "${filters.search.trim()}"`,
        onRemove: () => {
          setSearchInput('');
          setFilters((prev) => ({ ...prev, search: '', page: 1 }));
        },
      });
    }
    if (!scopeBuildingId && filters.buildingId) {
      const bName =
        buildings.find((b) => b.id === filters.buildingId)?.name ??
        filters.buildingId;
      chips.push({
        id: 'building',
        label: `Gedung: ${bName}`,
        onRemove: () =>
          setFilters((prev) => ({
            ...prev,
            buildingId: '',
            roomId: '',
            page: 1,
          })),
      });
    }
    if (filters.roomId) {
      const rName =
        rooms.find((r) => r.id === filters.roomId)?.name ?? filters.roomId;
      chips.push({
        id: 'room',
        label: `Ruangan: ${rName}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, roomId: '', page: 1 })),
      });
    }
    if (filters.date) {
      chips.push({
        id: 'date',
        label: `Tanggal: ${filters.date}`,
        onRemove: () => setFilters((prev) => ({ ...prev, date: '', page: 1 })),
      });
    }
    if (filters.conflict) {
      const label =
        CONFLICT_FILTER_OPTIONS.find((o) => o.value === filters.conflict)
          ?.label ?? filters.conflict;
      chips.push({
        id: 'conflict',
        label: `Konflik: ${label}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, conflict: '', page: 1 })),
      });
    }
    if (filters.bookingStatus) {
      const label =
        BOOKING_FILTER_OPTIONS.find((o) => o.value === filters.bookingStatus)
          ?.label ?? filters.bookingStatus;
      chips.push({
        id: 'booking',
        label: `Booking: ${label}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, bookingStatus: '', page: 1 })),
      });
    }
    if (filters.cancellationStatus) {
      const label =
        CANCELLATION_FILTER_OPTIONS.find(
          (o) => o.value === filters.cancellationStatus,
        )?.label ?? filters.cancellationStatus;
      chips.push({
        id: 'cancel',
        label: `Pembatalan: ${label}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, cancellationStatus: '', page: 1 })),
      });
    }
    if (roleMode === 'ditmawa' && filters.unsubmittedOnly) {
      chips.push({
        id: 'unsubmitted',
        label: 'ACC belum submit gedung',
        onRemove: () =>
          setFilters((prev) => ({
            ...prev,
            unsubmittedOnly: false,
            page: 1,
          })),
      });
    }
    return chips;
  }, [filters, scopeBuildingId, buildings, rooms, roleMode]);

  const hasActiveFilters = activeChips.length > 0;

  const resetFilters = () => {
    setSearchInput('');
    setFilters((prev) => ({
      ...prev,
      search: '',
      buildingId: scopeBuildingId || '',
      roomId: '',
      date: '',
      conflict: '',
      bookingStatus: '',
      cancellationStatus: '',
      unsubmittedOnly: false,
      page: 1,
    }));
  };

  // Canonical return URL encoded into every detail link (T45)
  const returnListUrl = serializedQuery
    ? `${detailBasePath}?${serializedQuery}`
    : detailBasePath;

  const buildDetailHref = React.useCallback(
    (appId: string) =>
      `${detailBasePath}/${appId}?from=${encodeURIComponent(returnListUrl)}`,
    [detailBasePath, returnListUrl],
  );

  const columns: DataTableColumn<Application>[] = React.useMemo(
    () => [
      {
        id: 'created_at',
        header: 'Referensi & Masuk',
        sortable: true,
        accessor: (row) => (
          <div className="min-w-0">
            <Link
              href={buildDetailHref(row.id)}
              className="mono-ref font-semibold text-[var(--primary)] no-underline hover:underline"
            >
              {row.reference}
            </Link>
            <p className="tabular mt-0.5 text-[12px] text-[var(--text-secondary)]">
              {formatWibDateTime(row.created_at)}
            </p>
          </div>
        ),
      },
      {
        id: 'event',
        header: 'Kegiatan & Pemohon',
        accessor: (row) => (
          <div className="min-w-0 max-w-[260px]">
            <p className="truncate font-semibold text-[var(--text-primary)]">
              {row.event_name}
            </p>
            <p className="truncate text-[12px] text-[var(--text-secondary)]">
              {row.applicant.full_name}
              {row.applicant.organization_name
                ? ` · ${row.applicant.organization_name}`
                : ''}
            </p>
          </div>
        ),
      },
      {
        id: 'start_iso',
        header: 'Ruangan & Jadwal (WIB)',
        sortable: true,
        accessor: (row) => (
          <div className="min-w-0">
            <p className="font-medium text-[var(--text-primary)]">
              {row.room_name}
            </p>
            <p className="text-[12px] text-[var(--text-secondary)]">
              {row.building_name}
            </p>
            <p className="tabular mt-0.5 text-[12px] text-[var(--text-secondary)]">
              {formatWibInterval(row.start_iso, row.end_iso)}
            </p>
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status Surat & Booking',
        accessor: (row) => (
          <div className="flex flex-col items-start gap-1.5">
            <StatusBadge kind="letter" value={row.letter_status} />
            <StatusBadge kind="booking" value={row.booking_status} />
            {row.cancellation_status !== 'NONE' ? (
              <StatusBadge
                kind="cancellation"
                value={row.cancellation_status}
              />
            ) : null}
          </div>
        ),
      },
      {
        id: 'conflict',
        header: 'Konflik',
        accessor: (row) => (
          <ConflictBadge state={row.conflict_state} showWhenNone />
        ),
      },
      {
        id: 'action',
        header: 'Aksi',
        align: 'right',
        accessor: (row) => (
          <Link
            href={buildDetailHref(row.id)}
            className="btn btn-secondary min-h-[40px] px-3 py-1.5 text-[13px] no-underline"
          >
            <span>Buka Detail</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ),
      },
    ],
    [buildDetailHref],
  );

  const handleTabChange = (nextTab: string) => {
    const nextSortBy =
      nextTab === 'pending_review' ? 'created_at' : 'updated_at';
    const nextSortDir: SortDirection =
      nextTab === 'pending_review' ? 'asc' : 'desc';
    setFilters((prev) => ({
      ...prev,
      tab: nextTab,
      unsubmittedOnly:
        roleMode === 'ditmawa' && nextTab !== 'approved' && nextTab !== 'all'
          ? false
          : prev.unsubmittedOnly,
      sortBy: nextSortBy,
      sortDir: nextSortDir,
      page: 1,
    }));
  };

  const handleSortChange = (columnId: string, nextDir: SortDirection) => {
    if (
      columnId === 'created_at' ||
      columnId === 'start_iso' ||
      columnId === 'updated_at'
    ) {
      setFilters((prev) => ({
        ...prev,
        sortBy: columnId,
        sortDir: nextDir,
        page: 1,
      }));
    }
  };

  const openMobileDrawer = () => {
    setDraftFilters({ ...filters, search: searchInput });
    setMobileFilterOpen(true);
  };

  const applyMobileDrawer = () => {
    setSearchInput(draftFilters.search);
    setFilters(() => {
      const needsApprovedTab =
        roleMode === 'ditmawa' &&
        draftFilters.unsubmittedOnly &&
        draftFilters.tab !== 'approved' &&
        draftFilters.tab !== 'all';
      return {
        ...draftFilters,
        tab: needsApprovedTab ? 'approved' : draftFilters.tab,
        sortBy: needsApprovedTab ? 'updated_at' : draftFilters.sortBy,
        sortDir: needsApprovedTab ? 'desc' : draftFilters.sortDir,
        page: 1,
      };
    });
  };

  const resetMobileDrawer = () => {
    setDraftFilters((prev) => ({
      ...prev,
      search: '',
      buildingId: scopeBuildingId || '',
      roomId: '',
      date: '',
      conflict: '',
      bookingStatus: '',
      cancellationStatus: '',
      unsubmittedOnly: false,
      page: 1,
    }));
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            {title ?? defaultMeta.title}
          </h1>
          <p className="max-w-[70ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {description ?? defaultMeta.description}
          </p>
        </div>
        {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
      </div>

      <Tabs
        items={tabItems}
        value={filters.tab}
        onValueChange={handleTabChange}
        ariaLabel="Filter status antrean pengajuan"
      />

      <DataTable
        caption="Daftar pengajuan peminjaman ruangan"
        columns={columns}
        rows={pagedRows}
        getRowId={(row) => row.id}
        loading={loading}
        refetching={refetching}
        error={error}
        onRetry={() => void loadData()}
        sortBy={filters.sortBy}
        sortDirection={filters.sortDir}
        onSortChange={handleSortChange}
        emptyTitle={
          hasActiveFilters
            ? 'Tidak ada pengajuan yang cocok dengan filter'
            : 'Belum ada pengajuan pada kategori ini'
        }
        emptyDescription={
          hasActiveFilters
            ? 'Ubah kata kunci pencarian atau reset filter untuk melihat seluruh pengajuan pada kategori ini.'
            : 'Saat pemohon mengirimkan pengajuan baru, daftar akan muncul di sini secara otomatis.'
        }
        emptyAction={
          hasActiveFilters ? (
            <Button
              variant="secondary"
              leadingIcon={<RotateCcw className="h-4 w-4" />}
              onClick={resetFilters}
            >
              Reset Filter
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="space-y-3">
            {/* Desktop inline filter bar (>=1024px) */}
            <div className="hidden grid-cols-12 items-end gap-3 lg:grid">
              <div className="col-span-4 min-w-0">
                <SearchInput
                  label="Cari pengajuan"
                  value={searchInput}
                  onValueChange={setSearchInput}
                  debounceMs={0}
                  placeholder="Referensi, kegiatan, pemohon, atau organisasi…"
                />
              </div>

              {!scopeBuildingId ? (
                <div className="col-span-2 min-w-0">
                  <Select
                    label="Gedung"
                    value={filters.buildingId}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        buildingId: e.target.value,
                        roomId: '',
                        page: 1,
                      }))
                    }
                    options={[
                      { value: '', label: 'Semua Gedung' },
                      ...buildings.map((b) => ({
                        value: b.id,
                        label: b.name,
                      })),
                    ]}
                  />
                </div>
              ) : null}

              <div
                className={
                  scopeBuildingId ? 'col-span-3 min-w-0' : 'col-span-2 min-w-0'
                }
              >
                <Select
                  label="Ruangan"
                  value={filters.roomId}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      roomId: e.target.value,
                      page: 1,
                    }))
                  }
                  options={[
                    { value: '', label: 'Semua Ruangan' },
                    ...visibleRooms.map((r) => ({
                      value: r.id,
                      label: r.name,
                    })),
                  ]}
                />
              </div>

              <div className="col-span-2 min-w-0">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label
                    htmlFor="inbox-date-filter"
                    className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
                  >
                    Tanggal (WIB)
                  </label>
                  <input
                    id="inbox-date-filter"
                    type="date"
                    value={filters.date}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        date: e.target.value,
                        page: 1,
                      }))
                    }
                    className="field min-h-[44px] text-[16px] md:text-[14px]"
                  />
                </div>
              </div>

              <div
                className={
                  scopeBuildingId ? 'col-span-3 min-w-0' : 'col-span-2 min-w-0'
                }
              >
                <Select
                  label="Konflik"
                  value={filters.conflict}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      conflict: e.target.value as ConflictFilterValue,
                      page: 1,
                    }))
                  }
                  options={CONFLICT_FILTER_OPTIONS}
                />
              </div>
            </div>

            {/* Secondary desktop row: booking/cancellation filter & Ditmawa unsubmitted toggle */}
            <div className="hidden flex-wrap items-end justify-between gap-3 lg:flex">
              <div className="flex flex-wrap items-center gap-4">
                {roleMode === 'ditmawa' ? (
                  <>
                    <Select
                      label="Tahap Booking Gedung"
                      value={filters.bookingStatus}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          bookingStatus: e.target.value as '' | BookingStatus,
                          page: 1,
                        }))
                      }
                      options={BOOKING_FILTER_OPTIONS}
                      containerClassName="w-[240px]"
                    />
                    <div className="pt-5">
                      <Checkbox
                        label="ACC belum submit gedung"
                        checked={filters.unsubmittedOnly}
                        onCheckedChange={(val) => {
                          const nextUnsubmitted = val === true;
                          setFilters((prev) => {
                            const needsApprovedTab =
                              nextUnsubmitted &&
                              prev.tab !== 'approved' &&
                              prev.tab !== 'all';
                            return {
                              ...prev,
                              tab: needsApprovedTab ? 'approved' : prev.tab,
                              sortBy: needsApprovedTab
                                ? 'updated_at'
                                : prev.sortBy,
                              sortDir: needsApprovedTab ? 'desc' : prev.sortDir,
                              unsubmittedOnly: nextUnsubmitted,
                              page: 1,
                            };
                          });
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <Select
                    label="Status Pembatalan"
                    value={filters.cancellationStatus}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        cancellationStatus: e.target.value as
                          | ''
                          | CancellationStatus,
                        page: 1,
                      }))
                    }
                    options={CANCELLATION_FILTER_OPTIONS}
                    containerClassName="w-[260px]"
                  />
                )}
              </div>

              {hasActiveFilters ? (
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={<RotateCcw className="h-4 w-4" />}
                  onClick={resetFilters}
                >
                  Reset Filter
                </Button>
              ) : null}
            </div>

            {/* Mobile search + filter drawer trigger (<1024px) */}
            <div className="flex flex-wrap items-end gap-2.5 lg:hidden">
              <div className="min-w-0 flex-1">
                <SearchInput
                  value={searchInput}
                  onValueChange={setSearchInput}
                  debounceMs={0}
                  placeholder="Cari referensi, kegiatan, pemohon…"
                />
              </div>
              <Button
                variant="secondary"
                leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
                onClick={openMobileDrawer}
              >
                Filter
                {activeChips.length > 0 ? ` (${activeChips.length})` : ''}
              </Button>
            </div>

            {/* Active removable FilterChips */}
            {activeChips.length > 0 ? (
              <div
                className="flex flex-wrap items-center gap-2 pt-1"
                aria-label="Filter aktif"
              >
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
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2 text-[13px] font-medium text-[var(--primary)] hover:underline md:min-h-[36px]"
                >
                  Reset semua
                </button>
              </div>
            ) : null}
          </div>
        }
        renderMobileCard={(row) => (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <Link
                  href={buildDetailHref(row.id)}
                  className="mono-ref text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline"
                >
                  {row.reference}
                </Link>
                <p className="mt-0.5 text-[15px] font-semibold text-[var(--text-primary)]">
                  {row.event_name}
                </p>
                <p className="text-[13px] text-[var(--text-secondary)]">
                  {row.applicant.full_name}
                  {row.applicant.organization_name
                    ? ` · ${row.applicant.organization_name}`
                    : ''}
                </p>
              </div>
              <ConflictBadge state={row.conflict_state} />
            </div>

            <div className="space-y-0.5 text-[13px] text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">
                {row.room_name} · {row.building_name}
              </p>
              <p className="tabular">
                {formatWibInterval(row.start_iso, row.end_iso)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge kind="letter" value={row.letter_status} />
              <StatusBadge kind="booking" value={row.booking_status} />
              {row.cancellation_status !== 'NONE' ? (
                <StatusBadge
                  kind="cancellation"
                  value={row.cancellation_status}
                />
              ) : null}
            </div>

            <div className="pt-1">
              <Link
                href={buildDetailHref(row.id)}
                className="btn btn-secondary min-h-[44px] w-full justify-center text-[14px] no-underline"
              >
                <span>Buka Detail Pengajuan</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
        footer={
          totalItems > 0 ? (
            <Pagination
              page={safePage}
              pageSize={filters.pageSize}
              total={totalItems}
              onPageChange={(nextPage) =>
                setFilters((prev) => ({ ...prev, page: nextPage }))
              }
              onPageSizeChange={(nextSize) =>
                setFilters((prev) => ({
                  ...prev,
                  pageSize: nextSize,
                  page: 1,
                }))
              }
            />
          ) : undefined
        }
      />

      {/* Mobile filter drawer (<1024px) */}
      <MobileFilterDrawer
        open={mobileFilterOpen}
        onOpenChange={setMobileFilterOpen}
        title="Filter Pengajuan"
        activeCount={activeChips.length}
        onApply={applyMobileDrawer}
        onReset={resetMobileDrawer}
      >
        {!scopeBuildingId ? (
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

        <Select
          label="Ruangan"
          value={draftFilters.roomId}
          onChange={(e) =>
            setDraftFilters((prev) => ({ ...prev, roomId: e.target.value }))
          }
          options={[
            { value: '', label: 'Semua Ruangan' },
            ...draftVisibleRooms.map((r) => ({ value: r.id, label: r.name })),
          ]}
        />

        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor="mobile-inbox-date-filter"
            className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
          >
            Tanggal Kegiatan (WIB)
          </label>
          <input
            id="mobile-inbox-date-filter"
            type="date"
            value={draftFilters.date}
            onChange={(e) =>
              setDraftFilters((prev) => ({ ...prev, date: e.target.value }))
            }
            className="field min-h-[44px] text-[16px]"
          />
        </div>

        <Select
          label="Status Konflik"
          value={draftFilters.conflict}
          onChange={(e) =>
            setDraftFilters((prev) => ({
              ...prev,
              conflict: e.target.value as ConflictFilterValue,
            }))
          }
          options={CONFLICT_FILTER_OPTIONS}
        />

        {roleMode === 'ditmawa' ? (
          <>
            <Select
              label="Tahap Booking Gedung"
              value={draftFilters.bookingStatus}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  bookingStatus: e.target.value as '' | BookingStatus,
                }))
              }
              options={BOOKING_FILTER_OPTIONS}
            />
            <Checkbox
              label="Hanya ACC belum submit gedung"
              checked={draftFilters.unsubmittedOnly}
              onCheckedChange={(val) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  unsubmittedOnly: val === true,
                }))
              }
            />
          </>
        ) : (
          <Select
            label="Status Pembatalan"
            value={draftFilters.cancellationStatus}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                cancellationStatus: e.target.value as '' | CancellationStatus,
              }))
            }
            options={CANCELLATION_FILTER_OPTIONS}
          />
        )}
      </MobileFilterDrawer>
    </div>
  );
}
