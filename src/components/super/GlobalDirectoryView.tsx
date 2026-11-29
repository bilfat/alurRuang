'use client';

// PRD Ref: S07, M28; Design Ref: §8.3, §10, §12.3, §12.6
// Strictly read-only Global Facility Directory for Super Admin:
// filterable by type, unit, building, status, and orphan assignment;
// highlights orphan buildings (Gedung Serbaguna Barat), row click -> M28,
// CTA Kelola Assignment -> S04. Zero operational booking or room CRUD.

import * as React from 'react';
import Link from 'next/link';
import {
  Building2,
  Eye,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import { formatCapacity } from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import {
  AlertBanner,
  Button,
  Checkbox,
  DataTable,
  FilterChip,
  Pagination,
  SearchInput,
  Select,
  Tabs,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { Building, FacilityType, Room, Unit } from '@/types/domain';

type BuildingRow = Building & { manager_count: number; room_count: number };
type RoomRow = Room & { manager_count: number };
type DirectoryTab = 'buildings' | 'rooms';
type StatusFilter = 'all' | 'active' | 'inactive';

export function GlobalDirectoryView() {
  const { openOverlay } = useOverlay();

  const [buildings, setBuildings] = React.useState<BuildingRow[]>([]);
  const [rooms, setRooms] = React.useState<RoomRow[]>([]);
  const [units, setUnits] = React.useState<Unit[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [activeTab, setActiveTab] = React.useState<DirectoryTab>('buildings');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState<'' | FacilityType>('');
  const [unitFilter, setUnitFilter] = React.useState('');
  const [buildingFilter, setBuildingFilter] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [orphanOnly, setOrphanOnly] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  // Mobile drawer drafts
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [draftType, setDraftType] = React.useState<'' | FacilityType>('');
  const [draftUnit, setDraftUnit] = React.useState('');
  const [draftBuilding, setDraftBuilding] = React.useState('');
  const [draftStatus, setDraftStatus] = React.useState<StatusFilter>('all');
  const [draftOrphanOnly, setDraftOrphanOnly] = React.useState(false);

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

  const loadDirectory = React.useCallback(async () => {
    setError(null);
    try {
      const [dirRes, unitRes] = await Promise.all([
        api.super.listGlobalDirectory(),
        api.super.listUnits(),
      ]);
      setBuildings(dirRes.buildings);
      setRooms(dirRes.rooms);
      setUnits(unitRes.items);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Direktori global fasilitas tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadDirectory();
  }, [loadDirectory, refreshTick]);

  const buildingMap = React.useMemo(
    () => new Map(buildings.map((b) => [b.id, b])),
    [buildings],
  );
  const unitMap = React.useMemo(
    () => new Map(units.map((u) => [u.id, u])),
    [units],
  );

  const orphanCount = React.useMemo(
    () => buildings.filter((b) => b.is_active && b.manager_count === 0).length,
    [buildings],
  );

  const filteredBuildings = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return buildings.filter((b) => {
      if (typeFilter && b.facility_type !== typeFilter) return false;
      if (unitFilter && b.owner_unit_id !== unitFilter) return false;
      if (buildingFilter && b.id !== buildingFilter) return false;
      if (statusFilter === 'active' && !b.is_active) return false;
      if (statusFilter === 'inactive' && b.is_active) return false;
      if (orphanOnly && b.manager_count > 0) return false;
      if (q) {
        const hay = `${b.code} ${b.name} ${b.location} ${b.owner_unit_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    buildings,
    typeFilter,
    unitFilter,
    buildingFilter,
    statusFilter,
    orphanOnly,
    debouncedSearch,
  ]);

  const filteredRooms = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rooms.filter((r) => {
      if (typeFilter && r.facility_type !== typeFilter) return false;
      if (unitFilter && r.owner_unit_id !== unitFilter) return false;
      if (buildingFilter && r.building_id !== buildingFilter) return false;
      if (statusFilter === 'active' && !r.is_active) return false;
      if (statusFilter === 'inactive' && r.is_active) return false;
      if (orphanOnly && r.manager_count > 0) return false;
      if (q) {
        const hay =
          `${r.code} ${r.name} ${r.building_name ?? ''} ${r.owner_unit_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    rooms,
    typeFilter,
    unitFilter,
    buildingFilter,
    statusFilter,
    orphanOnly,
    debouncedSearch,
  ]);

  const openBuildingPreview = React.useCallback(
    async (bld: BuildingRow) => {
      let detail: Building = bld;
      try {
        const res = await api.admin.getBuilding(bld.id);
        detail = res.data;
      } catch {
        // Fallback to row
      }
      openOverlay('readonly-reference', {
        mode: 'facility',
        title: detail.name,
        subtitle: `${detail.code} · ${detail.facility_type === 'PUBLIC' ? 'Fasilitas Umum' : 'Fasilitas Fakultas'}`,
        badges: [
          {
            label: detail.is_active ? 'Aktif' : 'Nonaktif',
            tone: detail.is_active ? 'success' : 'neutral',
          },
          ...(bld.manager_count === 0
            ? [
                {
                  label: 'Belum ada pengelola',
                  tone: 'warning' as const,
                },
              ]
            : []),
        ],
        photoUrl: detail.photo_url ?? null,
        photoAlt: detail.photo_alt ?? detail.name,
        notice:
          'Akses Super Admin pada direktori global bersifat hanya baca. Pengelolaan ruangan atau penugasan pengelola dilakukan melalui modul Assignment.',
        items: [
          { label: 'Kode Gedung', value: detail.code, monospace: true },
          {
            label: 'Unit Pemilik',
            value:
              detail.owner_unit_name ||
              unitMap.get(detail.owner_unit_id)?.name ||
              detail.owner_unit_id,
          },
          { label: 'Lokasi', value: detail.location },
          {
            label: 'Pengelola Aktif',
            value:
              bld.manager_count > 0
                ? `${bld.manager_count} petugas`
                : 'Belum ada pengelola',
          },
          { label: 'Jumlah Ruangan', value: `${bld.room_count} ruangan` },
          {
            label: 'Deskripsi',
            value: detail.description,
            fullWidth: true,
          },
        ],
        actions:
          bld.manager_count === 0
            ? [
                {
                  label: 'Kelola Assignment',
                  href: '/admin/super/assignment?tab=orphan',
                  variant: 'primary',
                },
              ]
            : undefined,
      });
    },
    [openOverlay, unitMap],
  );

  const openRoomPreview = React.useCallback(
    async (room: RoomRow) => {
      let detail: Room = room;
      try {
        const res = await api.admin.getRoom(room.id);
        detail = res.data;
      } catch {
        // Fallback to row
      }
      const bld = buildingMap.get(detail.building_id);
      openOverlay('readonly-reference', {
        mode: 'facility',
        title: detail.name,
        subtitle: `${detail.code} · ${detail.building_name || bld?.name || '—'}`,
        badges: [
          {
            label: detail.is_active ? 'Aktif' : 'Nonaktif',
            tone: detail.is_active ? 'success' : 'neutral',
          },
          {
            label:
              detail.facility_type === 'PUBLIC'
                ? 'Fasilitas Umum'
                : 'Fasilitas Fakultas',
            tone: detail.facility_type === 'PUBLIC' ? 'info' : 'offer',
          },
        ],
        photoUrl: detail.photo_url ?? null,
        photoAlt: detail.photo_alt ?? detail.name,
        notice:
          'Akses Super Admin bersifat hanya baca. Perubahan kapasitas, fasilitas, atau aturan ruangan dilakukan oleh pengelola gedung/fakultas terkait.',
        items: [
          { label: 'Kode Ruangan', value: detail.code, monospace: true },
          {
            label: 'Gedung',
            value: detail.building_name || bld?.name || '—',
          },
          {
            label: 'Unit Pemilik',
            value: detail.owner_unit_name || bld?.owner_unit_name || '—',
          },
          { label: 'Kapasitas', value: formatCapacity(detail.capacity) },
          {
            label: 'Lantai / Letak',
            value:
              [detail.floor, detail.location_detail]
                .filter(Boolean)
                .join(' · ') || '—',
          },
          {
            label: 'Pengelola Gedung',
            value:
              room.manager_count > 0
                ? `${room.manager_count} petugas`
                : 'Belum ada pengelola',
          },
          {
            label: 'Fasilitas',
            value:
              detail.amenities.length > 0 ? detail.amenities.join(', ') : '—',
            fullWidth: true,
          },
          {
            label: 'Deskripsi',
            value: detail.description,
            fullWidth: true,
          },
        ],
        actions:
          room.manager_count === 0
            ? [
                {
                  label: 'Kelola Assignment',
                  href: '/admin/super/assignment?tab=orphan',
                  variant: 'primary',
                },
              ]
            : undefined,
      });
    },
    [buildingMap, openOverlay],
  );

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setTypeFilter('');
    setUnitFilter('');
    setBuildingFilter('');
    setStatusFilter('all');
    setOrphanOnly(false);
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
    if (typeFilter) {
      chips.push({
        id: 'type',
        label: `Tipe: ${typeFilter === 'PUBLIC' ? 'Umum' : 'Fakultas'}`,
        onRemove: () => {
          setTypeFilter('');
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
    if (buildingFilter) {
      chips.push({
        id: 'building',
        label: `Gedung: ${buildingMap.get(buildingFilter)?.name ?? buildingFilter}`,
        onRemove: () => {
          setBuildingFilter('');
          setPage(1);
        },
      });
    }
    if (statusFilter !== 'all') {
      chips.push({
        id: 'status',
        label: `Status: ${statusFilter === 'active' ? 'Aktif' : 'Nonaktif'}`,
        onRemove: () => {
          setStatusFilter('all');
          setPage(1);
        },
      });
    }
    if (orphanOnly) {
      chips.push({
        id: 'orphan',
        label: 'Hanya tanpa pengelola',
        onRemove: () => {
          setOrphanOnly(false);
          setPage(1);
        },
      });
    }
    return chips;
  }, [
    debouncedSearch,
    typeFilter,
    unitFilter,
    buildingFilter,
    statusFilter,
    orphanOnly,
    unitMap,
    buildingMap,
  ]);

  const activeFilterCount =
    (typeFilter ? 1 : 0) +
    (unitFilter ? 1 : 0) +
    (buildingFilter ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (orphanOnly ? 1 : 0);

  const buildingColumns: DataTableColumn<BuildingRow>[] = React.useMemo(
    () => [
      {
        id: 'building',
        header: 'Gedung',
        accessor: (row) => (
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => void openBuildingPreview(row)}
              className="cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-[var(--primary)] hover:underline"
            >
              {row.name}
            </button>
            <p className="m-0 text-[12px] text-[var(--text-secondary)]">
              <span className="mono-ref">{row.code}</span> · {row.location}
            </p>
          </div>
        ),
      },
      {
        id: 'unit',
        header: 'Unit & Tipe',
        accessor: (row) => (
          <div className="space-y-1">
            <p className="m-0 text-[13px] font-medium text-[var(--text-primary)]">
              {row.owner_unit_name || unitMap.get(row.owner_unit_id)?.name}
            </p>
            <ToneBadge
              tone={row.facility_type === 'PUBLIC' ? 'info' : 'offer'}
              icon="Info"
              label={row.facility_type === 'PUBLIC' ? 'Umum' : 'Fakultas'}
            />
          </div>
        ),
      },
      {
        id: 'rooms',
        header: 'Ruangan',
        numeric: true,
        accessor: (row) => `${row.room_count} ruangan`,
      },
      {
        id: 'assignment',
        header: 'Status Pengelola',
        accessor: (row) =>
          row.manager_count === 0 ? (
            <ToneBadge
              tone="warning"
              icon="TriangleAlert"
              label="Belum ada pengelola"
            />
          ) : (
            <ToneBadge
              tone="success"
              icon="Check"
              label={`${row.manager_count} pengelola aktif`}
            />
          ),
      },
      {
        id: 'action',
        header: 'Aksi',
        align: 'right',
        accessor: (row) => (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Eye className="h-4 w-4" />}
              onClick={() => void openBuildingPreview(row)}
            >
              Pratinjau
            </Button>
            {row.manager_count === 0 ? (
              <Link
                href="/admin/super/assignment?tab=orphan"
                className="btn btn-primary min-h-[40px] px-3 py-1.5 text-[13px] no-underline"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Kelola Assignment</span>
              </Link>
            ) : null}
          </div>
        ),
      },
    ],
    [unitMap, openBuildingPreview],
  );

  const roomColumns: DataTableColumn<RoomRow>[] = React.useMemo(
    () => [
      {
        id: 'room',
        header: 'Ruangan',
        accessor: (row) => (
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => void openRoomPreview(row)}
              className="cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-[var(--primary)] hover:underline"
            >
              {row.name}
            </button>
            <p className="m-0 text-[12px] text-[var(--text-secondary)]">
              <span className="mono-ref">{row.code}</span> · {row.building_name}
            </p>
          </div>
        ),
      },
      {
        id: 'unit',
        header: 'Unit & Tipe',
        accessor: (row) => (
          <div className="space-y-1">
            <p className="m-0 text-[13px] text-[var(--text-primary)]">
              {row.owner_unit_name}
            </p>
            <ToneBadge
              tone={row.facility_type === 'PUBLIC' ? 'info' : 'offer'}
              icon="Info"
              label={row.facility_type === 'PUBLIC' ? 'Umum' : 'Fakultas'}
            />
          </div>
        ),
      },
      {
        id: 'capacity',
        header: 'Kapasitas',
        numeric: true,
        accessor: (row) => formatCapacity(row.capacity),
      },
      {
        id: 'status',
        header: 'Status',
        accessor: (row) => (
          <div className="flex flex-wrap gap-1.5">
            <ToneBadge
              tone={row.is_active ? 'success' : 'neutral'}
              icon={row.is_active ? 'Check' : 'Archive'}
              label={row.is_active ? 'Aktif' : 'Nonaktif'}
            />
            {row.manager_count === 0 ? (
              <ToneBadge
                tone="warning"
                icon="TriangleAlert"
                label="Belum ada pengelola"
              />
            ) : null}
          </div>
        ),
      },
      {
        id: 'action',
        header: 'Referensi',
        align: 'right',
        accessor: (row) => (
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<Eye className="h-4 w-4" />}
            onClick={() => void openRoomPreview(row)}
          >
            Pratinjau
          </Button>
        ),
      },
    ],
    [openRoomPreview],
  );

  const activeRows =
    activeTab === 'buildings' ? filteredBuildings : filteredRooms;
  const totalItems = activeRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedBuildings = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredBuildings.slice(start, start + pageSize);
  }, [filteredBuildings, safePage, pageSize]);
  const pagedRooms = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRooms.slice(start, start + pageSize);
  }, [filteredRooms, safePage, pageSize]);

  const toolbar = (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 md:grid md:grid-cols-12 md:items-end">
        <div className="min-w-0 md:col-span-4">
          <SearchInput
            label="Cari gedung, ruangan, atau kode"
            value={searchInput}
            onValueChange={setSearchInput}
            debounceMs={0}
            placeholder="Nama gedung, ruangan, kode, atau unit…"
          />
        </div>
        <div className="hidden min-w-0 md:col-span-2 md:block">
          <Select
            label="Tipe Fasilitas"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as '' | FacilityType);
              setPage(1);
            }}
            options={[
              { value: '', label: 'Semua Tipe' },
              { value: 'PUBLIC', label: 'Fasilitas Umum' },
              { value: 'FACULTY', label: 'Fasilitas Fakultas' },
            ]}
          />
        </div>
        <div className="hidden min-w-0 md:col-span-2 md:block">
          <Select
            label="Unit"
            value={unitFilter}
            onChange={(e) => {
              setUnitFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'Semua Unit' },
              ...units.map((u) => ({ value: u.id, label: u.code })),
            ]}
          />
        </div>
        <div className="hidden min-w-0 md:col-span-2 md:block">
          <Select
            label="Gedung"
            value={buildingFilter}
            onChange={(e) => {
              setBuildingFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'Semua Gedung' },
              ...buildings.map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
        </div>
        <div className="hidden min-w-0 md:col-span-2 md:block">
          <Select
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as StatusFilter);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'Semua Status' },
              { value: 'active', label: 'Aktif' },
              { value: 'inactive', label: 'Nonaktif' },
            ]}
          />
        </div>

        <div className="flex items-center justify-end md:hidden">
          <Button
            variant="secondary"
            fullWidth
            leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
            onClick={() => {
              setDraftType(typeFilter);
              setDraftUnit(unitFilter);
              setDraftBuilding(buildingFilter);
              setDraftStatus(statusFilter);
              setDraftOrphanOnly(orphanOnly);
              setDrawerOpen(true);
            }}
          >
            Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Button>
        </div>
      </div>

      <div className="hidden md:block">
        <Checkbox
          label="Tampilkan hanya fasilitas yang belum memiliki petugas pengelola"
          checked={orphanOnly}
          onCheckedChange={(checked) => {
            setOrphanOnly(checked === true);
            setPage(1);
          }}
        />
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
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Direktori Global Fasilitas
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Inventaris seluruh gedung dan ruangan lintas unit secara hanya baca
            untuk memantau cakupan pengelola fasilitas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge tone="neutral" icon="Info" label="Mode hanya baca" />
          <Link
            href="/admin/super/assignment?tab=orphan"
            className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px] no-underline"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Kelola Assignment</span>
          </Link>
        </div>
      </div>

      {!loading && orphanCount > 0 ? (
        <AlertBanner
          tone="warning"
          title={`${orphanCount} gedung aktif belum memiliki pengelola`}
          description="Gedung tanpa pengelola ditandai pada tabel di bawah ini. Tugaskan pengelola melalui halaman Hak Akses & Assignment."
          action={
            <Link
              href="/admin/super/assignment?tab=orphan"
              className="btn btn-primary min-h-[44px] px-3.5 py-2 text-[13px] no-underline"
            >
              Kelola Assignment
            </Link>
          }
        />
      ) : null}

      <Tabs
        ariaLabel="Tampilan direktori global"
        value={activeTab}
        onValueChange={(v) => {
          setActiveTab(v as DirectoryTab);
          setPage(1);
        }}
        items={[
          {
            value: 'buildings',
            label: 'Gedung',
            count: filteredBuildings.length,
          },
          {
            value: 'rooms',
            label: 'Ruangan',
            count: filteredRooms.length,
          },
        ]}
      />

      {activeTab === 'buildings' ? (
        <DataTable
          caption="Direktori global gedung (hanya baca)"
          columns={buildingColumns}
          rows={pagedBuildings}
          getRowId={(r) => r.id}
          loading={loading}
          error={error}
          onRetry={() => void loadDirectory()}
          emptyTitle="Tidak ada gedung yang cocok"
          emptyDescription="Ubah filter atau kata kunci pencarian untuk melihat gedung lainnya."
          emptyAction={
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
          toolbar={toolbar}
          renderMobileCard={(row) => (
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="m-0 flex items-center gap-1.5 text-[15px] font-semibold text-[var(--text-primary)]">
                    <Building2 className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                    <span>{row.name}</span>
                  </p>
                  <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                    <span className="mono-ref">{row.code}</span> · {row.location}
                  </p>
                </div>
                {row.manager_count === 0 ? (
                  <ToneBadge
                    tone="warning"
                    icon="TriangleAlert"
                    label="Belum ada pengelola"
                  />
                ) : (
                  <ToneBadge
                    tone="success"
                    icon="Check"
                    label={`${row.manager_count} pengelola`}
                  />
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  className="flex-1"
                  leadingIcon={<Eye className="h-4 w-4" />}
                  onClick={() => void openBuildingPreview(row)}
                >
                  Pratinjau
                </Button>
                {row.manager_count === 0 ? (
                  <Link
                    href="/admin/super/assignment?tab=orphan"
                    className="btn btn-primary min-h-[44px] flex-1 justify-center text-[13px] no-underline"
                  >
                    Kelola Assignment
                  </Link>
                ) : null}
              </div>
            </div>
          )}
          footer={
            totalItems > 0 ? (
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
            ) : undefined
          }
        />
      ) : (
        <DataTable
          caption="Direktori global ruangan (hanya baca)"
          columns={roomColumns}
          rows={pagedRooms}
          getRowId={(r) => r.id}
          loading={loading}
          error={error}
          onRetry={() => void loadDirectory()}
          emptyTitle="Tidak ada ruangan yang cocok"
          emptyDescription="Ubah filter atau kata kunci pencarian untuk melihat ruangan lainnya."
          emptyAction={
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
          toolbar={toolbar}
          renderMobileCard={(row) => (
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="m-0 text-[15px] font-semibold text-[var(--text-primary)]">
                    {row.name}
                  </p>
                  <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                    <span className="mono-ref">{row.code}</span> ·{' '}
                    {row.building_name}
                  </p>
                </div>
                <ToneBadge
                  tone={row.is_active ? 'success' : 'neutral'}
                  icon={row.is_active ? 'Check' : 'Archive'}
                  label={row.is_active ? 'Aktif' : 'Nonaktif'}
                />
              </div>

              <p className="tabular m-0 text-[13px] text-[var(--text-secondary)]">
                Kapasitas: {formatCapacity(row.capacity)}
              </p>

              <Button
                variant="secondary"
                fullWidth
                leadingIcon={<Eye className="h-4 w-4" />}
                onClick={() => void openRoomPreview(row)}
              >
                Pratinjau
              </Button>
            </div>
          )}
          footer={
            totalItems > 0 ? (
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
            ) : undefined
          }
        />
      )}

      <MobileFilterDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Filter Direktori Global"
        activeCount={activeFilterCount}
        onApply={() => {
          setTypeFilter(draftType);
          setUnitFilter(draftUnit);
          setBuildingFilter(draftBuilding);
          setStatusFilter(draftStatus);
          setOrphanOnly(draftOrphanOnly);
          setPage(1);
        }}
        onReset={() => {
          setDraftType('');
          setDraftUnit('');
          setDraftBuilding('');
          setDraftStatus('all');
          setDraftOrphanOnly(false);
          resetFilters();
        }}
      >
        <Select
          label="Tipe Fasilitas"
          value={draftType}
          onChange={(e) => setDraftType(e.target.value as '' | FacilityType)}
          options={[
            { value: '', label: 'Semua Tipe' },
            { value: 'PUBLIC', label: 'Fasilitas Umum' },
            { value: 'FACULTY', label: 'Fasilitas Fakultas' },
          ]}
        />
        <Select
          label="Unit"
          value={draftUnit}
          onChange={(e) => setDraftUnit(e.target.value)}
          options={[
            { value: '', label: 'Semua Unit' },
            ...units.map((u) => ({ value: u.id, label: u.name })),
          ]}
        />
        <Select
          label="Gedung"
          value={draftBuilding}
          onChange={(e) => setDraftBuilding(e.target.value)}
          options={[
            { value: '', label: 'Semua Gedung' },
            ...buildings.map((b) => ({ value: b.id, label: b.name })),
          ]}
        />
        <Select
          label="Status"
          value={draftStatus}
          onChange={(e) => setDraftStatus(e.target.value as StatusFilter)}
          options={[
            { value: 'all', label: 'Semua Status' },
            { value: 'active', label: 'Aktif' },
            { value: 'inactive', label: 'Nonaktif' },
          ]}
        />
        <Checkbox
          label="Hanya yang belum memiliki pengelola"
          checked={draftOrphanOnly}
          onCheckedChange={(checked) => setDraftOrphanOnly(checked === true)}
        />
      </MobileFilterDrawer>
    </div>
  );
}
