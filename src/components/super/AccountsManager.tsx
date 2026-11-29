'use client';

// PRD Ref: S02, M17, M26; Design Ref: §8.3, §10, §12.6
// Super Admin Accounts Manager: search, role/unit/status filters,
// create account (M26), edit account (M26), reissue activation/reset link (M26),
// and deactivate account (M17 with last Super Admin & last unit admin protection).

import * as React from 'react';
import {
  KeyRound,
  Pencil,
  RotateCcw,
  ShieldOff,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { api, fetchAllPages, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import { formatWibDateTime } from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import {
  Button,
  DataTable,
  FilterChip,
  Pagination,
  RoleBadge,
  SearchInput,
  Select,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { AdminAccount, Building, RoleCode, Unit } from '@/types/domain';

type AdminRole = Exclude<RoleCode, 'PUBLIC'>;
type AccountStatusFilter = 'all' | 'active' | 'invited' | 'inactive';

const ROLE_FILTER_OPTIONS = [
  { value: '', label: 'Semua Peran' },
  { value: 'DITMAWA', label: 'Admin Ditmawa' },
  { value: 'LOGAS', label: 'Admin LOGAS/ASUS' },
  { value: 'FACULTY', label: 'Admin Kemahasiswaan Fakultas' },
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
];

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'Semua Status' },
  { value: 'active', label: 'Aktif' },
  { value: 'invited', label: 'Menunggu Aktivasi' },
  { value: 'inactive', label: 'Nonaktif' },
];

export function AccountsManager() {
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [accounts, setAccounts] = React.useState<AdminAccount[]>([]);
  const [units, setUnits] = React.useState<Unit[]>([]);
  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<string>('');
  const [unitFilter, setUnitFilter] = React.useState<string>('');
  const [statusFilter, setStatusFilter] =
    React.useState<AccountStatusFilter>('all');
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  // Mobile filter drawer draft state
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [draftRole, setDraftRole] = React.useState('');
  const [draftUnit, setDraftUnit] = React.useState('');
  const [draftStatus, setDraftStatus] =
    React.useState<AccountStatusFilter>('all');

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
      const [allAccounts, unitRes, dirRes] = await Promise.all([
        fetchAllPages((page, page_size) =>
          api.super.listAccounts({ page, page_size }),
        ),
        api.super.listUnits(),
        api.super.listGlobalDirectory(),
      ]);
      setAccounts(allAccounts);
      setUnits(unitRes.items);
      setBuildings(dirRes.buildings);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Daftar akun petugas tidak dapat dimuat saat ini.',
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

  const filteredAccounts = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (roleFilter && acc.role !== (roleFilter as AdminRole)) return false;
      if (unitFilter && !acc.assignment.unit_ids.includes(unitFilter)) {
        return false;
      }
      if (
        statusFilter === 'active' &&
        (!acc.is_active || acc.activation_pending)
      ) {
        return false;
      }
      if (statusFilter === 'invited' && !acc.activation_pending) return false;
      if (
        statusFilter === 'inactive' &&
        (acc.is_active || acc.activation_pending)
      ) {
        return false;
      }
      if (q) {
        const hay = `${acc.full_name} ${acc.email} ${acc.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, roleFilter, unitFilter, statusFilter, debouncedSearch]);

  const totalItems = filteredAccounts.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedAccounts = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAccounts.slice(start, start + pageSize);
  }, [filteredAccounts, safePage, pageSize]);

  const openCreateModal = () => {
    openOverlay('account-form', {
      mode: 'create',
      units,
      buildings,
      onSaved: () => void loadData(),
    });
  };

  const openEditModal = React.useCallback(
    (acc: AdminAccount) => {
      openOverlay('account-form', {
        mode: 'edit',
        account: acc,
        units,
        buildings,
        onSaved: () => void loadData(),
      });
    },
    [openOverlay, units, buildings, loadData],
  );

  const openResetModal = React.useCallback(
    (acc: AdminAccount) => {
      openOverlay('account-form', {
        mode: 'reset',
        account: acc,
        units,
        buildings,
        onSaved: () => void loadData(),
      });
    },
    [openOverlay, units, buildings, loadData],
  );

  const openDeactivateModal = React.useCallback(
    (acc: AdminAccount) => {
      const otherActiveSuperAdmins = accounts.filter(
        (a) =>
          a.id !== acc.id &&
          a.role === 'SUPER_ADMIN' &&
          a.is_active &&
          !a.activation_pending,
      );

      const dependencies: Array<{
        label: string;
        count?: number;
        blocking?: boolean;
      }> = [];

      if (acc.role === 'SUPER_ADMIN' && otherActiveSuperAdmins.length === 0) {
        dependencies.push({
          label: 'Super Admin aktif terakhir tidak dapat dinonaktifkan',
          blocking: true,
        });
      }

      for (const uid of acc.assignment.unit_ids) {
        const unit = unitMap.get(uid);
        if (!unit || !unit.is_active) continue;
        const otherUnitAdmins = accounts.filter(
          (a) =>
            a.id !== acc.id &&
            a.is_active &&
            !a.activation_pending &&
            a.assignment.unit_ids.includes(uid),
        );
        if (otherUnitAdmins.length === 0) {
          dependencies.push({
            label: `Pengelola aktif terakhir pada unit "${unit.name}" (tugaskan pengganti terlebih dahulu)`,
            blocking: true,
          });
        }
      }

      openOverlay('deactivate-confirm', {
        entityLabel: 'Akun Petugas',
        entityName: `${acc.full_name} (${acc.email})`,
        actionLabel: 'Nonaktifkan Akun',
        dependencies,
        requireReason: true,
        reasonLabel: 'Alasan penonaktifan akun',
        onConfirm: async (reason) => {
          await api.super.deactivateAccount(acc.id, {
            expected_version: acc.version,
            reason,
          });
          toast({
            tone: 'info',
            title: 'Akun dinonaktifkan',
            message: `${acc.full_name} tidak lagi memiliki akses login.`,
          });
          await loadData();
        },
      });
    },
    [accounts, unitMap, openOverlay, toast, loadData],
  );

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter('');
    setUnitFilter('');
    setStatusFilter('all');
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
    if (roleFilter) {
      const roleLabel =
        ROLE_FILTER_OPTIONS.find((r) => r.value === roleFilter)?.label ??
        roleFilter;
      chips.push({
        id: 'role',
        label: `Peran: ${roleLabel}`,
        onRemove: () => {
          setRoleFilter('');
          setPage(1);
        },
      });
    }
    if (unitFilter) {
      chips.push({
        id: 'unit',
        label: `Unit: ${unitMap.get(unitFilter)?.name ?? unitFilter}`,
        onRemove: () => {
          setUnitFilter('');
          setPage(1);
        },
      });
    }
    if (statusFilter !== 'all') {
      const statusLabel =
        STATUS_FILTER_OPTIONS.find((s) => s.value === statusFilter)?.label ??
        statusFilter;
      chips.push({
        id: 'status',
        label: `Status: ${statusLabel}`,
        onRemove: () => {
          setStatusFilter('all');
          setPage(1);
        },
      });
    }
    return chips;
  }, [debouncedSearch, roleFilter, unitFilter, statusFilter, unitMap]);

  const activeFilterCount =
    (roleFilter ? 1 : 0) +
    (unitFilter ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0);

  const formatScopeSummary = React.useCallback(
    (acc: AdminAccount) => {
      if (acc.role === 'SUPER_ADMIN') {
        return 'Tata kelola sistem (tanpa unit/gedung)';
      }
      const unitNames = acc.assignment.unit_ids
        .map((id) => unitMap.get(id)?.code || unitMap.get(id)?.name || id)
        .join(', ');
      const bldNames = acc.assignment.building_ids
        .map((id) => buildingMap.get(id)?.code || buildingMap.get(id)?.name || id)
        .join(', ');

      return [
        unitNames ? `Unit: ${unitNames}` : null,
        bldNames ? `Gedung: ${bldNames}` : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'Belum ada cakupan';
    },
    [unitMap, buildingMap],
  );

  const columns: DataTableColumn<AdminAccount>[] = React.useMemo(
    () => [
      {
        id: 'account',
        header: 'Petugas',
        accessor: (row) => (
          <div className="min-w-0">
            <p className="m-0 font-semibold text-[var(--text-primary)]">
              {row.full_name}
            </p>
            <p className="m-0 truncate text-[12px] text-[var(--text-secondary)]">
              {row.email}
            </p>
          </div>
        ),
      },
      {
        id: 'role',
        header: 'Peran',
        accessor: (row) => (
          <div className="space-y-1">
            <RoleBadge role={row.role} compact />
            {row.role === 'LOGAS' && row.assignment.can_create_public_buildings ? (
              <p className="m-0 text-[11px] font-medium text-[var(--info-fg)]">
                Izin buat gedung umum
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: 'scope',
        header: 'Cakupan Unit / Gedung',
        accessor: (row) => (
          <span className="text-[13px] text-[var(--text-secondary)]">
            {formatScopeSummary(row)}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        accessor: (row) => {
          if (row.activation_pending) {
            return (
              <ToneBadge
                tone="warning"
                icon="Clock"
                label="Menunggu Aktivasi"
              />
            );
          }
          if (row.is_active) {
            return <ToneBadge tone="success" icon="Check" label="Aktif" />;
          }
          return <ToneBadge tone="neutral" icon="Ban" label="Nonaktif" />;
        },
      },
      {
        id: 'lastLogin',
        header: 'Login Terakhir (WIB)',
        accessor: (row) => (
          <span className="tabular text-[13px] text-[var(--text-secondary)]">
            {row.last_login_at
              ? formatWibDateTime(row.last_login_at)
              : 'Belum pernah login'}
          </span>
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
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<KeyRound className="h-4 w-4" />}
              onClick={() => openResetModal(row)}
            >
              Link Aktivasi
            </Button>
            {row.is_active ? (
              <Button
                variant="danger"
                size="sm"
                leadingIcon={<ShieldOff className="h-4 w-4" />}
                onClick={() => openDeactivateModal(row)}
              >
                Nonaktifkan
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [formatScopeSummary, openEditModal, openResetModal, openDeactivateModal],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Kelola Akun Petugas
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Tambah akun petugas baru, terbitkan tautan aktivasi sekali pakai
            tanpa kata sandi awal, ubah peran, atau nonaktifkan akun secara
            terkendali.
          </p>
        </div>

        <Button
          variant="primary"
          leadingIcon={<UserPlus className="h-4 w-4" />}
          onClick={openCreateModal}
        >
          Buat Akun
        </Button>
      </div>

      <DataTable
        caption="Daftar akun petugas AlurRuang"
        columns={columns}
        rows={pagedAccounts}
        getRowId={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={() => void loadData()}
        emptyTitle="Tidak ada akun petugas yang cocok"
        emptyDescription="Sesuaikan kata kunci atau reset filter untuk melihat seluruh akun petugas."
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
              <div className="min-w-0 md:col-span-5">
                <SearchInput
                  label="Cari nama atau email"
                  value={searchInput}
                  onValueChange={setSearchInput}
                  debounceMs={0}
                  placeholder="Nama petugas atau alamat email…"
                />
              </div>

              <div className="hidden min-w-0 md:col-span-3 md:block">
                <Select
                  label="Peran"
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setPage(1);
                  }}
                  options={ROLE_FILTER_OPTIONS}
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
                  label="Status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as AccountStatusFilter);
                    setPage(1);
                  }}
                  options={STATUS_FILTER_OPTIONS}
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
                    setDraftStatus(statusFilter);
                    setDrawerOpen(true);
                  }}
                >
                  Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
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
                <p className="m-0 break-all text-[13px] text-[var(--text-secondary)]">
                  {row.email}
                </p>
              </div>
              {row.activation_pending ? (
                <ToneBadge
                  tone="warning"
                  icon="Clock"
                  label="Menunggu Aktivasi"
                />
              ) : row.is_active ? (
                <ToneBadge tone="success" icon="Check" label="Aktif" />
              ) : (
                <ToneBadge tone="neutral" icon="Ban" label="Nonaktif" />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <RoleBadge role={row.role} compact />
              <span className="text-[12px] text-[var(--text-secondary)]">
                {formatScopeSummary(row)}
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                variant="secondary"
                className="flex-1"
                leadingIcon={<Pencil className="h-4 w-4" />}
                onClick={() => openEditModal(row)}
              >
                Edit
              </Button>
              <Button
                variant="secondary"
                className="flex-1"
                leadingIcon={<KeyRound className="h-4 w-4" />}
                onClick={() => openResetModal(row)}
              >
                Link Aktivasi
              </Button>
              {row.is_active ? (
                <Button
                  variant="danger"
                  fullWidth
                  leadingIcon={<ShieldOff className="h-4 w-4" />}
                  onClick={() => openDeactivateModal(row)}
                >
                  Nonaktifkan
                </Button>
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

      <MobileFilterDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Filter Akun Petugas"
        activeCount={activeFilterCount}
        onApply={() => {
          setRoleFilter(draftRole);
          setUnitFilter(draftUnit);
          setStatusFilter(draftStatus);
          setPage(1);
        }}
        onReset={() => {
          setDraftRole('');
          setDraftUnit('');
          setDraftStatus('all');
          setRoleFilter('');
          setUnitFilter('');
          setStatusFilter('all');
          setPage(1);
        }}
      >
        <Select
          label="Peran"
          value={draftRole}
          onChange={(e) => setDraftRole(e.target.value)}
          options={ROLE_FILTER_OPTIONS}
        />
        <Select
          label="Unit"
          value={draftUnit}
          onChange={(e) => setDraftUnit(e.target.value)}
          options={[
            { value: '', label: 'Semua Unit' },
            ...units.map((u) => ({ value: u.id, label: `${u.name} (${u.code})` })),
          ]}
        />
        <Select
          label="Status"
          value={draftStatus}
          onChange={(e) => setDraftStatus(e.target.value as AccountStatusFilter)}
          options={STATUS_FILTER_OPTIONS}
        />
      </MobileFilterDrawer>
    </div>
  );
}
