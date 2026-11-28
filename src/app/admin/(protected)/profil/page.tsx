'use client';

// PRD Ref: A03; Design Ref: §12.2, §13
// Admin profile page inside protected role-aware shell: readonly email/role/scope/status,
// editable display name with M23 dirty guard & M20 stale handling, M27 password, M07 logout.

import * as React from 'react';
import { KeyRound, LogOut, Save } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { getDbSnapshot } from '@/lib/engine/db';
import { formatWibDateTime } from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  KeyValueList,
  RoleBadge,
  SectionCard,
  TextInput,
  ToneBadge,
  type KeyValueItem,
} from '@/components/ui';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import { useAdminSession } from '@/components/shell/AdminSessionContext';

export default function AdminProfilePage() {
  const {
    account,
    assignedBuildings,
    assignedFaculties,
    refreshSession,
    isDirty,
    setIsDirty,
  } = useAdminSession();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [fullName, setFullName] = React.useState(account?.full_name ?? '');
  const [loadedVersion, setLoadedVersion] = React.useState<number>(
    account?.version ?? 1,
  );
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const initializedAccountIdRef = React.useRef<string | null>(
    account?.id ?? null,
  );
  const pendingExplicitReloadRef = React.useRef(false);

  // Sync fullName & loadedVersion ONLY on initial mount / account switch or explicit reload,
  // never wiping unsaved edits when background DB updates emit a fresh account reference.
  React.useEffect(() => {
    if (!account) return;
    if (
      initializedAccountIdRef.current !== account.id ||
      pendingExplicitReloadRef.current
    ) {
      initializedAccountIdRef.current = account.id;
      pendingExplicitReloadRef.current = false;
      setFullName(account.full_name);
      setLoadedVersion(account.version);
      setIsDirty(false);
    }
  }, [account, setIsDirty]);

  React.useEffect(() => {
    if (!account) return;
    setIsDirty(fullName.trim() !== account.full_name);
  }, [fullName, account, setIsDirty]);

  if (!account) return null;

  const snap = getDbSnapshot();
  const unitNames = account.assignment.unit_ids
    .map((uid) => snap.units.find((u) => u.id === uid)?.name ?? uid)
    .filter(Boolean);

  const scopeSummary = (() => {
    if (account.role === 'SUPER_ADMIN') {
      return 'Tata kelola sistem global (non-operasional)';
    }
    if (account.role === 'DITMAWA') {
      return unitNames.length > 0
        ? unitNames.join(', ')
        : 'Pemeriksaan surat fasilitas umum';
    }
    if (account.role === 'LOGAS') {
      const buildingList =
        assignedBuildings.length > 0
          ? assignedBuildings.map((b) => `${b.name} (${b.code})`).join(', ')
          : 'Belum ada gedung ditugaskan';
      return account.assignment.can_create_public_buildings
        ? `${buildingList} · Izin tambah gedung umum aktif`
        : buildingList;
    }
    return assignedFaculties.length > 0
      ? assignedFaculties.map((f) => `${f.name} (${f.code})`).join(', ')
      : unitNames.join(', ') || 'Belum ada fakultas ditugaskan';
  })();

  const readonlyItems: KeyValueItem[] = [
    {
      label: 'Email terdaftar',
      value: account.email,
    },
    {
      label: 'Peran petugas',
      value: <RoleBadge role={account.role} />,
    },
    {
      label: 'Status akun',
      value: (
        <ToneBadge
          tone={account.is_active ? 'success' : 'danger'}
          icon={account.is_active ? 'Check' : 'Ban'}
          label={account.is_active ? 'Aktif' : 'Nonaktif'}
        />
      ),
    },
    {
      label: 'Login terakhir (WIB)',
      value: account.last_login_at
        ? formatWibDateTime(account.last_login_at)
        : 'Belum tercatat',
    },
    {
      label: 'Cakupan penugasan',
      value: scopeSummary,
      fullWidth: true,
    },
  ];

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = fullName.trim();
    if (cleaned.length < 2 || cleaned.length > 120) {
      setNameError('Nama tampilan harus antara 2 hingga 120 karakter.');
      return;
    }

    setNameError(null);
    setBannerError(null);
    setSaving(true);

    try {
      const updated = await api.auth.updateProfile({
        full_name: cleaned,
        expected_version: loadedVersion,
      });
      setFullName(updated.data.full_name);
      setLoadedVersion(updated.version);
      setIsDirty(false);
      await refreshSession();
      toast({
        tone: 'success',
        title: 'Profil diperbarui',
        message: 'Nama tampilan petugas berhasil disimpan.',
      });
    } catch (err: unknown) {
      if (isApiError(err)) {
        if (err.status === 409) {
          openOverlay('stale-conflict', {
            title: 'Data profil telah berubah',
            message: err.message,
            onReload: async () => {
              pendingExplicitReloadRef.current = true;
              await refreshSession();
            },
          });
          return;
        }
        if (err.field_errors?.full_name) {
          setNameError(err.field_errors.full_name);
        }
        setBannerError(err.message);
      } else {
        setBannerError('Gagal menyimpan perubahan profil. Silakan coba lagi.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[880px] space-y-6">
      <header className="space-y-1">
        <h1 className="page-title text-[var(--text-primary)]">
          Profil Petugas
        </h1>
        <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
          Informasi akun, cakupan penugasan, dan pengaturan keamanan sesi Anda.
          Perubahan peran atau penugasan hanya dilakukan oleh Super Admin.
        </p>
      </header>

      <SectionCard
        title="Informasi akun & penugasan"
        description="Data berikut bersifat hanya baca dan mengikuti pengaturan kewenangan dari Super Admin."
      >
        <KeyValueList items={readonlyItems} columns={2} />
      </SectionCard>

      <SectionCard
        title="Nama tampilan"
        description="Nama ini ditampilkan pada riwayat keputusan dan log audit operasional."
      >
        <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
          {bannerError ? (
            <AlertBanner
              tone="danger"
              title="Penyimpanan gagal"
              description={bannerError}
            />
          ) : null}

          <TextInput
            label="Nama lengkap tampilan"
            required
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (nameError) setNameError(null);
            }}
            error={nameError ?? undefined}
            helperText="Minimal 2 karakter, maksimal 120 karakter."
            disabled={saving}
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] pt-4">
            <Button
              variant="secondary"
              disabled={!isDirty || saving}
              onClick={() => {
                setFullName(account.full_name);
                setNameError(null);
                setBannerError(null);
                setIsDirty(false);
              }}
            >
              Batalkan Perubahan
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!isDirty}
              pending={saving}
              pendingLabel="Menyimpan…"
              leadingIcon={<Save className="h-4 w-4" />}
            >
              Simpan Profil
            </Button>
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title="Keamanan akun & sesi"
        description="Kelola kata sandi dan akhiri sesi aktif pada perangkat ini."
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              Kata sandi petugas
            </p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Disarankan mengganti kata sandi secara berkala menggunakan
              kombinasi unik.
            </p>
          </div>
          <Button
            variant="secondary"
            leadingIcon={<KeyRound className="h-4 w-4" />}
            onClick={() => openOverlay('change-password', {})}
          >
            Ubah Kata Sandi
          </Button>
        </div>

        <div className="mt-5 flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              Akhiri sesi petugas
            </p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Keluar dari sesi aktif di peramban ini dan kembali ke halaman
              login petugas.
            </p>
          </div>
          <Button
            variant="danger"
            leadingIcon={<LogOut className="h-4 w-4" />}
            onClick={() => openOverlay('logout', { isDirty })}
          >
            Keluar
          </Button>
        </div>
      </SectionCard>
    </div>
  );
}
