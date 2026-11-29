'use client';

// PRD Ref: M26, S02; Design Ref: §8.1, §12.6, §13, §16.2
// Super Admin account creation, edit, and activation/reset link modal.
// Never displays plaintext passwords; shows single-use /admin/aktivasi#token=... link once.

import * as React from 'react';
import {
  Check,
  Copy,
  KeyRound,
  ShieldAlert,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { formatWibDateTime } from '@/lib/ui/date-time';
import { getRoleLabel } from '@/lib/ui/permissions';
import { copyTextSafely } from '@/components/applications/applicant-helpers';
import {
  AlertBanner,
  Button,
  Checkbox,
  RoleBadge,
  Select,
  Switch,
  TextInput,
} from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  AccountFormModalProps,
  OverlayInjectedProps,
} from '../registry';
import type { Building, RoleCode, Unit } from '@/types/domain';

type AdminRole = Exclude<RoleCode, 'PUBLIC'>;

const ROLE_OPTIONS: Array<{ value: AdminRole; label: string }> = [
  { value: 'DITMAWA', label: 'Admin Ditmawa' },
  { value: 'LOGAS', label: 'Admin LOGAS/ASUS' },
  { value: 'FACULTY', label: 'Admin Kemahasiswaan Fakultas' },
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
];

interface IssuedActivationState {
  accountId: string;
  fullName: string;
  email: string;
  role: AdminRole;
  activationToken: string;
  expiresAt: string;
  isNewAccount: boolean;
}

function getDefaultScopeForRole(
  role: AdminRole,
  units: Unit[],
  currentUnitIds: string[],
  currentBuildingIds: string[],
  buildings: Building[],
  currentCanCreate: boolean,
): {
  unitIds: string[];
  buildingIds: string[];
  canCreatePublicBuildings: boolean;
} {
  if (role === 'SUPER_ADMIN') {
    return {
      unitIds: [],
      buildingIds: [],
      canCreatePublicBuildings: false,
    };
  }
  if (role === 'DITMAWA') {
    const ditmawaUnit = units.find((u) => u.type === 'DITMAWA' && u.is_active);
    return {
      unitIds: ditmawaUnit ? [ditmawaUnit.id] : [],
      buildingIds: [],
      canCreatePublicBuildings: false,
    };
  }
  if (role === 'LOGAS') {
    const logasUnit = units.find((u) => u.type === 'LOGAS' && u.is_active);
    const validBuildings = currentBuildingIds.filter((bid) =>
      buildings.some((b) => b.id === bid && b.facility_type === 'PUBLIC'),
    );
    return {
      unitIds: logasUnit ? [logasUnit.id] : [],
      buildingIds: validBuildings,
      canCreatePublicBuildings: currentCanCreate,
    };
  }
  // FACULTY
  const facultyUnits = units.filter((u) => u.type === 'FACULTY' && u.is_active);
  const validUnits = currentUnitIds.filter((uid) =>
    facultyUnits.some((u) => u.id === uid),
  );
  const nextUnits =
    validUnits.length > 0
      ? validUnits
      : facultyUnits[0]
        ? [facultyUnits[0].id]
        : [];
  const validBuildings = currentBuildingIds.filter((bid) =>
    buildings.some(
      (b) =>
        b.id === bid &&
        b.facility_type === 'FACULTY' &&
        nextUnits.includes(b.owner_unit_id),
    ),
  );
  return {
    unitIds: nextUnits,
    buildingIds: validBuildings,
    canCreatePublicBuildings: false,
  };
}

