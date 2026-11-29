'use client';

// PRD Ref: D05, M28; Design Ref: §8.3, §12.3
// Strictly read-only public facility directory for Ditmawa:
// search, building & status filters, capacity & amenities overview, M28 facility preview,
// and CTA to open room schedule in D04. Zero create/edit/deactivate/delete controls.

import * as React from 'react';
import Link from 'next/link';
import { CalendarDays, Eye, RotateCcw } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import { formatCapacity } from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import {
  Button,
  DataTable,
  FilterChip,
  Pagination,
  SearchInput,
  Select,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { Building, Room } from '@/types/domain';

type FacilityStatusFilter = 'all' | 'active' | 'inactive';

export default function DitmawaFacilityDirectoryPage() {
  const { openOverlay } = useOverlay();

  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [buildingId, setBuildingId] = React.useState('');
  const [statusFilter, setStatusFilter] =
    React.useState<FacilityStatusFilter>('all');
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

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
      const [bldRes, roomRes] = await Promise.all([
        api.admin.listBuildings({ status: 'all' }),
        api.admin.listRooms({ status: 'all' }),
      ]);
      setBuildings(bldRes.items);
      setRooms(roomRes.items);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Direktori fasilitas umum tidak dapat dimuat saat ini.',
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

  const filteredRooms = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rooms.filter((room) => {
      if (buildingId && room.building_id !== buildingId) return false;
      if (statusFilter === 'active' && !room.is_active) return false;
      if (statusFilter === 'inactive' && room.is_active) return false;
      if (q) {
        const bld = buildingMap.get(room.building_id);
        const hay = [
          room.code,
          room.name,
          room.building_name ?? bld?.name ?? '',
          room.floor ?? '',
          ...room.amenities,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rooms, buildingId, statusFilter, debouncedSearch, buildingMap]);

  const totalItems = filteredRooms.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRooms = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRooms.slice(start, start + pageSize);
  }, [filteredRooms, safePage, pageSize]);

  const openFacilityPreview = React.useCallback(
    (room: Room) => {
      const bld = buildingMap.get(room.building_id);
      openOverlay('readonly-reference', {
        mode: 'facility',
        title: room.name,
        subtitle: `${room.code} · ${room.building_name || bld?.name || 'Fasilitas Umum'}`,
        badges: [
          {
            label: room.is_active ? 'Aktif' : 'Nonaktif',
            tone: room.is_active ? 'success' : 'neutral',
          },
          {
            label: room.is_bookable
              ? 'Dapat diajukan'
              : 'Sementara tidak dibuka',
            tone: room.is_bookable ? 'info' : 'warning',
          },
        ],
        photoUrl: room.photo_url ?? null,
        photoAlt: room.photo_alt ?? room.name,
        notice:
          'Admin Ditmawa memiliki akses hanya baca terhadap data fasilitas umum. Perubahan kapasitas, fasilitas, atau aturan dilakukan oleh pengelola gedung (LOGAS/ASUS).',
        items: [
          { label: 'Kode Ruangan', value: room.code, monospace: true },
          {
            label: 'Gedung',
            value: room.building_name || bld?.name || '—',
          },
          { label: 'Lokasi Gedung', value: bld?.location || '—' },
          {
            label: 'Lantai / Letak',
            value: [room.floor, room.location_detail].filter(Boolean).join(' · ') || '—',
          },
          { label: 'Kapasitas', value: formatCapacity(room.capacity) },
          { label: 'Pengelola', value: room.owner_unit_name || 'LOGAS/ASUS' },
          {
            label: 'Fasilitas Tersedia',
            value:
              room.amenities.length > 0 ? room.amenities.join(', ') : '—',
            fullWidth: true,
          },
          {
            label: 'Ringkasan Alur',
            value:
              room.policy_summary ||
              'Jalur umum dua tahap (Ditmawa lalu pengelola gedung LOGAS/ASUS).',
            fullWidth: true,
          },
          {
            label: 'Deskripsi',
            value: room.description,
            fullWidth: true,
          },
        ],
        actions: [
          {
            label: 'Lihat Kalender',
            href: `/admin/ditmawa/kalender?room=${encodeURIComponent(room.id)}`,
            variant: 'primary',
          },
        ],
      });
    },
    [buildingMap, openOverlay],
  );

  const activeChips = React.useMemo(() => {
    const chips: Array<{ id: string; label: string; onRemove: () => void }> = [];
    if (debouncedSearch.trim()) {
      chips.push({
        id: 'q',
        label: `Cari: "${debouncedSearch.trim()}"`,
        onRemove: () => {
          setSearchInput('');
          setDebouncedSearch('');
          setPage(1);
        },
      });
    }
    if (buildingId) {
      chips.push({
        id: 'building',
        label: `Gedung: ${buildingMap.get(buildingId)?.name ?? buildingId}`,
        onRemove: () => {
          setBuildingId('');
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
    return chips;
  }, [debouncedSearch, buildingId, statusFilter, buildingMap]);

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setBuildingId('');
    setStatusFilter('all');
    setPage(1);
  };

  const columns: DataTableColumn<Room>[] = React.useMemo(
    () => [
      {
        id: 'room',
        header: 'Kode & Ruangan',
        accessor: (row) => (
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => openFacilityPreview(row)}
              className="cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-[var(--primary)] hover:underline"
            >
              {row.name}
            </button>
            <p className="m-0 text-[12px] text-[var(--text-secondary)]">
              <span className="mono-ref">{row.code}</span> ·{' '}
              {row.building_name || buildingMap.get(row.building_id)?.name}
            </p>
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
        id: 'amenities',
        header: 'Fasilitas',
        accessor: (row) => (
          <div className="flex max-w-[300px] flex-wrap gap-1">
            {row.amenities.slice(0, 4).map((am) => (
              <span
                key={am}
                className="rounded-full bg-[var(--slate-100)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]"
              >
                {am}
              </span>
            ))}
            {row.amenities.length > 4 ? (
              <span className="tabular rounded-full bg-[var(--slate-100)] px-2 py-0.5 text-[12px] font-medium text-[var(--text-secondary)]">
                +{row.amenities.length - 4}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        accessor: (row) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <ToneBadge
              tone={row.is_active ? 'success' : 'neutral'}
              icon={row.is_active ? 'Check' : 'Archive'}
              label={row.is_active ? 'Aktif' : 'Nonaktif'}
            />
          </div>
        ),
      },
      {
        id: 'action',
        header: 'Referensi',
        align: 'right',
        accessor: (row) => (
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Eye className="h-4 w-4" />}
              onClick={() => openFacilityPreview(row)}
            >
              Pratinjau
            </Button>
            <Link
              href={`/admin/ditmawa/kalender?room=${encodeURIComponent(row.id)}`}
              className="btn btn-secondary min-h-[40px] px-3 py-1.5 text-[13px] no-underline"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <span>Lihat Kalender</span>
            </Link>
          </div>
        ),
      },
    ],
    [buildingMap, openFacilityPreview],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Direktori Fasilitas Umum
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Referensi kapasitas, kelengkapan fasilitas, dan status operasional
            ruangan umum kampus untuk mendukung pemeriksaan surat.
          </p>
        </div>
        <ToneBadge tone="neutral" icon="Info" label="Mode hanya baca" />
      </div>

      <DataTable
        caption="Direktori ruangan fasilitas umum (hanya baca)"
        columns={columns}
        rows={pagedRooms}
        getRowId={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={() => void loadDirectory()}
        emptyTitle={
          activeChips.length > 0
            ? 'Tidak ada fasilitas yang cocok'
            : 'Belum ada data fasilitas umum'
        }
        emptyDescription={
          activeChips.length > 0
            ? 'Ubah kata kunci pencarian atau reset filter untuk melihat semua ruangan umum.'
            : 'Daftar fasilitas umum akan tampil di sini saat gedung dan ruangan telah terdaftar.'
        }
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
        toolbar={
          <div className="space-y-3">
            <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-12">
              <div className="min-w-0 md:col-span-5">
                <SearchInput
                  label="Cari ruangan atau fasilitas"
                  value={searchInput}
                  onValueChange={setSearchInput}
                  debounceMs={0}
                  placeholder="Nama ruangan, kode, gedung, atau fasilitas…"
                />
              </div>
              <div className="min-w-0 md:col-span-4">
                <Select
                  label="Gedung"
                  value={buildingId}
                  onChange={(e) => {
                    setBuildingId(e.target.value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Semua Gedung Umum' },
                    ...buildings.map((b) => ({ value: b.id, label: b.name })),
                  ]}
                />
              </div>
              <div className="min-w-0 md:col-span-3">
                <Select
                  label="Status Operasional"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as FacilityStatusFilter);
                    setPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'Semua Status' },
                    { value: 'active', label: 'Aktif' },
                    { value: 'inactive', label: 'Nonaktif' },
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
        }
        renderMobileCard={(row) => (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="m-0 text-[15px] font-semibold text-[var(--text-primary)]">
                  {row.name}
                </p>
                <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                  <span className="mono-ref">{row.code}</span> ·{' '}
                  {row.building_name || buildingMap.get(row.building_id)?.name}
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

            {row.amenities.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {row.amenities.map((am) => (
                  <span
                    key={am}
                    className="rounded-full bg-[var(--slate-100)] px-2.5 py-0.5 text-[12px] text-[var(--text-secondary)]"
                  >
                    {am}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                variant="secondary"
                className="flex-1"
                leadingIcon={<Eye className="h-4 w-4" />}
                onClick={() => openFacilityPreview(row)}
              >
                Pratinjau
              </Button>
              <Link
                href={`/admin/ditmawa/kalender?room=${encodeURIComponent(row.id)}`}
                className="btn btn-primary min-h-[44px] flex-1 justify-center text-[14px] no-underline"
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>Lihat Kalender</span>
              </Link>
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
    </div>
  );
}
