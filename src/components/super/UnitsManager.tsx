'use client';

// PRD Ref: S03, M17, M34; Design Ref: §8.3, §10, §12.6
// Super Admin Units & Faculties Manager: tabs Unit Pusat & Fakultas,
// search/status filter, add/edit unit (M34), link to unit assignments (S04),
// and dependency-guarded deactivation (M17).

import * as React from 'react';
import Link from 'next/link';
import {
  Ban,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  Button,
  DataTable,
  FilterChip,
  SearchInput,
  Select,
  Tabs,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { Unit } from '@/types/domain';

type UnitWithStats = Unit & { admin_count: number; facility_count: number };
type UnitTab = 'central' | 'faculty';
type UnitStatusFilter = 'all' | 'active' | 'inactive';

export function UnitsManager() {
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [units, setUnits] = React.useState<UnitWithStats[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [activeTab, setActiveTab] = React.useState<UnitTab>('central');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [statusFilter, setStatusFilter] =
    React.useState<UnitStatusFilter>('all');

  React.useEffect(() => {
    if (searchInput === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const loadUnits = React.useCallback(async () => {
    setError(null);
    try {
      const res = await api.super.listUnits();
      setUnits(res.items);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Daftar unit dan fakultas tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadUnits();
  }, [loadUnits, refreshTick]);

  const centralCount = React.useMemo(
    () => units.filter((u) => u.type === 'DITMAWA' || u.type === 'LOGAS').length,
    [units],
  );
  const facultyCount = React.useMemo(
    () => units.filter((u) => u.type === 'FACULTY').length,
    [units],
  );

  const filteredUnits = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return units.filter((u) => {
      if (activeTab === 'central' && u.type === 'FACULTY') return false;
      if (activeTab === 'faculty' && u.type !== 'FACULTY') return false;
      if (statusFilter === 'active' && !u.is_active) return false;
      if (statusFilter === 'inactive' && u.is_active) return false;
      if (q) {
        const hay = `${u.code} ${u.name} ${u.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [units, activeTab, statusFilter, debouncedSearch]);

  const openCreateModal = () => {
    openOverlay('unit-form', {
      mode: 'create',
      existingUnits: units,
      onSaved: () => void loadUnits(),
    });
  };

  const openEditModal = React.useCallback(
    (unit: UnitWithStats) => {
      openOverlay('unit-form', {
        mode: 'edit',
        unit,
        existingUnits: units,
        onSaved: () => void loadUnits(),
      });
    },
    [openOverlay, units, loadUnits],
  );

  const openDeactivateModal = React.useCallback(
    (unit: UnitWithStats) => {
      const deps: Array<{ label: string; count?: number; blocking?: boolean }> =
        [];
      if (unit.facility_count > 0) {
        deps.push({
          label: 'Ruangan aktif masih terdaftar pada unit ini',
          count: unit.facility_count,
          blocking: true,
        });
      }
      if (unit.admin_count > 0) {
        deps.push({
          label: 'Petugas aktif masih ditugaskan ke unit ini',
          count: unit.admin_count,
          blocking: false,
        });
      }

      openOverlay('deactivate-confirm', {
        entityLabel: unit.type === 'FACULTY' ? 'Fakultas' : 'Unit Pusat',
        entityName: `${unit.name} (${unit.code})`,
        actionLabel: 'Nonaktifkan Unit',
        dependencies: deps,
        requireReason: false,
        onConfirm: async () => {
          await api.super.updateUnit(unit.id, { is_active: false });
          toast({
            tone: 'info',
            title: 'Unit dinonaktifkan',
            message: `${unit.name} kini berstatus nonaktif.`,
          });
          await loadUnits();
        },
      });
    },
    [openOverlay, toast, loadUnits],
  );

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('all');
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
        },
      });
    }
    if (statusFilter !== 'all') {
      chips.push({
        id: 'status',
        label: `Status: ${statusFilter === 'active' ? 'Aktif' : 'Nonaktif'}`,
        onRemove: () => setStatusFilter('all'),
      });
    }
    return chips;
  }, [debouncedSearch, statusFilter]);

  const columns: DataTableColumn<UnitWithStats>[] = React.useMemo(
    () => [
      {
        id: 'unit',
        header: 'Kode & Nama Unit',
        accessor: (row) => (
          <div className="min-w-0 max-w-[360px]">
            <p className="m-0 font-semibold text-[var(--text-primary)]">
              {row.name}
            </p>
            <p className="m-0 text-[12px] text-[var(--text-secondary)]">
              <span className="mono-ref font-medium">{row.code}</span>
              {row.description ? ` · ${row.description}` : ''}
            </p>
          </div>
        ),
      },
      {
        id: 'type',
        header: 'Tipe',
        accessor: (row) => (
          <ToneBadge
            tone={row.type === 'FACULTY' ? 'offer' : 'info'}
            icon="Info"
            label={
              row.type === 'FACULTY'
                ? 'Fakultas'
                : row.type === 'DITMAWA'
                  ? 'Pusat (Ditmawa)'
                  : 'Pusat (LOGAS)'
            }
          />
        ),
      },
      {
        id: 'admins',
        header: 'Pengelola Aktif',
        numeric: true,
        accessor: (row) => `${row.admin_count} petugas`,
      },
      {
        id: 'facilities',
        header: 'Ruangan Aktif',
        numeric: true,
        accessor: (row) => `${row.facility_count} ruangan`,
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
              variant="ghost"
              size="sm"
              leadingIcon={<Pencil className="h-4 w-4" />}
              onClick={() => openEditModal(row)}
            >
              Edit
            </Button>
            <Link
              href={`/admin/super/assignment?tab=assignments&unit=${encodeURIComponent(row.id)}`}
              className="btn btn-secondary min-h-[40px] px-3 py-1.5 text-[13px] no-underline"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Lihat Assignment</span>
            </Link>
            {row.is_active ? (
              <Button
                variant="danger"
                size="sm"
                leadingIcon={<Ban className="h-4 w-4" />}
                onClick={() => openDeactivateModal(row)}
              >
                Nonaktifkan
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [openEditModal, openDeactivateModal],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Unit &amp; Fakultas
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Kelola unit pusat pemeriksa dan unit fakultas pemilik fasilitas
            beserta keterkaitan petugas pengelolanya.
          </p>
        </div>

        <Button
          variant="primary"
          leadingIcon={<Plus className="h-4 w-4" />}
          onClick={openCreateModal}
        >
          Tambah Unit
        </Button>
      </div>

      <Tabs
        ariaLabel="Kategori unit"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as UnitTab)}
        items={[
          { value: 'central', label: 'Unit Pusat', count: centralCount },
          { value: 'faculty', label: 'Fakultas', count: facultyCount },
        ]}
      />

      <DataTable
        caption="Daftar unit dan fakultas terdaftar"
        columns={columns}
        rows={filteredUnits}
        getRowId={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={() => void loadUnits()}
        emptyTitle="Tidak ada unit yang cocok"
        emptyDescription="Ubah kata kunci pencarian atau filter status untuk melihat unit lainnya."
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
              <div className="min-w-0 md:col-span-8">
                <SearchInput
                  label="Cari kode atau nama unit"
                  value={searchInput}
                  onValueChange={setSearchInput}
                  debounceMs={0}
                  placeholder="Contoh: UNIT-FIF atau Fakultas Informatika…"
                />
              </div>
              <div className="min-w-0 md:col-span-4">
                <Select
                  label="Status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as UnitStatusFilter)
                  }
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
                <p className="mono-ref m-0 text-[12px] text-[var(--text-secondary)]">
                  {row.code}
                </p>
              </div>
              <ToneBadge
                tone={row.is_active ? 'success' : 'neutral'}
                icon={row.is_active ? 'Check' : 'Archive'}
                label={row.is_active ? 'Aktif' : 'Nonaktif'}
              />
            </div>

            <p className="tabular m-0 text-[13px] text-[var(--text-secondary)]">
              {row.admin_count} pengelola aktif · {row.facility_count} ruangan
              aktif
            </p>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                leadingIcon={<Pencil className="h-4 w-4" />}
                onClick={() => openEditModal(row)}
              >
                Edit
              </Button>
              <Link
                href={`/admin/super/assignment?tab=assignments&unit=${encodeURIComponent(row.id)}`}
                className="btn btn-secondary min-h-[44px] flex-1 justify-center text-[13px] no-underline"
              >
                Lihat Assignment
              </Link>
              {row.is_active ? (
                <Button
                  variant="danger"
                  fullWidth
                  leadingIcon={<Ban className="h-4 w-4" />}
                  onClick={() => openDeactivateModal(row)}
                >
                  Nonaktifkan
                </Button>
              ) : null}
            </div>
          </div>
        )}
      />
    </div>
  );
}