export function AccountFormModal({
  mode,
  account,
  units: initialUnits,
  buildings: initialBuildings,
  onSaved,
  close,
  replace,
  setPending,
  pending,
}: AccountFormModalProps & OverlayInjectedProps) {
  const { toast } = useToast();

  const [units, setUnits] = React.useState<Unit[]>(initialUnits ?? []);
  const [buildings, setBuildings] = React.useState<Building[]>(
    initialBuildings ?? [],
  );
  const [loadingRefs, setLoadingRefs] = React.useState(
    !initialUnits || !initialBuildings,
  );

  const [fullName, setFullName] = React.useState(account?.full_name ?? '');
  const [email, setEmail] = React.useState(account?.email ?? '');
  const [role, setRole] = React.useState<AdminRole>(account?.role ?? 'LOGAS');
  const [isActive, setIsActive] = React.useState(account?.is_active ?? true);
  const [unitIds, setUnitIds] = React.useState<string[]>(
    account?.assignment.unit_ids ?? [],
  );
  const [buildingIds, setBuildingIds] = React.useState<string[]>(
    account?.assignment.building_ids ?? [],
  );
  const [canCreatePublicBuildings, setCanCreatePublicBuildings] =
    React.useState(account?.assignment.can_create_public_buildings ?? false);

  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [issuedActivation, setIssuedActivation] =
    React.useState<IssuedActivationState | null>(null);
  const [copiedLink, setCopiedLink] = React.useState(false);

  const submittingRef = React.useRef(false);

  React.useEffect(() => {
    let cancelled = false;
    if (initialUnits && initialBuildings) {
      setLoadingRefs(false);
      return;
    }
    const loadRefs = async () => {
      try {
        const [unitRes, dirRes] = await Promise.all([
          api.super.listUnits(),
          api.super.listGlobalDirectory(),
        ]);
        if (cancelled) return;
        setUnits(unitRes.items);
        setBuildings(dirRes.buildings);
        if (mode === 'create' && unitIds.length === 0) {
          const defaults = getDefaultScopeForRole(
            role,
            unitRes.items,
            [],
            [],
            dirRes.buildings,
            false,
          );
          setUnitIds(defaults.unitIds);
          setBuildingIds(defaults.buildingIds);
        }
      } catch {
        // Fallback silently; submit will validate
      } finally {
        if (!cancelled) setLoadingRefs(false);
      }
    };
    void loadRefs();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ensure create mode gets default LOGAS unit once units arrive
  React.useEffect(() => {
    if (mode !== 'create' || units.length === 0) return;
    if (role === 'LOGAS' && unitIds.length === 0) {
      const logasUnit = units.find((u) => u.type === 'LOGAS' && u.is_active);
      if (logasUnit) setUnitIds([logasUnit.id]);
    } else if (role === 'DITMAWA' && unitIds.length === 0) {
      const ditmawaUnit = units.find(
        (u) => u.type === 'DITMAWA' && u.is_active,
      );
      if (ditmawaUnit) setUnitIds([ditmawaUnit.id]);
    }
  }, [mode, role, unitIds.length, units]);

  const handleRoleChange = (nextRole: AdminRole) => {
    setRole(nextRole);
    const normalized = getDefaultScopeForRole(
      nextRole,
      units,
      unitIds,
      buildingIds,
      buildings,
      canCreatePublicBuildings,
    );
    setUnitIds(normalized.unitIds);
    setBuildingIds(normalized.buildingIds);
    setCanCreatePublicBuildings(normalized.canCreatePublicBuildings);
    setSubmitError(null);
  };

  const toggleUnit = (id: string, checked: boolean) => {
    const nextUnits = checked
      ? Array.from(new Set([...unitIds, id]))
      : unitIds.filter((x) => x !== id);
    setUnitIds(nextUnits);
    if (role === 'FACULTY') {
      setBuildingIds((prev) =>
        prev.filter((bid) =>
          buildings.some(
            (b) => b.id === bid && nextUnits.includes(b.owner_unit_id),
          ),
        ),
      );
    }
  };

  const toggleBuilding = (id: string, checked: boolean) => {
    setBuildingIds((prev) =>
      checked ? Array.from(new Set([...prev, id])) : prev.filter((x) => x !== id),
    );
  };

  const activationPath = issuedActivation
    ? `/admin/aktivasi#token=${issuedActivation.activationToken}`
    : '';

  const handleCopyActivationLink = async () => {
    if (!activationPath) return;
    const fullUrl =
      typeof window !== 'undefined' && window.location.origin
        ? `${window.location.origin}${activationPath}`
        : activationPath;
    const ok = await copyTextSafely(fullUrl);
    if (ok) {
      setCopiedLink(true);
      toast({
        tone: 'success',
        title: 'Tautan aktivasi disalin',
        message: 'Kirimkan tautan sekali pakai ini melalui saluran aman kepada petugas.',
      });
      window.setTimeout(() => setCopiedLink(false), 2500);
    } else {
      toast({
        tone: 'warning',
        title: 'Salin manual',
        message: 'Pilih teks tautan aktivasi secara manual untuk menyalinnya.',
      });
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    if (mode === 'reset') {
      if (!account) return;
      submittingRef.current = true;
      setSubmitError(null);
      setPending(true);
      try {
        const res = await api.super.generateActivationToken(account.id);
        submittingRef.current = false;
        setPending(false);
        setIssuedActivation({
          accountId: account.id,
          fullName: account.full_name,
          email: account.email,
          role: account.role,
          activationToken: res.activation_token,
          expiresAt: res.expires_at,
          isNewAccount: false,
        });
        toast({
          tone: 'info',
          title: 'Tautan aktivasi ulang diterbitkan',
          message: 'Sesi aktif akun tersebut telah dihentikan.',
        });
        await onSaved?.();
      } catch (err: unknown) {
        submittingRef.current = false;
        setPending(false);
        setSubmitError(
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Tautan aktivasi tidak dapat diterbitkan.',
        );
      }
      return;
    }

    const nextErrors: Record<string, string> = {};
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      nextErrors.full_name = 'Nama lengkap minimal 2 karakter.';
    }
    if (mode === 'create' && !trimmedEmail.includes('@')) {
      nextErrors.email = 'Alamat email petugas tidak valid.';
    }
    if (role === 'FACULTY' && unitIds.length === 0) {
      nextErrors.unit_ids = 'Pilih minimal satu fakultas untuk Admin Fakultas.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    submittingRef.current = true;
    setPending(true);

    try {
      if (mode === 'create') {
        const created = await api.super.createAccount({
          full_name: trimmedName,
          email: trimmedEmail,
          role,
          unit_ids: unitIds,
          building_ids: buildingIds,
          can_create_public_buildings:
            role === 'LOGAS' ? canCreatePublicBuildings : false,
        });
        submittingRef.current = false;
        setPending(false);
        setIssuedActivation({
          accountId: created.account.id,
          fullName: created.account.full_name,
          email: created.account.email,
          role: created.account.role,
          activationToken: created.activation_token,
          expiresAt: created.activation_expires_at,
          isNewAccount: true,
        });
        toast({
          tone: 'success',
          title: 'Akun petugas dibuat',
          message:
            'Salin tautan aktivasi sekali pakai untuk diserahkan kepada petugas.',
        });
        await onSaved?.(created.account);
        return;
      }

      if (!account) return;
      const updated = await api.super.updateAccount(account.id, {
        full_name: trimmedName,
        role,
        is_active: account.activation_pending ? account.is_active : isActive,
        unit_ids: unitIds,
        building_ids: buildingIds,
        can_create_public_buildings:
          role === 'LOGAS' ? canCreatePublicBuildings : false,
        expected_version: account.version,
      });
      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'success',
        title: 'Akun petugas diperbarui',
        message: 'Perubahan peran dan cakupan akun telah disimpan.',
      });
      await onSaved?.(updated.data);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (
        isApiError(err) &&
        err.status === 409 &&
        err.code === 'STALE_VERSION'
      ) {
        replace('stale-conflict', {
          title: 'Data akun telah diperbarui',
          message: err.message,
          deltaItems: account
            ? [
                {
                  label: 'Akun',
                  before: `${account.full_name} (v${account.version})`,
                  after: 'Versi terbaru tersedia',
                },
              ]
            : undefined,
          onReload: async () => {
            await onSaved?.();
          },
          onBack: close,
        });
        return;
      }

      if (isApiError(err) && err.field_errors) {
        setFieldErrors(err.field_errors);
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Perubahan akun belum dapat disimpan.',
      );
    }
  };

  if (issuedActivation) {
    return (
      <>
        <OverlayHeader
          title={
            issuedActivation.isNewAccount
              ? 'Akun dibuat — tautan aktivasi sekali pakai'
              : 'Tautan aktivasi/reset baru diterbitkan'
          }
          description={`${issuedActivation.fullName} · ${issuedActivation.email}`}
          icon={<KeyRound className="h-5 w-5 text-[var(--info-fg)]" />}
          onClose={close}
        />

        <OverlayBody className="space-y-4">
          <AlertBanner
            tone="warning"
            title="Hanya ditampilkan satu kali — tanpa kata sandi awal"
            description="Sistem tidak pernah membuat atau menampilkan kata sandi plaintext. Tautan aktivasi sekali pakai di bawah ini hanya ditampilkan satu kali dan tidak dapat dilihat kembali setelah panel ini ditutup. Petugas akan menetapkan kata sandinya sendiri melalui tautan tersebut."
          />

          <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-control)] bg-[var(--slate-50)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Tautan Aktivasi Sekali Pakai
              </span>
              <RoleBadge role={issuedActivation.role} />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <code
                data-testid="activation-link-code"
                className="mono-ref min-w-0 flex-1 break-all rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2.5 text-[13px] font-semibold text-[var(--text-primary)] select-all"
              >
                {activationPath}
              </code>
              <Button
                variant="secondary"
                size="md"
                leadingIcon={
                  copiedLink ? (
                    <Check className="h-4 w-4 text-[var(--success-fg)]" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )
                }
                onClick={() => void handleCopyActivationLink()}
              >
                {copiedLink ? 'Tersalin' : 'Salin Tautan'}
              </Button>
            </div>

            <p className="tabular m-0 text-[12px] text-[var(--text-secondary)]">
              Berlaku hingga:{' '}
              <strong className="font-semibold text-[var(--text-primary)]">
                {formatWibDateTime(issuedActivation.expiresAt)}
              </strong>
            </p>
          </div>
        </OverlayBody>

        <OverlayFooter>
          <Button variant="primary" onClick={close}>
            Selesai &amp; Tutup
          </Button>
        </OverlayFooter>
      </>
    );
  }

  if (mode === 'reset' && account) {
    return (
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex min-h-0 flex-1 flex-col"
      >
        <OverlayHeader
          title="Terbitkan ulang tautan aktivasi / reset"
          description={`${account.full_name} · ${account.email}`}
          icon={<KeyRound className="h-5 w-5 text-[var(--warning-fg)]" />}
          onClose={close}
          closeDisabled={pending}
        />

        <OverlayBody className="space-y-4">
          <AlertBanner
            tone="warning"
            title="Sesi login aktif petugas akan langsung dihentikan"
            description="Menerbitkan tautan aktivasi/reset baru akan menandai akun sebagai menunggu aktivasi ulang, mencabut sesi aktif, dan menghasilkan tautan sekali pakai tanpa kata sandi plaintext."
          />

          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)]">
                {account.full_name}
              </span>
              <RoleBadge role={account.role} />
            </div>
            <p className="mt-1 mb-0 text-[var(--text-secondary)]">
              {account.email}
            </p>
          </div>

          {submitError ? (
            <AlertBanner
              tone="danger"
              title="Penerbitan tautan ditolak"
              description={submitError}
            />
          ) : null}
        </OverlayBody>

        <OverlayFooter>
          <Button variant="secondary" onClick={close} disabled={pending}>
            Batal
          </Button>
          <Button
            type="submit"
            variant="primary"
            pending={pending}
            pendingLabel="Menerbitkan tautan…"
          >
            Terbitkan Link Aktivasi
          </Button>
        </OverlayFooter>
      </form>
    );
  }

  const publicBuildings = buildings.filter((b) => b.facility_type === 'PUBLIC');
  const facultyUnits = units.filter((u) => u.type === 'FACULTY');
  const facultyBuildings = buildings.filter(
    (b) => b.facility_type === 'FACULTY' && unitIds.includes(b.owner_unit_id),
  );
  const ditmawaUnits = units.filter((u) => u.type === 'DITMAWA');
  const logasUnits = units.filter((u) => u.type === 'LOGAS');

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title={mode === 'create' ? 'Buat akun petugas baru' : 'Ubah akun petugas'}
        description={
          mode === 'create'
            ? 'Tetapkan peran dan cakupan unit/gedung. Petugas akan mengaktifkan akun melalui tautan sekali pakai.'
            : `${account?.email ?? ''} · Versi v${account?.version ?? 1}`
        }
        icon={
          mode === 'create' ? (
            <UserPlus className="h-5 w-5 text-[var(--primary)]" />
          ) : (
            <UserCog className="h-5 w-5 text-[var(--primary)]" />
          )
        }
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextInput
            label="Nama lengkap petugas"
            required
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (fieldErrors.full_name) {
                setFieldErrors((p) => ({ ...p, full_name: '' }));
              }
            }}
            placeholder="Contoh: Siti Rahmawati"
            error={fieldErrors.full_name || undefined}
            disabled={pending}
          />

          <TextInput
            label="Email resmi"
            type="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) {
                setFieldErrors((p) => ({ ...p, email: '' }));
              }
            }}
            placeholder="petugas@simulasi.alurruang.id"
            readOnly={mode === 'edit'}
            disabled={pending || mode === 'edit'}
            error={fieldErrors.email || undefined}
          />
        </div>

        <Select
          label="Peran akun"
          required
          value={role}
          onChange={(e) => handleRoleChange(e.target.value as AdminRole)}
          options={ROLE_OPTIONS}
          disabled={pending}
          helperText={`Hak akses dasar mengikuti peran ${getRoleLabel(role)}.`}
        />

        {mode === 'edit' && account && !account.activation_pending ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-3">
            <Switch
              label="Status akun aktif"
              description="Menonaktifkan akun akan mencabut sesi aktif. Sistem menolak penonaktifan Super Admin aktif terakhir atau admin aktif terakhir pada unit aktif."
              checked={isActive}
              onCheckedChange={setIsActive}
              disabled={pending}
            />
          </div>
        ) : null}

        {/* Role-matched assignment scope */}
        <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
          <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
            Cakupan Penugasan ({getRoleLabel(role)})
          </p>

          {loadingRefs ? (
            <p className="m-0 text-[13px] text-[var(--text-secondary)]">
              Memuat daftar unit dan gedung…
            </p>
          ) : role === 'SUPER_ADMIN' ? (
            <AlertBanner
              tone="info"
              title="Tata kelola sistem tanpa assignment operasional"
              description="Super Admin mengelola akun, unit, assignment, konfigurasi global, dan audit log hanya baca. Super Admin tidak mendapat assignment gedung atau persetujuan operasional."
            />
          ) : role === 'DITMAWA' ? (
            <div className="space-y-2">
              <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                Admin Ditmawa bertugas memeriksa surat pengajuan fasilitas umum pada unit Ditmawa.
              </p>
              {ditmawaUnits.map((u) => (
                <Checkbox
                  key={u.id}
                  label={`${u.name} (${u.code})`}
                  checked={unitIds.includes(u.id)}
                  onCheckedChange={(c) => toggleUnit(u.id, c === true)}
                  disabled={pending}
                />
              ))}
            </div>
          ) : role === 'LOGAS' ? (
            <div className="space-y-4">
              {logasUnits.length > 0 ? (
                <div className="space-y-1">
                  <p className="m-0 text-[13px] font-medium text-[var(--text-secondary)]">
                    Unit pengelola fasilitas umum
                  </p>
                  {logasUnits.map((u) => (
                    <Checkbox
                      key={u.id}
                      label={`${u.name} (${u.code})`}
                      checked={unitIds.includes(u.id)}
                      onCheckedChange={(c) => toggleUnit(u.id, c === true)}
                      disabled={pending}
                    />
                  ))}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <p className="m-0 text-[13px] font-medium text-[var(--text-secondary)]">
                  Gedung fasilitas umum yang dikelola
                </p>
                {publicBuildings.length === 0 ? (
                  <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                    Belum ada gedung fasilitas umum terdaftar.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {publicBuildings.map((b) => (
                      <Checkbox
                        key={b.id}
                        label={`${b.name} (${b.code})`}
                        description={b.location}
                        checked={buildingIds.includes(b.id)}
                        onCheckedChange={(c) => toggleBuilding(b.id, c === true)}
                        disabled={pending}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3.5 py-2.5">
                <Switch
                  label="Izinkan membuat gedung fasilitas umum baru"
                  description="Khusus koordinator LOGAS/ASUS untuk menambah master gedung umum baru."
                  checked={canCreatePublicBuildings}
                  onCheckedChange={setCanCreatePublicBuildings}
                  disabled={pending}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="m-0 text-[13px] font-medium text-[var(--text-secondary)]">
                  Fakultas yang ditugaskan
                </p>
                {facultyUnits.map((u) => (
                  <Checkbox
                    key={u.id}
                    label={`${u.name} (${u.code})`}
                    checked={unitIds.includes(u.id)}
                    onCheckedChange={(c) => toggleUnit(u.id, c === true)}
                    disabled={pending}
                  />
                ))}
                {fieldErrors.unit_ids ? (
                  <p className="m-0 text-[13px] text-[var(--danger-fg)]">
                    {fieldErrors.unit_ids}
                  </p>
                ) : null}
              </div>

              {facultyBuildings.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="m-0 text-[13px] font-medium text-[var(--text-secondary)]">
                    Gedung fakultas terkait (opsional)
                  </p>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {facultyBuildings.map((b) => (
                      <Checkbox
                        key={b.id}
                        label={`${b.name} (${b.code})`}
                        checked={buildingIds.includes(b.id)}
                        onCheckedChange={(c) => toggleBuilding(b.id, c === true)}
                        disabled={pending}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {mode === 'edit' ? (
          <AlertBanner
            tone="warning"
            title="Pembaruan sesi otomatis"
            description="Jika peran, cakupan assignment, atau status aktif diubah, sesi login aktif akun ini akan segera diakhiri."
          />
        ) : null}

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Penyimpanan akun ditolak"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          type="submit"
          variant="primary"
          pending={pending}
          pendingLabel={
            mode === 'create' ? 'Membuat akun…' : 'Menyimpan perubahan…'
          }
          leadingIcon={
            mode === 'create' ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <ShieldAlert className="h-4 w-4" />
            )
          }
        >
          {mode === 'create' ? 'Buat Akun & Link Aktivasi' : 'Simpan Perubahan'}
        </Button>
      </OverlayFooter>
    </form>
  );
}
