'use client';

// PRD Ref: D06, L12, F12, M16, M28; Design Ref: §8.3, §10, §12.3–12.5
// Shared decision & operational history table reused across Ditmawa (D06),
// LOGAS/ASUS (L12), and Kemahasiswaan Fakultas (F12).
// - In-scope applications open D03/L03/F03
// - Cross-unit redacted historical entries open M28 (readonly-reference historical mode)
// - External / block calendar entries open M16 (calendar-event-detail)

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Eye,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { api, isApiError, type AdminHistoryEntry } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatWibDateTime,
  formatWibInterval,
} from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import {
  Button,
  DataTable,
  FilterChip,
  Pagination,
  SearchInput,
  Select,
  StatusBadge,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { Building, CalendarEntry, Room } from '@/types/domain';
import type { AdminWorkspaceRoleMode } from './AdminInboxTable';

export interface HistoryTableWorkspaceProps {
  roleMode: AdminWorkspaceRoleMode;
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  detailBasePath: string;
  title?: string;
  description?: string;
  includeCalendarEntries?: boolean;
}

type HistoryStatusFilter =
  | ''
  | 'APPROVED'
  | 'REVISION_REQUIRED'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'REDACTED'
  | 'EXTERNAL_OR_BLOCK';

interface UnifiedHistoryRow {
  id: string;
  kind: 'APPLICATION' | 'REDACTED' | 'EXTERNAL' | 'BLOCK';
  reference: string;
  title: string;
  roomId?: string;
  roomName: string;
  buildingId?: string;
  buildingName: string;
  startIso: string;
  endIso: string;
  timestamp: string;
  summary: string;
  applicationId?: string;
  letterStatus?: AdminHistoryEntry['letter_status'];
  bookingStatus?: AdminHistoryEntry['booking_status'];
  requestLifecycle?: AdminHistoryEntry['request_lifecycle'];
  calendarEntry?: CalendarEntry;
}

interface HistoryFiltersState {
  search: string;
  dateFrom: string;
  dateTo: string;
  status: HistoryStatusFilter;
  buildingId: string;
  roomId: string;
  page: number;
  pageSize: number;
}

const STATUS_OPTIONS_BY_ROLE: Record<
  AdminWorkspaceRoleMode,
  Array<{ value: HistoryStatusFilter; label: string }>
> = {
  ditmawa: [
    { value: '', label: 'Semua Keputusan' },
    { value: 'APPROVED', label: 'Surat Disetujui (ACC)' },
    { value: 'REVISION_REQUIRED', label: 'Surat Perlu Revisi' },
    { value: 'REJECTED', label: 'Ditolak' },
    { value: 'CONFIRMED', label: 'Booking Terkonfirmasi' },
    { value: 'CANCELLED', label: 'Dibatalkan' },
    { value: 'REDACTED', label: 'Riwayat Teredaksi' },
  ],
  logas: [
    { value: '', label: 'Semua Riwayat' },
    { value: 'CONFIRMED', label: 'Booking Terkonfirmasi' },
    { value: 'REVISION_REQUIRED', label: 'Perlu Revisi' },
    { value: 'REJECTED', label: 'Ditolak' },
    { value: 'CANCELLED', label: 'Dibatalkan' },
    { value: 'EXTERNAL_OR_BLOCK', label: 'Jadwal Eksternal / Blokir' },
    { value: 'REDACTED', label: 'Riwayat Teredaksi' },
  ],
  faculty: [
    { value: '', label: 'Semua Riwayat' },
    { value: 'CONFIRMED', label: 'Booking Terkonfirmasi' },
    { value: 'REVISION_REQUIRED', label: 'Perlu Revisi' },
    { value: 'REJECTED', label: 'Ditolak' },
    { value: 'CANCELLED', label: 'Dibatalkan' },
    { value: 'EXTERNAL_OR_BLOCK', label: 'Jadwal Eksternal / Blokir' },
    { value: 'REDACTED', label: 'Riwayat Teredaksi' },
  ],
};

function getDefaultMeta(roleMode: AdminWorkspaceRoleMode): {
  title: string;
  description: string;
} {
  if (roleMode === 'ditmawa') {
    return {
      title: 'Riwayat Keputusan Ditmawa',
      description:
        'Arsip keputusan pemeriksaan surat fasilitas umum dan catatan historis yang telah diproses.',
    };
  }
  if (roleMode === 'logas') {
    return {
      title: 'Riwayat Peminjaman Gedung',
      description:
        'Catatan booking, keputusan operasional, jadwal eksternal, blokir ruangan, serta riwayat teredaksi.',
    };
  }
  return {
    title: 'Riwayat Peminjaman Fakultas',
    description:
      'Catatan keputusan pengajuan fakultas, jadwal eksternal, blokir ruangan, serta riwayat teredaksi.',
  };
}

async function fetchAllHistory(params: {
  building_id?: string;
  unit_id?: string;
}): Promise<AdminHistoryEntry[]> {
  const first = await api.admin.listHistory({
    ...params,
    page: 1,
    page_size: 50,
  });
  const all = [...first.items];
  const totalPages = Math.ceil(first.total / 50);
  for (let p = 2; p <= totalPages; p += 1) {
    const next = await api.admin.listHistory({
      ...params,
      page: p,
      page_size: 50,
    });
    all.push(...next.items);
  }
  return all;
}

export function HistoryTableWorkspace({
  roleMode,
  scopeBuildingId,
  scopeFacultyId,
  detailBasePath,
  title,
  description,
  includeCalendarEntries,
}: HistoryTableWorkspaceProps) {
  const { openOverlay } = useOverlay();
  const defaultMeta = getDefaultMeta(roleMode);
  const showCalendarHistory =
    includeCalendarEntries ?? roleMode !== 'ditmawa';

  const [filters, setFilters] = React.useState<HistoryFiltersState>({
    search: '',
    dateFrom: '',
    dateTo: '',
    status: '',
    buildingId: scopeBuildingId || '',
    roomId: '',
    page: 1,
    pageSize: 20,
  });
  const [searchInput, setSearchInput] = React.useState('');
  const [mobileFilterOpen, setMobileFilterOpen] = React.useState(false);
  const [draftFilters, setDraftFilters] = React.useState<HistoryFiltersState>(
    filters,
  );

  // Sync external scope changes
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

  // Single centralized debounce for search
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

  const [rows, setRows] = React.useState<UnifiedHistoryRow[]>([]);
  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refetching, setRefetching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const loadedOnceRef = React.useRef(false);

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const loadData = React.useCallback(async () => {
    if (loadedOnceRef.current) {
      setRefetching(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [historyItems, bldRes, roomRes, calRes] = await Promise.all([
        fetchAllHistory({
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
        showCalendarHistory
          ? api.admin.getCalendar({
              date_from: '2025-01-01T00:00:00+07:00',
              date_to: '2028-12-31T23:59:59+07:00',
              building_id: scopeBuildingId || undefined,
              unit_id: scopeFacultyId || undefined,
              include_pending: false,
            })
          : Promise.resolve(null),
      ]);

      const bldMap = new Map(bldRes.items.map((b) => [b.id, b]));
      const roomByName = new Map(roomRes.items.map((r) => [r.name, r]));
      const roomById = new Map(roomRes.items.map((r) => [r.id, r]));

      const unified: UnifiedHistoryRow[] = historyItems.map((entry) => {
        const matchedRoom = roomByName.get(entry.room_name);
        return {
          id: entry.id,
          kind: entry.is_redacted_exposure ? 'REDACTED' : 'APPLICATION',
          reference: entry.application_ref,
          title: entry.event_name,
          roomId: matchedRoom?.id,
          roomName: entry.room_name,
          buildingId: matchedRoom?.building_id,
          buildingName:
            entry.building_name ||
            (matchedRoom
              ? bldMap.get(matchedRoom.building_id)?.name ?? ''
              : ''),
          startIso: entry.start_iso,
          endIso: entry.end_iso,
          timestamp: entry.timestamp,
          summary: entry.summary,
          applicationId: entry.application_id,
          letterStatus: entry.letter_status,
          bookingStatus: entry.booking_status,
          requestLifecycle: entry.request_lifecycle,
        };
      });

      if (calRes) {
        for (const calEntry of calRes.entries) {
          if (
            calEntry.source_type !== 'EXTERNAL' &&
            calEntry.source_type !== 'BLOCK'
          ) {
            continue;
          }
          const matchedRoom = roomById.get(calEntry.room_id);
          const matchedBld = bldMap.get(calEntry.building_id);
          unified.push({
            id: `cal_${calEntry.id}`,
            kind: calEntry.source_type === 'EXTERNAL' ? 'EXTERNAL' : 'BLOCK',
            reference:
              calEntry.external_source_ref ||
              (calEntry.source_type === 'BLOCK' ? 'BLOKIR' : 'EKSTERNAL'),
            title:
              calEntry.title_internal ||
              calEntry.title_public ||
              (calEntry.source_type === 'BLOCK'
                ? 'Blokir Ruangan'
                : 'Jadwal Eksternal'),
            roomId: calEntry.room_id,
            roomName: calEntry.room_name || matchedRoom?.name || calEntry.room_id,
            buildingId: calEntry.building_id,
            buildingName: matchedBld?.name ?? matchedRoom?.building_name ?? '',
            startIso: calEntry.start_iso,
            endIso: calEntry.end_iso,
            timestamp: calEntry.updated_at || calEntry.created_at,
            summary:
              calEntry.reason_internal ||
              calEntry.reason_public ||
              (calEntry.source_type === 'BLOCK'
                ? 'Blokir operasional ruangan.'
                : 'Agenda terjadwal dari sumber eksternal.'),
            calendarEntry: calEntry,
          });
        }
      }

      unified.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

      setRows(unified);
      setBuildings(bldRes.items);
      setRooms(roomRes.items);
      loadedOnceRef.current = true;
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Data riwayat tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
      setRefetching(false);
    }
  }, [scopeBuildingId, scopeFacultyId, showCalendarHistory]);

  React.useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  const visibleRooms = React.useMemo(() => {
    if (!filters.buildingId) return rooms;
    return rooms.filter((r) => r.building_id === filters.buildingId);
  }, [rooms, filters.buildingId]);

  const draftVisibleRooms = React.useMemo(() => {
    if (!draftFilters.buildingId) return rooms;
    return rooms.filter((r) => r.building_id === draftFilters.buildingId);
  }, [rooms, draftFilters.buildingId]);

  const filteredRows = React.useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return rows.filter((row) => {
      if (filters.buildingId && row.buildingId !== filters.buildingId) {
        return false;
      }
      if (filters.roomId && row.roomId !== filters.roomId) return false;
      if (filters.dateFrom || filters.dateTo) {
        const ymd = extractWibDateAndTime(row.startIso)?.date ?? '';
        if (filters.dateFrom && ymd < filters.dateFrom) return false;
        if (filters.dateTo && ymd > filters.dateTo) return false;
      }
      if (filters.status) {
        if (filters.status === 'REDACTED' && row.kind !== 'REDACTED') {
          return false;
        }
        if (
          filters.status === 'EXTERNAL_OR_BLOCK' &&
          row.kind !== 'EXTERNAL' &&
          row.kind !== 'BLOCK'
        ) {
          return false;
        }
        if (
          filters.status === 'APPROVED' &&
          row.letterStatus !== 'APPROVED'
        ) {
          return false;
        }
        if (
          filters.status === 'REVISION_REQUIRED' &&
          row.letterStatus !== 'REVISION_REQUIRED' &&
          row.bookingStatus !== 'REVISION_REQUIRED'
        ) {
          return false;
        }
        if (
          filters.status === 'CONFIRMED' &&
          row.bookingStatus !== 'CONFIRMED'
        ) {
          return false;
        }
        if (
          filters.status === 'REJECTED' &&
          row.letterStatus !== 'REJECTED' &&
          row.bookingStatus !== 'REJECTED'
        ) {
          return false;
        }
        if (
          filters.status === 'CANCELLED' &&
          row.bookingStatus !== 'CANCELLED'
        ) {
          return false;
        }
      }
      if (q) {
        const hay = [
          row.reference,
          row.title,
          row.roomName,
          row.buildingName,
          row.summary,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, filters]);

  const totalItems = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / filters.pageSize));
  const safePage = Math.min(filters.page, totalPages);
  const pagedRows = React.useMemo(() => {
    const start = (safePage - 1) * filters.pageSize;
    return filteredRows.slice(start, start + filters.pageSize);
  }, [filteredRows, safePage, filters.pageSize]);

  const openRedactedHistoryModal = React.useCallback(
    (row: UnifiedHistoryRow) => {
      openOverlay('readonly-reference', {
        mode: 'historical-decision',
        title: `Riwayat Teredaksi · ${row.reference}`,
        subtitle: row.roomName,
        badges: [{ label: 'Riwayat lintas unit (teredaksi)', tone: 'neutral' }],
        notice:
          'Pengajuan ini telah dipindahkan ke unit atau gedung lain. Identitas pemohon dan dokumen terbaru tidak ditampilkan untuk menjaga isolasi data antar unit.',
        items: [
          { label: 'Nomor Referensi', value: row.reference, monospace: true },
          { label: 'Ruangan Sebelumnya', value: row.roomName },
          {
            label: 'Jadwal Awal (WIB)',
            value: formatWibInterval(row.startIso, row.endIso),
          },
          {
            label: 'Waktu Tercatat',
            value: formatWibDateTime(row.timestamp),
          },
          { label: 'Ringkasan Historis', value: row.summary, fullWidth: true },
        ],
      });
    },
    [openOverlay],
  );

  const openCalendarHistoryModal = React.useCallback(
    (row: UnifiedHistoryRow) => {
      if (!row.calendarEntry) return;
      openOverlay('calendar-event-detail', {
        roleMode,
        kind: row.kind === 'EXTERNAL' ? 'EXTERNAL' : 'BLOCK',
        entry: row.calendarEntry,
        roomName: row.roomName,
        buildingName: row.buildingName,
      });
    },
    [openOverlay, roleMode],
  );

  const statusOptions = STATUS_OPTIONS_BY_ROLE[roleMode];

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
    if (filters.dateFrom) {
      chips.push({
        id: 'dateFrom',
        label: `Mulai: ${filters.dateFrom}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, dateFrom: '', page: 1 })),
      });
    }
    if (filters.dateTo) {
      chips.push({
        id: 'dateTo',
        label: `Sampai: ${filters.dateTo}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, dateTo: '', page: 1 })),
      });
    }
    if (filters.status) {
      const lbl =
        statusOptions.find((o) => o.value === filters.status)?.label ??
        filters.status;
      chips.push({
        id: 'status',
        label: `Status: ${lbl}`,
        onRemove: () =>
          setFilters((prev) => ({ ...prev, status: '', page: 1 })),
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
    return chips;
  }, [filters, statusOptions, scopeBuildingId, buildings, rooms]);

  const hasActiveFilters = activeChips.length > 0;

  const resetFilters = () => {
    setSearchInput('');
    setFilters({
      search: '',
      dateFrom: '',
      dateTo: '',
      status: '',
      buildingId: scopeBuildingId || '',
      roomId: '',
      page: 1,
      pageSize: filters.pageSize,
    });
  };

  const renderStatusCell = (row: UnifiedHistoryRow) => {
    if (row.kind === 'REDACTED') {
      return (
        <ToneBadge
          tone="neutral"
          icon="Archive"
          label="Riwayat teredaksi"
        />
      );
    }
    if (row.kind === 'BLOCK') {
      return (
        <ToneBadge
          tone="unavailable"
          icon="Ban"
          label="Blokir ruangan"
        />
      );
    }
    if (row.kind === 'EXTERNAL') {
      return (
        <ToneBadge tone="info" icon="Info" label="Jadwal eksternal" />
      );
    }
    return (
      <div className="flex flex-col items-start gap-1.5">
        {row.letterStatus ? (
          <StatusBadge kind="letter" value={row.letterStatus} />
        ) : null}
        {row.bookingStatus ? (
          <StatusBadge kind="booking" value={row.bookingStatus} />
        ) : null}
      </div>
    );
  };

  const renderRowAction = React.useCallback(
    (row: UnifiedHistoryRow) => {
      if (row.kind === 'APPLICATION' && row.applicationId) {
        return (
          <Link
            href={`${detailBasePath}/${row.applicationId}`}
            className="btn btn-secondary min-h-[44px] px-3 py-1.5 text-[13px] no-underline md:min-h-[40px]"
          >
            <span>Buka Detail</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        );
      }
      if (row.kind === 'REDACTED') {
        return (
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<Eye className="h-4 w-4" />}
            onClick={() => openRedactedHistoryModal(row)}
          >
            Ringkasan
          </Button>
        );
      }
      return (
        <Button
          variant="secondary"
          size="sm"
          leadingIcon={<Eye className="h-4 w-4" />}
          onClick={() => openCalendarHistoryModal(row)}
        >
          Lihat Detail
        </Button>
      );
    },
    [detailBasePath, openRedactedHistoryModal, openCalendarHistoryModal],
  );

  const columns: DataTableColumn<UnifiedHistoryRow>[] = React.useMemo(
    () => [
      {
        id: 'timestamp',
        header: 'Referensi & Waktu',
        accessor: (row) => (
          <div className="min-w-0">
            <p className="mono-ref m-0 font-semibold text-[var(--text-primary)]">
              {row.reference}
            </p>
            <p className="tabular mt-0.5 mb-0 text-[12px] text-[var(--text-secondary)]">
              {formatWibDateTime(row.timestamp)}
            </p>
          </div>
        ),
      },
      {
        id: 'event',
        header: 'Kegiatan / Ringkasan',
        accessor: (row) => (
          <div className="min-w-0 max-w-[280px]">
            <p className="m-0 truncate font-semibold text-[var(--text-primary)]">
              {row.title}
            </p>
            <p className="mt-0.5 mb-0 line-clamp-2 text-[12px] text-[var(--text-secondary)]">
              {row.summary}
            </p>
          </div>
        ),
      },
      {
        id: 'room',
        header: 'Ruangan & Jadwal (WIB)',
        accessor: (row) => (
          <div className="min-w-0">
            <p className="m-0 font-medium text-[var(--text-primary)]">
              {row.roomName}
            </p>
            {row.buildingName ? (
              <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                {row.buildingName}
              </p>
            ) : null}
            <p className="tabular mt-0.5 mb-0 text-[12px] text-[var(--text-secondary)]">
              {formatWibInterval(row.startIso, row.endIso)}
            </p>
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status / Keputusan',
        accessor: renderStatusCell,
      },
      {
        id: 'action',
        header: 'Aksi',
        align: 'right',
        accessor: renderRowAction,
      },
    ],
    [renderRowAction],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-1">
        <h1 className="heading-2 text-[var(--text-primary)]">
          {title ?? defaultMeta.title}
        </h1>
        <p className="max-w-[70ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
          {description ?? defaultMeta.description}
        </p>
      </div>

      <DataTable
        caption="Tabel riwayat keputusan dan peminjaman"
        columns={columns}
        rows={pagedRows}
        getRowId={(r) => r.id}
        loading={loading}
        refetching={refetching}
        error={error}
        onRetry={() => void loadData()}
        emptyTitle={
          hasActiveFilters
            ? 'Tidak ada riwayat yang cocok dengan filter'
            : 'Belum ada riwayat tercatat'
        }
        emptyDescription={
          hasActiveFilters
            ? 'Coba ubah rentang tanggal, kata kunci, atau status untuk melihat riwayat lainnya.'
            : 'Riwayat keputusan dan jadwal akan tampil di sini setelah pengajuan diproses.'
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
            {/* Desktop filter controls (>=1024px) */}
            <div className="hidden grid-cols-12 items-end gap-3 lg:grid">
              <div className="col-span-4 min-w-0">
                <SearchInput
                  label="Cari referensi atau kegiatan"
                  value={searchInput}
                  onValueChange={setSearchInput}
                  debounceMs={0}
                  placeholder="Referensi, kegiatan, ruangan, atau ringkasan…"
                />
              </div>

              <div className="col-span-2 min-w-0">
                <Select
                  label="Status / Keputusan"
                  value={filters.status}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: e.target.value as HistoryStatusFilter,
                      page: 1,
                    }))
                  }
                  options={statusOptions}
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
                      ...buildings.map((b) => ({ value: b.id, label: b.name })),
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
                    ...visibleRooms.map((r) => ({ value: r.id, label: r.name })),
                  ]}
                />
              </div>

              <div
                className={
                  scopeBuildingId ? 'col-span-3 min-w-0' : 'col-span-2 min-w-0'
                }
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label
                    htmlFor="history-date-from"
                    className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
                  >
                    Dari Tanggal
                  </label>
                  <input
                    id="history-date-from"
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        dateFrom: e.target.value,
                        page: 1,
                      }))
                    }
                    className="field min-h-[44px] text-[16px] md:text-[14px]"
                  />
                </div>
              </div>
            </div>

            <div className="hidden flex-wrap items-end justify-between gap-3 lg:flex">
              <div className="flex min-w-[200px] flex-col gap-1.5">
                <label
                  htmlFor="history-date-to"
                  className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
                >
                  Sampai Tanggal
                </label>
                <input
                  id="history-date-to"
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      dateTo: e.target.value,
                      page: 1,
                    }))
                  }
                  className="field min-h-[44px] text-[16px] md:text-[14px]"
                />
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

            {/* Mobile search + drawer trigger (<1024px) */}
            <div className="flex flex-wrap items-end gap-2.5 lg:hidden">
              <div className="min-w-0 flex-1">
                <SearchInput
                  value={searchInput}
                  onValueChange={setSearchInput}
                  debounceMs={0}
                  placeholder="Cari referensi atau kegiatan…"
                />
              </div>
              <Button
                variant="secondary"
                leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
                onClick={() => {
                  setDraftFilters({ ...filters, search: searchInput });
                  setMobileFilterOpen(true);
                }}
              >
                Filter
                {activeChips.length > 0 ? ` (${activeChips.length})` : ''}
              </Button>
            </div>

            {activeChips.length > 0 ? (
              <div
                className="flex flex-wrap items-center gap-2 pt-1"
                aria-label="Filter riwayat aktif"
              >
                {activeChips.map((chip) => (
                  <FilterChip
                    key={chip.id}
                    label={chip.label}
                    onRemove={chip.onRemove}
                  />
                ))}
              </div>
            ) : null}
          </div>
        }
        renderMobileCard={(row) => (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="mono-ref m-0 text-[13px] font-semibold text-[var(--primary)]">
                  {row.reference}
                </p>
                <p className="mt-0.5 mb-0 text-[15px] font-semibold text-[var(--text-primary)]">
                  {row.title}
                </p>
                <p className="tabular mt-0.5 mb-0 text-[12px] text-[var(--text-secondary)]">
                  {formatWibDateTime(row.timestamp)}
                </p>
              </div>
            </div>

            <div className="space-y-0.5 text-[13px] text-[var(--text-secondary)]">
              <p className="m-0 font-medium text-[var(--text-primary)]">
                {row.roomName}
                {row.buildingName ? ` · ${row.buildingName}` : ''}
              </p>
              <p className="tabular m-0">
                {formatWibInterval(row.startIso, row.endIso)}
              </p>
              <p className="mt-1 mb-0">{row.summary}</p>
            </div>

            <div>{renderStatusCell(row)}</div>

            <div className="pt-1">{renderRowAction(row)}</div>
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

      <MobileFilterDrawer
        open={mobileFilterOpen}
        onOpenChange={setMobileFilterOpen}
        title="Filter Riwayat"
        activeCount={activeChips.length}
        onApply={() => {
          setSearchInput(draftFilters.search);
          setFilters({ ...draftFilters, page: 1 });
        }}
        onReset={() =>
          setDraftFilters((prev) => ({
            ...prev,
            search: '',
            dateFrom: '',
            dateTo: '',
            status: '',
            buildingId: scopeBuildingId || '',
            roomId: '',
            page: 1,
          }))
        }
      >
        <Select
          label="Status / Keputusan"
          value={draftFilters.status}
          onChange={(e) =>
            setDraftFilters((prev) => ({
              ...prev,
              status: e.target.value as HistoryStatusFilter,
            }))
          }
          options={statusOptions}
        />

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
            htmlFor="mobile-history-from"
            className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
          >
            Dari Tanggal (WIB)
          </label>
          <input
            id="mobile-history-from"
            type="date"
            value={draftFilters.dateFrom}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                dateFrom: e.target.value,
              }))
            }
            className="field min-h-[44px] text-[16px]"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor="mobile-history-to"
            className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
          >
            Sampai Tanggal (WIB)
          </label>
          <input
            id="mobile-history-to"
            type="date"
            value={draftFilters.dateTo}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                dateTo: e.target.value,
              }))
            }
            className="field min-h-[44px] text-[16px]"
          />
        </div>
      </MobileFilterDrawer>
    </div>
  );
}
