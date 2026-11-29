'use client';

// PRD Ref: S04, M35; Design Ref: §8.3, §10, §12.6
// Hak Akses & Assignment Manager:
// 3 tabs: Matriks Role (readonly baseline), Assignment Admin (filterable + M35),
// and Gedung Tanpa Pengelola (orphan buildings + CTA -> M35).

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Building2,
  Check,
  Minus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { api, fetchAllPages, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import {
  AlertBanner,
  Button,
  DataTable,
  FilterChip,
  RoleBadge,
  SearchInput,
  SectionCard,
  Select,
  Tabs,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { AdminAccount, Building, RoleCode, Unit } from '@/types/domain';

type AssignmentTab = 'matrix' | 'assignments' | 'orphan';

interface RoleMatrixRow {
  id: string;
  capability: string;
  ditmawa: boolean;
  logas: boolean;
  faculty: boolean;
  superAdmin: boolean;
}

const ROLE_MATRIX_ROWS: RoleMatrixRow[] = [
  {
    id: 'letter-public',
    capability: 'Pemeriksaan & ACC surat fasilitas umum (Tahap 1)',
    ditmawa: true,
    logas: false,
    faculty: false,
    superAdmin: false,
  },
  {
    id: 'booking-public',
    capability: 'Konfirmasi booking, kalender, & konflik fasilitas umum (Tahap 2)',
    ditmawa: false,
    logas: true,
    faculty: false,
    superAdmin: false,
  },
  {
    id: 'create-public-building',
    capability: 'Membuat master gedung fasilitas umum baru (opsional terdelegasi)',
    ditmawa: false,
    logas: true,
    faculty: false,
    superAdmin: false,
  },
  {
    id: 'faculty-atomic',
    capability: 'Persetujuan satu jalur, master ruangan, & kalender fakultas',
    ditmawa: false,
    logas: false,
    faculty: true,
    superAdmin: false,
  },
  {
    id: 'gov-accounts',
    capability: 'Kelola akun petugas, unit/fakultas, assignment, & konfigurasi global',
    ditmawa: false,
    logas: false,
    faculty: false,
    superAdmin: true,
  },
  {
    id: 'gov-audit',
    capability: 'Membaca audit log tereduksi & direktori global (hanya baca)',
    ditmawa: false,
    logas: false,
    faculty: false,
    superAdmin: true,
  },
];

export function AssignmentsManager() {
  const searchParams = useSearchParams();
  const { openOverlay } = useOverlay();

  const initialTab = React.useMemo<AssignmentTab>(() => {
    const t = searchParams.get('tab');
    if (t === 'matrix' || t === 'assignments' || t === 'orphan') return t;
    if (searchParams.get('unit')) return 'assignments';
    return 'assignments';
  }, [searchParams]);

  const [activeTab, setActiveTab] = React.useState<AssignmentTab>(initialTab);
  const [accounts, setAccounts] = React.useState<AdminAccount[]>([]);
  const [units, setUnits] = React.useState<Unit[]>([]);
  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [orphanBuildings, setOrphanBuildings] = React.useState<Building[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Filters
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState('');
  const [unitFilter, setUnitFilter] = React.useState(
    () => searchParams.get('unit') ?? '',
  );
  const [buildingFilter, setBuildingFilter] = React.useState('');
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [draftRole, setDraftRole] = React.useState('');
  const [draftUnit, setDraftUnit] = React.useState('');
  const [draftBuilding, setDraftBuilding] = React.useState('');

  // Selected target admin per orphan building
  const [selectedAssigneeByBuilding, setSelectedAssigneeByBuilding] =
    React.useState<Record<string, string>>({});

  React.useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'matrix' || t === 'assignments' || t === 'orphan') {
      setActiveTab(t);
    }
    const u = searchParams.get('unit');
    if (u !== null) {
      setUnitFilter(u);
    }
  }, [searchParams]);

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

  const loadData = React.useCallback(async () => {
    setError(null);
    try {
      const [allAccounts, unitRes, dirRes, orphanRes] = await Promise.all([
        fetchAllPages((page, page_size) =>
          api.super.listAccounts({ page, page_size }),
        ),
        api.super.listUnits(),
        api.super.listGlobalDirectory(),
        api.super.listOrphanBuildings(),
      ]);
      setAccounts(allAccounts);
      setUnits(unitRes.items);
      setBuildings(dirRes.buildings);
      setOrphanBuildings(orphanRes);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Data assignment dan hak akses tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  const unitMap = React.useMemo(
    () => new Map(units.map((u) => [u.id, u])),
    [units],
  );
  const buildingMap = React.useMemo(
    () => new Map(buildings.map((b) => [b.id, b])),
    [buildings],
  );

  // Track which active units only have 1 active admin (last responsible admin warning)
  const unitActiveAdminCount = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of units) {
      if (!u.is_active) continue;
      const n = accounts.filter(
        (a) =>
          a.is_active &&
          !a.activation_pending &&
          a.assignment.unit_ids.includes(u.id),
      ).length;
      counts.set(u.id, n);
    }
    return counts;
  }, [units, accounts]);

  const filteredAccounts = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (roleFilter && acc.role !== (roleFilter as Exclude<RoleCode, 'PUBLIC'>)) {
        return false;
      }
      if (unitFilter && !acc.assignment.unit_ids.includes(unitFilter)) {
        return false;
      }
      if (buildingFilter && !acc.assignment.building_ids.includes(buildingFilter)) {
        return false;
      }
      if (q) {
        const hay = `${acc.full_name} ${acc.email} ${acc.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, roleFilter, unitFilter, buildingFilter, debouncedSearch]);

  const openAssignmentModal = React.useCallback(
    (account: AdminAccount, initialBuildingId?: string) => {
      openOverlay('assignment-form', {
        account,
        units,
        buildings,
        initialBuildingId,
        onSaved: () => void loadData(),
      });
    },
    [openOverlay, units, buildings, loadData],
  );

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter('');
    setUnitFilter('');
    setBuildingFilter('');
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
    if (roleFilter) {
      chips.push({
        id: 'role',
        label: `Peran: ${roleFilter}`,
        onRemove: () => setRoleFilter(''),
      });
    }
    if (unitFilter) {
      chips.push({
        id: 'unit',
        label: `Unit: ${unitMap.get(unitFilter)?.name ?? unitFilter}`,
        onRemove: () => setUnitFilter(''),
      });
    }
    if (buildingFilter) {
      chips.push({
        id: 'building',
        label: `Gedung: ${buildingMap.get(buildingFilter)?.name ?? buildingFilter}`,
        onRemove: () => setBuildingFilter(''),
      });
    }
    return chips;
  }, [debouncedSearch, roleFilter, unitFilter, buildingFilter, unitMap, buildingMap]);

  const activeFilterCount =
    (roleFilter ? 1 : 0) + (unitFilter ? 1 : 0) + (buildingFilter ? 1 : 0);

  const assignmentColumns: DataTableColumn<AdminAccount>[] = React.useMemo(
    () => [
      {
        id: 'account',
        header: 'Petugas',
        accessor: (row) => (
          <div className="min-w-0">
            <p className="m-0 font-semibold text-[var(--text-primary)]">
              {row.full_name}
            </p>
            <p className="m-0 text-[12px] text-[var(--text-secondary)]">
              {row.email}
            </p>
          </div>
        ),
      },
      {
        id: 'role',
        header: 'Peran',
        accessor: (row) => <RoleBadge role={row.role} compact />,
      },
      {
        id: 'units',
        header: 'Unit Ditugaskan',
        accessor: (row) => {
          if (row.role === 'SUPER_ADMIN') {
            return (
              <span className="text-[13px] text-[var(--text-secondary)]">
                Tata kelola sistem
              </span>
            );
          }
          if (row.assignment.unit_ids.length === 0) {
            return (
              <ToneBadge
                tone="warning"
                icon="TriangleAlert"
                label="Belum ada unit"
              />
            );
          }
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              {row.assignment.unit_ids.map((uid) => {
                const unit = unitMap.get(uid);
                const isSoleAdmin =
                  row.is_active &&
                  !row.activation_pending &&
                  (unitActiveAdminCount.get(uid) ?? 0) === 1;
                return (
                  <span
                    key={uid}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--slate-100)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-primary)]"
                  >
                    <span>{unit?.name ?? uid}</span>
                    {isSoleAdmin ? (
                      <span
                        title="Pengelola aktif terakhir pada unit ini"
                        className="text-[var(--warning-fg)]"
                      >
                        · Tunggal
                      </span>
                    ) : null}
                  </span>
                );
              })}
            </div>
          );
        },
      },
      {
        id: 'buildings',
        header: 'Gedung & Izin Khusus',
        accessor: (row) => {
          const bldLabels = row.assignment.building_ids.map(
            (bid) => buildingMap.get(bid)?.name ?? bid,
          );
          return (
            <div className="space-y-1">
              <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                {bldLabels.length > 0
                  ? bldLabels.join(', ')
                  : row.role === 'FACULTY'
                    ? 'Seluruh gedung fakultas terkait'
                    : '—'}
              </p>
              {row.role === 'LOGAS' &&
              row.assignment.can_create_public_buildings ? (
                <ToneBadge
                  tone="info"
                  icon="Check"
                  label="Dapat buat gedung umum"
                />
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: 'Aksi',
        align: 'right',
        accessor: (row) => (
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<ShieldCheck className="h-4 w-4" />}
            onClick={() => openAssignmentModal(row)}
          >
            Kelola Assignment
          </Button>
        ),
      },
    ],
    [unitMap, buildingMap, unitActiveAdminCount, openAssignmentModal],
  );

  const matrixColumns: DataTableColumn<RoleMatrixRow>[] = React.useMemo(
    () => [
      {
        id: 'capability',
        header: 'Kapabilitas / Wewenang',
        accessor: (row) => (
          <span className="font-medium text-[var(--text-primary)]">
            {row.capability}
          </span>
        ),
      },
      {
        id: 'ditmawa',
        header: 'Ditmawa',
        accessor: (row) =>
          row.ditmawa ? (
            <Check className="h-4 w-4 text-[var(--success-fg)]" aria-label="Diizinkan" />
          ) : (
            <Minus className="h-4 w-4 text-[var(--text-muted)]" aria-label="Tidak diizinkan" />
          ),
      },
      {
        id: 'logas',
        header: 'LOGAS/ASUS',
        accessor: (row) =>
          row.logas ? (
            <Check className="h-4 w-4 text-[var(--success-fg)]" aria-label="Diizinkan" />
          ) : (
            <Minus className="h-4 w-4 text-[var(--text-muted)]" aria-label="Tidak diizinkan" />
          ),
      },
      {
        id: 'faculty',
        header: 'Fakultas',
        accessor: (row) =>
          row.faculty ? (
            <Check className="h-4 w-4 text-[var(--success-fg)]" aria-label="Diizinkan" />
          ) : (
            <Minus className="h-4 w-4 text-[var(--text-muted)]" aria-label="Tidak diizinkan" />
          ),
      },
      {
        id: 'superAdmin',
        header: 'Super Admin',
        accessor: (row) =>
          row.superAdmin ? (
            <Check className="h-4 w-4 text-[var(--success-fg)]" aria-label="Diizinkan" />
          ) : (
            <Minus className="h-4 w-4 text-[var(--text-muted)]" aria-label="Tidak diizinkan" />
          ),
      },
    ],
    [],
  );

  const getCompatibleAdminsForBuilding = (bld: Building): AdminAccount[] => {
    if (bld.facility_type === 'PUBLIC') {
      return accounts.filter((a) => a.is_active && a.role === 'LOGAS');
    }
    return accounts.filter(
      (a) =>
        a.is_active &&
        a.role === 'FACULTY' &&
        a.assignment.unit_ids.includes(bld.owner_unit_id),
    );
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Hak Akses &amp; Assignment
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Tinjau batas dasar peran sistem, kelola cakupan unit dan gedung per
            petugas, serta tugaskan pengelola untuk gedung yang belum bertuan.
          </p>
        </div>
      </div>

      <Tabs
        ariaLabel="Tab hak akses dan assignment"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as AssignmentTab)}
        items={[
          {
            value: 'assignments',
            label: 'Assignment Admin',
            count: accounts.length,
          },
          {
            value: 'orphan',
            label: 'Gedung Tanpa Pengelola',
            count: orphanBuildings.length,
          },
          {
            value: 'matrix',
            label: 'Matriks Role',
          },
        ]}
      />

      {activeTab === 'matrix' ? (
        <div className="space-y-4">
          <AlertBanner
            tone="info"
            title="Matriks peran dasar bersifat hanya baca"
            description="Pemisahan wewenang antara pemeriksaan surat (Ditmawa), pengelolaan jadwal/aset umum (LOGAS/ASUS), persetujuan fakultas satu jalur, dan tata kelola (Super Admin) dijaga oleh sistem."
          />

          <DataTable
            caption="Matriks hak akses dasar peran AlurRuang"
            columns={matrixColumns}
            rows={ROLE_MATRIX_ROWS}
            getRowId={(r) => r.id}
            renderMobileCard={(row) => (
              <div className="space-y-2">
                <p className="m-0 font-semibold text-[var(--text-primary)]">
                  {row.capability}
                </p>
                <div className="flex flex-wrap gap-2 text-[12px]">
                  <ToneBadge
                    tone={row.ditmawa ? 'success' : 'neutral'}
                    icon={row.ditmawa ? 'Check' : 'X'}
                    label={`Ditmawa: ${row.ditmawa ? 'Ya' : 'Tidak'}`}
                  />
                  <ToneBadge
                    tone={row.logas ? 'success' : 'neutral'}
                    icon={row.logas ? 'Check' : 'X'}
                    label={`LOGAS: ${row.logas ? 'Ya' : 'Tidak'}`}
                  />
                  <ToneBadge
                    tone={row.faculty ? 'success' : 'neutral'}
                    icon={row.faculty ? 'Check' : 'X'}
                    label={`Fakultas: ${row.faculty ? 'Ya' : 'Tidak'}`}
                  />
                  <ToneBadge
                    tone={row.superAdmin ? 'success' : 'neutral'}
                    icon={row.superAdmin ? 'Check' : 'X'}
                    label={`Super Admin: ${row.superAdmin ? 'Ya' : 'Tidak'}`}
                  />
                </div>
              </div>
            )}
          />
        </div>
      ) : null}

      {activeTab === 'assignments' ? (
        <div className="space-y-4">
          <AlertBanner
            tone="warning"
            title="Perlindungan pengelola terakhir"
            description="Sistem menolak pencabutan petugas aktif terakhir dari unit aktif. Pastikan terdapat petugas pengganti aktif sebelum mencabut penugasan unit."
          />

          <DataTable
            caption="Daftar assignment unit dan gedung petugas"
            columns={assignmentColumns}
            rows={filteredAccounts}
            getRowId={(r) => r.id}
            loading={loading}
            error={error}
            onRetry={() => void loadData()}
            emptyTitle="Tidak ada akun petugas yang cocok"
            emptyDescription="Ubah filter atau kata kunci untuk menampilkan assignment akun lainnya."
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
                <div className="flex flex-col gap-3 md:grid md:grid-cols-12 md:items-end">
                  <div className="min-w-0 md:col-span-4">
                    <SearchInput
                      label="Cari akun petugas"
                      value={searchInput}
                      onValueChange={setSearchInput}
                      debounceMs={0}
                      placeholder="Nama atau email petugas…"
                    />
                  </div>
                  <div className="hidden min-w-0 md:col-span-2 md:block">
                    <Select
                      label="Peran"
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                      options={[
                        { value: '', label: 'Semua Peran' },
                        { value: 'DITMAWA', label: 'Ditmawa' },
                        { value: 'LOGAS', label: 'LOGAS/ASUS' },
                        { value: 'FACULTY', label: 'Fakultas' },
                        { value: 'SUPER_ADMIN', label: 'Super Admin' },
                      ]}
                    />
                  </div>
                  <div className="hidden min-w-0 md:col-span-3 md:block">
                    <Select
                      label="Unit"
                      value={unitFilter}
                      onChange={(e) => setUnitFilter(e.target.value)}
                      options={[
                        { value: '', label: 'Semua Unit' },
                        ...units.map((u) => ({ value: u.id, label: u.name })),
                      ]}
                    />
                  </div>
                  <div className="hidden min-w-0 md:col-span-3 md:block">
                    <Select
                      label="Gedung"
                      value={buildingFilter}
                      onChange={(e) => setBuildingFilter(e.target.value)}
                      options={[
                        { value: '', label: 'Semua Gedung' },
                        ...buildings.map((b) => ({
                          value: b.id,
                          label: b.name,
                        })),
                      ]}
                    />
                  </div>

                  <div className="flex items-center justify-end md:hidden">
                    <Button
                      variant="secondary"
                      fullWidth
                      leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
                      onClick={() => {
                        setDraftRole(roleFilter);
                        setDraftUnit(unitFilter);
                        setDraftBuilding(buildingFilter);
                        setDrawerOpen(true);
                      }}
                    >
                      Filter
                      {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                    </Button>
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
                      {row.full_name}
                    </p>
                    <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                      {row.email}
                    </p>
                  </div>
                  <RoleBadge role={row.role} compact />
                </div>

                <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                  Unit:{' '}
                  {row.assignment.unit_ids.length > 0
                    ? row.assignment.unit_ids
                        .map((id) => unitMap.get(id)?.name ?? id)
                        .join(', ')
                    : '—'}
                </p>

                <Button
                  variant="secondary"
                  fullWidth
                  leadingIcon={<ShieldCheck className="h-4 w-4" />}
                  onClick={() => openAssignmentModal(row)}
                >
                  Kelola Assignment
                </Button>
              </div>
            )}
          />
        </div>
      ) : null}

      {activeTab === 'orphan' ? (
        <SectionCard
          title="Gedung Aktif Tanpa Pengelola"
          description="Gedung yang belum memiliki petugas aktif tertaut. Tugaskan petugas agar pengelolaan ruangan dan persetujuan jadwal berjalan."
        >
          {orphanBuildings.length === 0 ? (
            <AlertBanner
              tone="success"
              title="Semua gedung aktif telah memiliki pengelola"
              description="Tidak ditemukan gedung aktif tanpa petugas penanggung jawab saat ini."
            />
          ) : (
            <div className="space-y-4">
              {orphanBuildings.map((bld) => {
                const compatible = getCompatibleAdminsForBuilding(bld);
                const chosenId =
                  selectedAssigneeByBuilding[bld.id] ?? compatible[0]?.id ?? '';
                const chosenAcc =
                  compatible.find((a) => a.id === chosenId) ?? compatible[0];

                return (
                  <div
                    key={bld.id}
                    className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-[var(--warning-border)]/40 bg-[var(--surface)] p-4 md:flex-row md:items-center md:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2
                          className="h-4 w-4 text-[var(--warning-fg)]"
                          aria-hidden="true"
                        />
                        <h3 className="m-0 text-[16px] font-semibold text-[var(--text-primary)]">
                          {bld.name}
                        </h3>
                        <span className="mono-ref rounded bg-[var(--slate-100)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]">
                          {bld.code}
                        </span>
                        <ToneBadge
                          tone="warning"
                          icon="TriangleAlert"
                          label="Belum ada pengelola"
                        />
                      </div>
                      <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                        {bld.location} · Pemilik:{' '}
                        {bld.owner_unit_name ||
                          unitMap.get(bld.owner_unit_id)?.name ||
                          bld.owner_unit_id}
                      </p>
                      <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                        {bld.description}
                      </p>
                    </div>

                    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end md:shrink-0">
                      {compatible.length > 0 ? (
                        <>
                          <div className="min-w-[220px]">
                            <Select
                              label="Pilih petugas pengelola"
                              value={chosenId}
                              onChange={(e) =>
                                setSelectedAssigneeByBuilding((prev) => ({
                                  ...prev,
                                  [bld.id]: e.target.value,
                                }))
                              }
                              options={compatible.map((a) => ({
                                value: a.id,
                                label: `${a.full_name} (${a.email})`,
                              }))}
                            />
                          </div>
                          <Button
                            variant="primary"
                            leadingIcon={<UserCheck className="h-4 w-4" />}
                            onClick={() => {
                              if (chosenAcc) {
                                openAssignmentModal(chosenAcc, bld.id);
                              }
                            }}
                          >
                            Tugaskan Pengelola
                          </Button>
                        </>
                      ) : (
                        <ToneBadge
                          tone="danger"
                          icon="TriangleAlert"
                          label="Belum ada akun petugas yang kompatibel aktif"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      ) : null}

      <MobileFilterDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Filter Assignment"
        activeCount={activeFilterCount}
        onApply={() => {
          setRoleFilter(draftRole);
          setUnitFilter(draftUnit);
          setBuildingFilter(draftBuilding);
        }}
        onReset={() => {
          setDraftRole('');
          setDraftUnit('');
          setDraftBuilding('');
          setRoleFilter('');
          setUnitFilter('');
          setBuildingFilter('');
        }}
      >
        <Select
          label="Peran"
          value={draftRole}
          onChange={(e) => setDraftRole(e.target.value)}
          options={[
            { value: '', label: 'Semua Peran' },
            { value: 'DITMAWA', label: 'Ditmawa' },
            { value: 'LOGAS', label: 'LOGAS/ASUS' },
            { value: 'FACULTY', label: 'Fakultas' },
            { value: 'SUPER_ADMIN', label: 'Super Admin' },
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
      </MobileFilterDrawer>
    </div>
  );
}
