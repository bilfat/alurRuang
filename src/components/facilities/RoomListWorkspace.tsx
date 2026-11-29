'use client';

// PRD Ref: L07, F07, M17, M23; Design Ref: §8.3, §10, §12.4, §12.5
// Shared dual-mode Room management workspace reused across LOGAS/ASUS (L07)
// and Kemahasiswaan Fakultas (F07). Supports building/capacity/amenity/status filters,
// single centralized search debounce, MasterFormDrawer quick actions, and M17 deactivation guard.

import * as React from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  DoorOpen,
  ExternalLink,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  SlidersHorizontal,
  SlidersVertical,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { getDbSnapshot, subscribeDb } from '@/lib/engine/db';
import { formatCapacity, isPastEndTime } from '@/lib/ui/date-time';
import { useOptionalAdminSession } from '@/components/shell/AdminSessionContext';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  Button,
  DataTable,
  ErrorState,
  FilterChip,
  Pagination,
  SearchInput,
  Select,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { Application, Building, Room } from '@/types/domain';

export interface RoomListWorkspaceProps {
  roleMode: 'logas' | 'faculty';
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  basePath: string;
}

type StatusFilter = 'all' | 'active' | 'inactive';

const MIN_CAPACITY_OPTIONS = [
  { value: '', label: 'Semua kapasitas' },
  { value: '20', label: 'Minimal 20 orang' },
  { value: '50', label: 'Minimal 50 orang' },
  { value: '100', label: 'Minimal 100 orang' },
  { value: '250', label: 'Minimal 250 orang' },
];

