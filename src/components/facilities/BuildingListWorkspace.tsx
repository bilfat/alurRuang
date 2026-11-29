'use client';

// PRD Ref: L05, F05, M17, M23; Design Ref: §8.3, §10, §12.4, §12.5
// Shared dual-mode building management workspace reused across LOGAS/ASUS (L05)
// and Kemahasiswaan Fakultas (F05). Gates Tambah Gedung strictly by account permissions,
// opens MasterFormDrawer for quick create/edit, and checks dependencies via M17 before deactivation.

import * as React from 'react';
import Link from 'next/link';
import {
  Building2,
  ExternalLink,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import { isPastEndTime } from '@/lib/ui/date-time';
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

export interface BuildingListWorkspaceProps {
  roleMode: 'logas' | 'faculty';
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  basePath: string;
}

type StatusFilter = 'all' | 'active' | 'inactive';

export function BuildingListWorkspace({
  roleMode,
  scopeBuildingId,
  scopeFacultyId,
  basePath,
}: BuildingListWorkspaceProps) {
  const session = useOptionalAdminSession();
  const account = session?.account ?? null;
  const refreshSession = session?.refreshSession;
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
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  const [mobileFilterOpen, setMobileFilterOpen] = React.useState(false);
  const [draftStatus, setDraftStatus] = React.useState<StatusFilter>('all');

  const canCreateBuilding = React.useMemo(() => {
    if (!account || !account.is_active) return false;
    if (roleMode === 'logas') {
      return (
        account.role === 'LOGAS' &&
        account.assignment.can_create_public_buildings === true
      );
    }
    return (
      account.role === 'FACULTY' && account.assignment.unit_ids.length > 0
    );
  }, [account, roleMode]);

  // Single centralized search debounce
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
          : 'Daftar gedung belum dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, [scopeBuildingId, scopeFacultyId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  const activeRoomCountByBuilding = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rooms) {
      if (r.is_active) {
        map.set(r.building_id, (map.get(r.building_id) ?? 0) + 1);
      }
    }
    return map;
  }, [rooms]);

  const activeDepCountByBuilding = React.useMemo(() => {
    const now = new Date().toISOString();
    const map = new Map<string, number>();
    for (const app of activeApps) {
      if (app.request_lifecycle === 'ACTIVE' && !isPastEndTime(app.end_iso, now)) {
        map.set(app.building_id, (map.get(app.building_id) ?? 0) + 1);
      }
    }
    return map;
  }, [activeApps]);

  const filteredBuildings = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return buildings.filter((b) => {
      if (scopeBuildingId && b.id !== scopeBuildingId) return false;
      if (statusFilter === 'active' && !b.is_active) return false;
      if (statusFilter === 'inactive' && b.is_active) return false;
      if (q) {
        const hay = `${b.code} ${b.name} ${b.location} ${b.owner_unit_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [buildings, scopeBuildingId, statusFilter, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredBuildings.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedBuildings = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredBuildings.slice(start, start + pageSize);
  }, [filteredBuildings, safePage, pageSize]);

  const openCreateDrawer = () => {
    openOverlay('master-form-drawer', {
      mode: 'building-create',
      roleMode,
      basePath,
      activeBuildingId: scopeBuildingId,
      activeFacultyId: scopeFacultyId,
      onDirtyChange: setIsDirty,
      onSaved: () => {
        void refreshSession?.();
        void loadData();
      },
    });
  };

  const openEditDrawer = React.useCallback(
    (building: Building) => {
      openOverlay('master-form-drawer', {
        mode: 'building-edit',
        roleMode,
        basePath,
        buildingId: building.id,
        activeBuildingId: scopeBuildingId,
        activeFacultyId: scopeFacultyId,
        onDirtyChange: setIsDirty,
        onSaved: () => {
          void refreshSession?.();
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
      refreshSession,
      loadData,
    ],
  );

  const openToggleStatusModal = React.useCallback(
    (building: Building) => {
      const nextActive = !building.is_active;
      const depApps = activeDepCountByBuilding.get(building.id) ?? 0;
      const activeRooms = activeRoomCountByBuilding.get(building.id) ?? 0;

      openOverlay('deactivate-confirm', {
        entityLabel: 'Gedung',
        entityName: `${building.name} (${building.code})`,
        actionLabel: nextActive ? 'Aktifkan' : 'Nonaktifkan',
        title: nextActive ? 'Aktifkan gedung' : 'Nonaktifkan gedung',
        description: nextActive
          ? 'Gedung yang diaktifkan akan tampil kembali dalam pengelolaan dan katalog sesuai status ruangannya.'
          : 'Gedung nonaktif tidak menerima pengajuan baru. Sistem memblokir penonaktifan bila masih ada pengajuan atau booking aktif.',
        dependencies: nextActive
          ? []
          : [
              ...(depApps > 0
                ? [
                    {
                      label: 'Pengajuan atau booking aktif yang belum selesai',
                      count: depApps,
                      blocking: true,
                    },
                  ]
                : []),
              ...(activeRooms > 0
                ? [
                    {
                      label: 'Ruangan aktif terdaftar di gedung ini',
                      count: activeRooms,
                      blocking: false,
                    },
                  ]
                : []),
            ],
        requireReason: !nextActive,
        reasonLabel: 'Alasan penonaktifan',
        onConfirm: async () => {
          await api.admin.updateBuilding(building.id, {
            is_active: nextActive,
            expected_version: building.version,
          });
          toast({
            tone: 'success',
            title: nextActive ? 'Gedung diaktifkan' : 'Gedung dinonaktifkan',
            message: `${building.name} kini berstatus ${nextActive ? 'Aktif' : 'Nonaktif'}.`,
          });
          await refreshSession?.();
          await loadData();
        },
      });
    },
    [
      activeDepCountByBuilding,
      activeRoomCountByBuilding,
      openOverlay,
      toast,
      refreshSession,
      loadData,
    ],
  );

  const activeFilterCount =
    (debouncedSearch.trim() ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0);

  const resetAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('all');
    setPage(1);
  };

  const columns: DataTableColumn<Building>[] = React.useMemo(
    () => [
      {
        id: 'building',
        header: 'Gedung & Kode',
        accessor: (row) => (
          <div className="min-w-0">
            <Link
              href={`${basePath}/gedung/${row.id}`}
              className="block truncate font-semibold text-[var(--text-primary)] no-underline hover:text-[var(--primary)] hover:underline"
            >
              {row.name}
            </Link>
            <span className="mono-ref text-[12px] text-[var(--text-secondary)]">
              {row.code}
            </span>
          </div>
        ),
      },
      {
        id: 'location',
        header: 'Lokasi',
        accessor: (row) => (
          <span className="block max-w-[220px] truncate text-[13px] text-[var(--text-secondary)]">
            {row.location}
          </span>
        ),
      },
      {
        id: 'rooms',
        header: 'Ruangan Aktif',
        numeric: true,
        accessor: (row) => (
          <span className="tabular font-semibold text-[var(--text-primary)]">
            {activeRoomCountByBuilding.get(row.id) ?? 0}
          </span>
        ),
      },
      {
        id: 'owner',
        header: 'Unit Pemilik',
        accessor: (row) => (
          <span className="text-[13px] text-[var(--text-secondary)]">
            {row.owner_unit_name || '—'}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        accessor: (row) => (
          <ToneBadge
            tone={row.is_active ? 'success' : 'neutral'}
            icon={row.is_active ? 'Check' : 'Archive'}
            label={row.is_active ? 'Aktif' : 'Nonaktif'}
          />
        ),
      },
      {
        id: 'actions',
        header: 'Aksi',
        align: 'right',
        accessor: (row) => (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Pencil className="h-3.5 w-3.5" />}
              onClick={() => openEditDrawer(row)}
            >
              Edit di Drawer
            </Button>
            <Link
              href={`${basePath}/gedung/${row.id}`}
              className="btn btn-ghost min-h-[44px] px-2.5 py-1.5 text-[13px] no-underline md:min-h-[36px]"
            >
              <span>Buka Detail</span>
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
    [basePath, activeRoomCountByBuilding, openEditDrawer, openToggleStatusModal],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Manajemen Gedung
          </h1>
          <p className="max-w-[70ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {roleMode === 'logas'
              ? 'Kelola data gedung fasilitas umum dalam cakupan penugasan Anda, termasuk status aktif dan daftar ruangan.'
              : 'Kelola gedung milik fakultas Anda, status operasional, serta ruangan yang tersedia bagi pemohon.'}
          </p>
        </div>

        {canCreateBuilding ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              leadingIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateDrawer}
            >
              Tambah Gedung
            </Button>
            <Link
              href={`${basePath}/gedung/baru`}
              className="btn btn-secondary min-h-[44px] px-3.5 py-2 text-[14px] no-underline md:min-h-[40px]"
            >
              <span>Formulir Penuh</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-[240px]">
            <SearchInput
              label="Cari gedung"
              value={searchInput}
              onValueChange={setSearchInput}
              debounceMs={0}
              placeholder="Cari nama, kode, atau lokasi gedung…"
            />
          </div>

          <div className="hidden w-[180px] sm:block">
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

          <div className="sm:hidden">
            <Button
              variant="secondary"
              leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
              onClick={() => {
                setDraftStatus(statusFilter);
                setMobileFilterOpen(true);
              }}
            >
              Filter{statusFilter !== 'all' ? ' (1)' : ''}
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
        caption="Daftar gedung yang dikelola"
        columns={columns}
        rows={pagedBuildings}
        getRowId={(r) => r.id}
        loading={loading}
        emptyTitle="Belum ada gedung yang sesuai"
        emptyDescription={
          activeFilterCount > 0
            ? 'Tidak ada gedung yang cocok dengan filter pencarian Anda.'
            : canCreateBuilding
              ? 'Tambahkan gedung pertama untuk mulai mengelola ruangan dan jadwal.'
              : 'Belum ada gedung yang ditugaskan kepada akun Anda.'
        }
        emptyAction={
          activeFilterCount > 0 ? (
            <Button variant="secondary" onClick={resetAllFilters}>
              Reset Filter
            </Button>
          ) : canCreateBuilding ? (
            <Button
              variant="primary"
              leadingIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateDrawer}
            >
              Tambah Gedung
            </Button>
          ) : undefined
        }
        renderMobileCard={(row) => (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Building2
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
                  {row.location}
                </p>
              </div>
              <ToneBadge
                tone={row.is_active ? 'success' : 'neutral'}
                label={row.is_active ? 'Aktif' : 'Nonaktif'}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
              <span>{row.owner_unit_name || '—'}</span>
              <span className="tabular font-medium text-[var(--text-primary)]">
                {activeRoomCountByBuilding.get(row.id) ?? 0} ruangan aktif
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Pencil className="h-4 w-4" />}
                onClick={() => openEditDrawer(row)}
              >
                Edit di Drawer
              </Button>
              <Link
                href={`${basePath}/gedung/${row.id}`}
                className="btn btn-secondary min-h-[44px] justify-center text-[13px] no-underline"
              >
                <span>Buka Detail</span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<Power className="h-4 w-4" />}
                onClick={() => openToggleStatusModal(row)}
              >
                {row.is_active ? 'Nonaktifkan' : 'Aktifkan'}
              </Button>
            </div>
          </div>
        )}
      />

      {!loading && filteredBuildings.length > 0 ? (
        <Pagination
          page={safePage}
          pageSize={pageSize}
          total={filteredBuildings.length}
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
        title="Filter Gedung"
        activeCount={draftStatus !== 'all' ? 1 : 0}
        onApply={() => {
          setStatusFilter(draftStatus);
          setPage(1);
        }}
        onReset={() => {
          setDraftStatus('all');
          setStatusFilter('all');
          setPage(1);
        }}
      >
        <Select
          label="Status Gedung"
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