export function RoomListWorkspace({
  roleMode,
  scopeBuildingId,
  scopeFacultyId,
  basePath,
}: RoomListWorkspaceProps) {
  const session = useOptionalAdminSession();
  const setIsDirty = session?.setIsDirty;
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [activeApps, setActiveApps] = React.useState<Application[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [buildingFilter, setBuildingFilter] = React.useState(
    scopeBuildingId ?? '',
  );
  const [minCapacity, setMinCapacity] = React.useState('');
  const [amenityFilter, setAmenityFilter] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  const [mobileFilterOpen, setMobileFilterOpen] = React.useState(false);
  const [draftBuilding, setDraftBuilding] = React.useState(buildingFilter);
  const [draftMinCap, setDraftMinCap] = React.useState(minCapacity);
  const [draftAmenity, setDraftAmenity] = React.useState(amenityFilter);
  const [draftStatus, setDraftStatus] = React.useState<StatusFilter>(statusFilter);

  React.useEffect(() => {
    setBuildingFilter(scopeBuildingId ?? '');
    setPage(1);
  }, [scopeBuildingId]);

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

  const loadData = React.useCallback(async () => {
    setError(null);
    try {
      const [bldRes, roomRes, appRes] = await Promise.all([
        api.admin.listBuildings({
          unit_id: scopeFacultyId || undefined,
          status: 'all',
        }),
        api.admin.listRooms({
          building_id: scopeBuildingId || undefined,
          unit_id: scopeFacultyId || undefined,
          status: 'all',
        }),
        api.admin.listApplications({
          building_id: scopeBuildingId || undefined,
          unit_id: scopeFacultyId || undefined,
          request_lifecycle: 'ACTIVE',
          page: 1,
          page_size: 50,
        }),
      ]);
      setBuildings(bldRes.items);
      setRooms(roomRes.items);
      setActiveApps(appRes.items);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Daftar ruangan belum dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, [scopeBuildingId, scopeFacultyId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  const amenityOptions = React.useMemo(() => {
    const set = new Set<string>(getDbSnapshot().globalConfig.amenities_catalog);
    for (const r of rooms) {
      for (const a of r.amenities) set.add(a);
    }
    return [
      { value: '', label: 'Semua fasilitas' },
      ...Array.from(set).map((a) => ({ value: a, label: a })),
    ];
  }, [rooms]);

  const buildingMap = React.useMemo(
    () => new Map(buildings.map((b) => [b.id, b])),
    [buildings],
  );

  const activeDepCountByRoom = React.useMemo(() => {
    const now = new Date().toISOString();
    const map = new Map<string, number>();
    for (const app of activeApps) {
      if (app.request_lifecycle === 'ACTIVE' && !isPastEndTime(app.end_iso, now)) {
        map.set(app.room_id, (map.get(app.room_id) ?? 0) + 1);
      }
    }
    return map;
  }, [activeApps]);

  const filteredRooms = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const capNum = minCapacity ? Number(minCapacity) : 0;

    return rooms.filter((r) => {
      if (buildingFilter && r.building_id !== buildingFilter) return false;
      if (capNum > 0 && r.capacity < capNum) return false;
      if (amenityFilter && !r.amenities.includes(amenityFilter)) return false;
      if (statusFilter === 'active' && !r.is_active) return false;
      if (statusFilter === 'inactive' && r.is_active) return false;
      if (q) {
        const bName = r.building_name ?? buildingMap.get(r.building_id)?.name ?? '';
        const hay = `${r.code} ${r.name} ${bName} ${r.amenities.join(' ')} ${r.floor ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    rooms,
    buildingFilter,
    minCapacity,
    amenityFilter,
    statusFilter,
    debouncedSearch,
    buildingMap,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRooms.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRooms = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRooms.slice(start, start + pageSize);
  }, [filteredRooms, safePage, pageSize]);

  const openCreateDrawer = () => {
    openOverlay('master-form-drawer', {
      mode: 'room-create',
      roleMode,
      basePath,
      initialBuildingId: scopeBuildingId || buildingFilter || undefined,
      activeBuildingId: scopeBuildingId,
      activeFacultyId: scopeFacultyId,
      onDirtyChange: setIsDirty,
      onSaved: () => {
        void loadData();
      },
    });
  };

  const openEditDrawer = React.useCallback(
    (room: Room) => {
      openOverlay('master-form-drawer', {
        mode: 'room-edit',
        roleMode,
        basePath,
        roomId: room.id,
        activeBuildingId: scopeBuildingId,
        activeFacultyId: scopeFacultyId,
        onDirtyChange: setIsDirty,
        onSaved: () => {
          void loadData();
        },
      });
    },
    [
      openOverlay,
      roleMode,
      basePath,
      scopeBuildingId,
      scopeFacultyId,
      setIsDirty,
      loadData,
    ],
  );

  const openRulesDrawer = React.useCallback(
    (room: Room) => {
      openOverlay('master-form-drawer', {
        mode: 'room-rules',
        roleMode,
        basePath,
        roomId: room.id,
        activeBuildingId: scopeBuildingId,
        activeFacultyId: scopeFacultyId,
        onDirtyChange: setIsDirty,
        onSaved: () => {
          void loadData();
        },
      });
    },
    [
      openOverlay,
      roleMode,
      basePath,
      scopeBuildingId,
      scopeFacultyId,
      setIsDirty,
      loadData,
    ],
  );

  const openToggleStatusModal = React.useCallback(
    (room: Room) => {
      const nextActive = !room.is_active;
      const depApps = activeDepCountByRoom.get(room.id) ?? 0;

      openOverlay('deactivate-confirm', {
        entityLabel: 'Ruangan',
        entityName: `${room.name} (${room.code})`,
        actionLabel: nextActive ? 'Aktifkan' : 'Nonaktifkan',
        title: nextActive ? 'Aktifkan ruangan' : 'Nonaktifkan ruangan',
        description: nextActive
          ? 'Ruangan akan tampil kembali di katalog dan dapat diajukan sesuai aturan jam operasional.'
          : 'Ruangan nonaktif tidak menerima pengajuan baru. Penonaktifan diblokir jika masih terdapat pengajuan atau booking aktif.',
        dependencies: nextActive
          ? []
          : depApps > 0
            ? [
                {
                  label: 'Pengajuan atau booking aktif yang belum selesai',
                  count: depApps,
                  blocking: true,
                },
              ]
            : [],
        requireReason: !nextActive,
        reasonLabel: 'Alasan penonaktifan',
        onConfirm: async () => {
          await api.admin.updateRoom(room.id, {
            is_active: nextActive,
            is_bookable: nextActive ? true : false,
            expected_version: room.version,
          });
          toast({
            tone: 'success',
            title: nextActive ? 'Ruangan diaktifkan' : 'Ruangan dinonaktifkan',
            message: `${room.name} kini berstatus ${nextActive ? 'Aktif' : 'Nonaktif'}.`,
          });
          await loadData();
        },
      });
    },
    [activeDepCountByRoom, openOverlay, toast, loadData],
  );

  const activeFilterCount =
    (debouncedSearch.trim() ? 1 : 0) +
    (!scopeBuildingId && buildingFilter ? 1 : 0) +
    (minCapacity ? 1 : 0) +
    (amenityFilter ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0);

  const resetAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    if (!scopeBuildingId) setBuildingFilter('');
    setMinCapacity('');
    setAmenityFilter('');
    setStatusFilter('all');
    setPage(1);
  };

  const columns: DataTableColumn<Room>[] = React.useMemo(
    () => [
      {
        id: 'room',
        header: 'Ruangan & Kode',
        accessor: (row) => (
          <div className="min-w-0">
            <Link
              href={`${basePath}/ruangan/${row.id}`}
              className="block truncate font-semibold text-[var(--text-primary)] no-underline hover:text-[var(--primary)] hover:underline"
            >
              {row.name}
            </Link>
            <span className="mono-ref text-[12px] text-[var(--text-secondary)]">
              {row.code}
              {row.floor ? ` · ${row.floor}` : ''}
            </span>
          </div>
        ),
      },
      {
        id: 'building',
        header: 'Gedung',
        accessor: (row) => (
          <span className="text-[13px] text-[var(--text-secondary)]">
            {row.building_name ?? buildingMap.get(row.building_id)?.name ?? '—'}
          </span>
        ),
      },
      {
        id: 'capacity',
        header: 'Kapasitas',
        numeric: true,
        accessor: (row) => (
          <span className="tabular font-semibold text-[var(--text-primary)]">
            {formatCapacity(row.capacity)}
          </span>
        ),
      },
      {
        id: 'amenities',
        header: 'Fasilitas',
        accessor: (row) => (
          <div className="flex max-w-[200px] flex-wrap gap-1">
            {row.amenities.slice(0, 2).map((a) => (
              <span
                key={a}
                className="rounded-full bg-[var(--slate-100)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
              >
                {a}
              </span>
            ))}
            {row.amenities.length > 2 ? (
              <span className="tabular rounded-full bg-[var(--slate-100)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                +{row.amenities.length - 2}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        accessor: (row) => (
          <ToneBadge
            tone={row.is_active && row.is_bookable ? 'success' : 'neutral'}
            icon={row.is_active ? 'Check' : 'Archive'}
            label={
              row.is_active
                ? row.is_bookable
                  ? 'Aktif'
                  : 'Aktif (Tutup booking)'
                : 'Nonaktif'
            }
          />
        ),
      },
      {
        id: 'actions',
        header: 'Aksi',
        align: 'right',
        accessor: (row) => (
          <div className="flex flex-wrap items-center justify-end gap-1">
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Pencil className="h-3.5 w-3.5" />}
              onClick={() => openEditDrawer(row)}
            >
              Edit di Drawer
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<SlidersVertical className="h-3.5 w-3.5" />}
              onClick={() => openRulesDrawer(row)}
            >
              Atur Aturan
            </Button>
            <Link
              href={`${basePath}/kalender?room=${encodeURIComponent(row.id)}`}
              className="btn btn-ghost min-h-[44px] px-2.5 py-1.5 text-[13px] no-underline md:min-h-[36px]"
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kalender</span>
            </Link>
            <Link
              href={`${basePath}/ruangan/${row.id}`}
              className="btn btn-ghost min-h-[44px] px-2.5 py-1.5 text-[13px] no-underline md:min-h-[36px]"
            >
              <span>Detail</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Power className="h-3.5 w-3.5" />}
              onClick={() => openToggleStatusModal(row)}
            >
              {row.is_active ? 'Nonaktifkan' : 'Aktifkan'}
            </Button>
          </div>
        ),
      },
    ],
    [
      basePath,
      buildingMap,
      openEditDrawer,
      openRulesDrawer,
      openToggleStatusModal,
    ],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Manajemen Ruangan
          </h1>
          <p className="max-w-[70ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Kelola kapasitas, fasilitas, jam operasional, dan status publikasi
            ruangan pada gedung yang Anda kelola.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            leadingIcon={<Plus className="h-4 w-4" />}
            onClick={openCreateDrawer}
            disabled={buildings.length === 0}
          >
            Tambah Ruangan
          </Button>
          {buildings.length > 0 ? (
            <Link
              href={`${basePath}/ruangan/baru${scopeBuildingId ? `?building=${encodeURIComponent(scopeBuildingId)}` : ''}`}
              className="btn btn-secondary min-h-[44px] px-3.5 py-2 text-[14px] no-underline md:min-h-[40px]"
            >
              <span>Formulir Penuh</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-[220px]">
            <SearchInput
              label="Cari ruangan"
              value={searchInput}
              onValueChange={setSearchInput}
              debounceMs={0}
              placeholder="Cari nama, kode, lantai, atau fasilitas…"
            />
          </div>

          {!scopeBuildingId ? (
            <div className="hidden w-[200px] lg:block">
              <Select
                label="Gedung"
                value={buildingFilter}
                onChange={(e) => {
                  setBuildingFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'Semua gedung' },
                  ...buildings.map((b) => ({ value: b.id, label: b.name })),
                ]}
              />
            </div>
          ) : null}

          <div className="hidden w-[170px] md:block">
            <Select
              label="Kapasitas Min."
              value={minCapacity}
              onChange={(e) => {
                setMinCapacity(e.target.value);
                setPage(1);
              }}
              options={MIN_CAPACITY_OPTIONS}
            />
          </div>

          <div className="hidden w-[170px] xl:block">
            <Select
              label="Fasilitas"
              value={amenityFilter}
              onChange={(e) => {
                setAmenityFilter(e.target.value);
                setPage(1);
              }}
              options={amenityOptions}
            />
          </div>

          <div className="hidden w-[150px] md:block">
            <Select
              label="Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'Semua status' },
                { value: 'active', label: 'Aktif' },
                { value: 'inactive', label: 'Nonaktif' },
              ]}
            />
          </div>

          <div className="xl:hidden">
            <Button
              variant="secondary"
              leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
              onClick={() => {
                setDraftBuilding(buildingFilter);
                setDraftMinCap(minCapacity);
                setDraftAmenity(amenityFilter);
                setDraftStatus(statusFilter);
                setMobileFilterOpen(true);
              }}
            >
              Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Button>
          </div>
        </div>

        {activeFilterCount > 0 ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {debouncedSearch.trim() ? (
              <FilterChip
                label={`Cari: ${debouncedSearch.trim()}`}
                onRemove={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
              />
            ) : null}
            {!scopeBuildingId && buildingFilter ? (
              <FilterChip
                label={`Gedung: ${buildingMap.get(buildingFilter)?.name ?? buildingFilter}`}
                onRemove={() => {
                  setBuildingFilter('');
                  setPage(1);
                }}
              />
            ) : null}
            {minCapacity ? (
              <FilterChip
                label={`Kapasitas: >= ${minCapacity} orang`}
                onRemove={() => {
                  setMinCapacity('');
                  setPage(1);
                }}
              />
            ) : null}
            {amenityFilter ? (
              <FilterChip
                label={`Fasilitas: ${amenityFilter}`}
                onRemove={() => {
                  setAmenityFilter('');
                  setPage(1);
                }}
              />
            ) : null}
            {statusFilter !== 'all' ? (
              <FilterChip
                label={`Status: ${statusFilter === 'active' ? 'Aktif' : 'Nonaktif'}`}
                onRemove={() => {
                  setStatusFilter('all');
                  setPage(1);
                }}
              />
            ) : null}
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[13px] font-medium text-[var(--primary)] hover:bg-[var(--surface-hover)] md:min-h-[36px]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset semua</span>
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void loadData()} />
      ) : null}

      <DataTable
        caption="Daftar ruangan yang dikelola"
        columns={columns}
        rows={pagedRooms}
        getRowId={(r) => r.id}
        loading={loading}
        emptyTitle="Tidak ada ruangan yang sesuai"
        emptyDescription={
          activeFilterCount > 0
            ? 'Coba ubah atau hapus sebagian filter untuk menampilkan ruangan lain.'
            : 'Belum ada ruangan terdaftar pada cakupan gedung ini.'
        }
        emptyAction={
          activeFilterCount > 0 ? (
            <Button variant="secondary" onClick={resetAllFilters}>
              Reset Filter
            </Button>
          ) : buildings.length > 0 ? (
            <Button
              variant="primary"
              leadingIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateDrawer}
            >
              Tambah Ruangan
            </Button>
          ) : undefined
        }
        renderMobileCard={(row) => (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <DoorOpen
                    className="h-4 w-4 shrink-0 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span className="mono-ref text-[12px] font-semibold text-[var(--text-secondary)]">
                    {row.code}
                  </span>
                </div>
                <p className="mt-0.5 mb-0 text-[15px] font-semibold text-[var(--text-primary)]">
                  {row.name}
                </p>
                <p className="mt-0.5 mb-0 text-[13px] text-[var(--text-secondary)]">
                  {row.building_name ??
                    buildingMap.get(row.building_id)?.name ??
                    '—'}{' '}
                  ·{' '}
                  <span className="tabular font-medium text-[var(--text-primary)]">
                    {formatCapacity(row.capacity)}
                  </span>
                </p>
              </div>
              <ToneBadge
                tone={row.is_active ? 'success' : 'neutral'}
                label={row.is_active ? 'Aktif' : 'Nonaktif'}
              />
            </div>

            {row.amenities.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {row.amenities.slice(0, 4).map((a) => (
                  <span
                    key={a}
                    className="rounded-full bg-[var(--slate-100)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    {a}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Pencil className="h-4 w-4" />}
                onClick={() => openEditDrawer(row)}
              >
                Edit di Drawer
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<SlidersVertical className="h-4 w-4" />}
                onClick={() => openRulesDrawer(row)}
              >
                Atur Aturan
              </Button>
              <Link
                href={`${basePath}/kalender?room=${encodeURIComponent(row.id)}`}
                className="btn btn-ghost min-h-[44px] justify-center text-[13px] no-underline"
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>Kalender</span>
              </Link>
              <Link
                href={`${basePath}/ruangan/${row.id}`}
                className="btn btn-ghost min-h-[44px] justify-center text-[13px] no-underline"
              >
                <span>Detail</span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              leadingIcon={<Power className="h-4 w-4" />}
              onClick={() => openToggleStatusModal(row)}
            >
              {row.is_active ? 'Nonaktifkan Ruangan' : 'Aktifkan Ruangan'}
            </Button>
          </div>
        )}
      />

      {!loading && filteredRooms.length > 0 ? (
        <Pagination
          page={safePage}
          pageSize={pageSize}
          total={filteredRooms.length}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      ) : null}

      <MobileFilterDrawer
        open={mobileFilterOpen}
        onOpenChange={setMobileFilterOpen}
        title="Filter Ruangan"
        onApply={() => {
          if (!scopeBuildingId) setBuildingFilter(draftBuilding);
          setMinCapacity(draftMinCap);
          setAmenityFilter(draftAmenity);
          setStatusFilter(draftStatus);
          setPage(1);
        }}
        onReset={() => {
          setDraftBuilding(scopeBuildingId ?? '');
          setDraftMinCap('');
          setDraftAmenity('');
          setDraftStatus('all');
          resetAllFilters();
        }}
      >
        {!scopeBuildingId ? (
          <Select
            label="Gedung"
            value={draftBuilding}
            onChange={(e) => setDraftBuilding(e.target.value)}
            options={[
              { value: '', label: 'Semua gedung' },
              ...buildings.map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
        ) : null}
        <Select
          label="Kapasitas Minimum"
          value={draftMinCap}
          onChange={(e) => setDraftMinCap(e.target.value)}
          options={MIN_CAPACITY_OPTIONS}
        />
        <Select
          label="Fasilitas"
          value={draftAmenity}
          onChange={(e) => setDraftAmenity(e.target.value)}
          options={amenityOptions}
        />
        <Select
          label="Status Ruangan"
          value={draftStatus}
          onChange={(e) => setDraftStatus(e.target.value as StatusFilter)}
          options={[
            { value: 'all', label: 'Semua status' },
            { value: 'active', label: 'Aktif' },
            { value: 'inactive', label: 'Nonaktif' },
          ]}
        />
      </MobileFilterDrawer>
    </div>
  );
}
