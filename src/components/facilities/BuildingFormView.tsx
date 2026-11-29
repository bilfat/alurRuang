'use client';

// PRD Ref: L06, F06, M17, M20, M23, M25, M31; Design Ref: §8.1, §12.4, §12.5, §13
// Shared dual-mode Building create/detail/edit workspace rendered both inside MasterFormDrawer
// (inDrawer=true) and on dedicated full routes (L06/F06). Critical edits confirm via M31 diff modal,
// deactivation checks active dependencies via M17, and dirty state integrates with M23.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CalendarDays,
  DoorOpen,
  ExternalLink,
  Plus,
  Power,
  Save,
  UploadCloud,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { getDbSnapshot, subscribeDb } from '@/lib/engine/db';
import {
  formatCapacity,
  formatWibInterval,
  isPastEndTime,
} from '@/lib/ui/date-time';
import { GeometricFacilityPlaceholder } from '@/components/facilities/GeometricFacilityPlaceholder';
import { PanelPresence } from '@/components/motion/content-transition';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import type { PolicyDiffRow } from '@/components/overlays/registry';
import {
  useOptionalAdminSession,
  type ScopedFacultyOption,
} from '@/components/shell/AdminSessionContext';
import {
  AlertBanner,
  Button,
  EmptyState,
  ErrorState,
  FileUpload,
  SectionCard,
  Select,
  Skeleton,
  StatusBadge,
  Switch,
  Tabs,
  Textarea,
  TextInput,
  ToneBadge,
  type UploadedFileItem,
} from '@/components/ui';
import type {
  AdminAccount,
  Application,
  Building,
  CalendarEntry,
  Room,
} from '@/types/domain';

export interface BuildingFormViewProps {
  roleMode: 'logas' | 'faculty';
  buildingId?: string;
  basePath?: string;
  activeBuildingId?: string;
  activeFacultyId?: string;
  inDrawer?: boolean;
  onSuccess?: (building: Building) => void;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

interface BuildingDraftState {
  name: string;
  code: string;
  location: string;
  description: string;
  unitId: string;
  photoUrl: string | null;
  photoAlt: string;
  isActive: boolean;
}

type DetailTabKey = 'info' | 'rooms' | 'applications' | 'calendar';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

export function BuildingFormView({
  roleMode,
  buildingId,
  basePath: providedBasePath,
  activeBuildingId: _activeBuildingId,
  activeFacultyId: propActiveFacultyId,
  inDrawer = false,
  onSuccess,
  onCancel,
  onDirtyChange,
}: BuildingFormViewProps) {
  const router = useRouter();
  const session = useOptionalAdminSession();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  void _activeBuildingId;

  const isEdit = Boolean(buildingId);
  const basePath =
    providedBasePath ?? (roleMode === 'logas' ? '/admin/logas' : '/admin/fakultas');

  const [fallbackAccount, setFallbackAccount] =
    React.useState<AdminAccount | null>(null);
  const [fallbackLoaded, setFallbackLoaded] = React.useState(Boolean(session));

  React.useEffect(() => {
    if (session) {
      setFallbackLoaded(true);
      return;
    }
    let cancelled = false;
    api.auth
      .getMe()
      .then((res) => {
        if (!cancelled) setFallbackAccount(res.data);
      })
      .catch(() => {
        if (!cancelled) setFallbackAccount(null);
      })
      .finally(() => {
        if (!cancelled) setFallbackLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const account = session?.account ?? fallbackAccount;
  const assignedFaculties = React.useMemo<ScopedFacultyOption[]>(() => {
    if (session?.assignedFaculties) return session.assignedFaculties;
    if (!account || account.role !== 'FACULTY') return [];
    return getDbSnapshot()
      .units.filter(
        (u) =>
          u.type === 'FACULTY' && account.assignment.unit_ids.includes(u.id),
      )
      .map((u) => ({ id: u.id, code: u.code, name: u.name }));
  }, [session?.assignedFaculties, account]);

  const resolvedActiveFacultyId =
    propActiveFacultyId ?? session?.activeFacultyId ?? null;

  const [building, setBuilding] = React.useState<Building | null>(null);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [applications, setApplications] = React.useState<Application[]>([]);
  const [calendarEntries, setCalendarEntries] = React.useState<CalendarEntry[]>(
    [],
  );
  const [loading, setLoading] = React.useState(isEdit);
  const [error, setError] = React.useState<string | null>(null);
  const [activeTab, setActiveTab] = React.useState<DetailTabKey>('info');

  const defaultFacultyUnitId =
    resolvedActiveFacultyId ?? assignedFaculties[0]?.id ?? '';

  const [form, setForm] = React.useState<BuildingDraftState>({
    name: '',
    code: '',
    location: '',
    description: '',
    unitId: roleMode === 'faculty' ? defaultFacultyUnitId : 'unit-logas',
    photoUrl: null,
    photoAlt: '',
    isActive: false, // Draft/inactive initial default per spec
  });
  const [baseline, setBaseline] = React.useState<BuildingDraftState>({
    name: '',
    code: '',
    location: '',
    description: '',
    unitId: roleMode === 'faculty' ? defaultFacultyUnitId : 'unit-logas',
    photoUrl: null,
    photoAlt: '',
    isActive: false,
  });

  React.useEffect(() => {
    if (isEdit || roleMode !== 'faculty' || !defaultFacultyUnitId) return;
    setForm((prev) =>
      prev.unitId ? prev : { ...prev, unitId: defaultFacultyUnitId },
    );
    setBaseline((prev) =>
      prev.unitId ? prev : { ...prev, unitId: defaultFacultyUnitId },
    );
  }, [isEdit, roleMode, defaultFacultyUnitId]);

  const [photoFiles, setPhotoFiles] = React.useState<UploadedFileItem[]>([]);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [staleVersionError, setStaleVersionError] = React.useState<
    string | null
  >(null);
  const [saving, setSaving] = React.useState(false);
  const [inlineDiffConfirm, setInlineDiffConfirm] = React.useState<{
    diffs: PolicyDiffRow[];
    deps: string[];
  } | null>(null);
  const [inlineDeactivateConfirm, setInlineDeactivateConfirm] = React.useState<{
    nextActive: boolean;
    blocking: boolean;
    reason: string;
    reasonError: string | null;
  } | null>(null);

  const canCreate = React.useMemo(() => {
    if (!account || !account.is_active) return false;
    if (roleMode === 'logas') {
      return (
        account.role === 'LOGAS' &&
        account.assignment.can_create_public_buildings === true
      );
    }
    return account.role === 'FACULTY' && account.assignment.unit_ids.length > 0;
  }, [account, roleMode]);

  const loadBuildingDetail = React.useCallback(async () => {
    if (!buildingId) return;
    setError(null);
    setStaleVersionError(null);
    setSubmitError(null);
    try {
      const now = new Date();
      const fromIso = now.toISOString();
      const toIso = new Date(
        now.getTime() + 30 * 24 * 60 * 60 * 1000,
      ).toISOString();

      const [bldRes, roomRes, appRes, calRes] = await Promise.all([
        api.admin.getBuilding(buildingId),
        api.admin.listRooms({ building_id: buildingId, status: 'all' }),
        api.admin.listApplications({
          building_id: buildingId,
          page: 1,
          page_size: 20,
        }),
        api.admin.getCalendar({
          building_id: buildingId,
          date_from: fromIso,
          date_to: toIso,
          include_pending: false,
        }),
      ]);

      const b = bldRes.data;
      setBuilding(b);
      setRooms(roomRes.items);
      setApplications(appRes.items);
      setCalendarEntries(calRes.entries);

      const loaded: BuildingDraftState = {
        name: b.name,
        code: b.code,
        location: b.location,
        description: b.description,
        unitId: b.owner_unit_id,
        photoUrl: b.photo_url ?? null,
        photoAlt: b.photo_alt ?? '',
        isActive: b.is_active,
      };
      setForm(loaded);
      setBaseline(loaded);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Detail gedung tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, [buildingId]);

  React.useEffect(() => {
    if (isEdit) {
      void loadBuildingDetail();
    }
  }, [isEdit, loadBuildingDetail]);

  // Keep secondary tabs (rooms/apps/calendar) fresh on DB mutations when not dirty
  const isDirty = React.useMemo(() => {
    return (
      form.name !== baseline.name ||
      form.code !== baseline.code ||
      form.location !== baseline.location ||
      form.description !== baseline.description ||
      form.photoUrl !== baseline.photoUrl ||
      form.photoAlt !== baseline.photoAlt ||
      form.isActive !== baseline.isActive
    );
  }, [form, baseline]);

  React.useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  React.useEffect(() => {
    if (!isEdit || isDirty) return;
    return subscribeDb(() => {
      void loadBuildingDetail();
    });
  }, [isEdit, isDirty, loadBuildingDetail]);

  const activeDependencyCount = React.useMemo(() => {
    const now = new Date().toISOString();
    return applications.filter(
      (a) => a.request_lifecycle === 'ACTIVE' && !isPastEndTime(a.end_iso, now),
    ).length;
  }, [applications]);

  const handlePhotoUpload = async (file: File) => {
    const tempId = `photo_${Date.now()}`;
    setPhotoFiles([
      {
        id: tempId,
        filename: file.name,
        sizeBytes: file.size,
        mimeType: file.type,
        status: 'uploading',
        progress: 45,
      },
    ]);

    try {
      const [uploaded, dataUrl] = await Promise.all([
        api.public.uploadTemporaryFile(file, {
          kind: 'foto_gedung',
          label: 'Foto Gedung',
          filename: file.name,
          mime_type: file.type || 'image/jpeg',
        }),
        readFileAsDataUrl(file),
      ]);
      setForm((prev) => ({
        ...prev,
        photoUrl: dataUrl,
        photoAlt: prev.photoAlt || `Foto ${prev.name || 'gedung'}`,
      }));
      setPhotoFiles([
        {
          id: uploaded.upload_id,
          filename: uploaded.filename,
          sizeBytes: uploaded.size_bytes,
          mimeType: uploaded.mime_type,
          status: 'success',
          progress: 100,
        },
      ]);
    } catch (err: unknown) {
      const msg = isApiError(err)
        ? err.message
        : 'Gagal mengunggah foto gedung.';
      setPhotoFiles([
        {
          id: tempId,
          filename: file.name,
          sizeBytes: file.size,
          mimeType: file.type,
          status: 'error',
          errorMessage: msg,
        },
      ]);
    }
  };

  const openPhotoReplaceModal = () => {
    openOverlay('file-replace', {
      fileLabel: 'Foto Gedung',
      currentFilename: form.photoAlt || 'Foto gedung saat ini',
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      maxSizeMb: 5,
      allowRemove: true,
      onReplace: async (file) => {
        await handlePhotoUpload(file);
      },
      onRemove: async () => {
        setForm((prev) => ({ ...prev, photoUrl: null }));
        setPhotoFiles([]);
      },
    });
  };

  const validateForm = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 3) {
      errs.name = 'Nama gedung minimal 3 karakter.';
    }
    if (form.code.trim().length < 2) {
      errs.code = 'Kode gedung minimal 2 karakter.';
    } else if (!/^[A-Za-z0-9_-]+$/.test(form.code.trim())) {
      errs.code =
        'Kode gedung hanya boleh memuat huruf, angka, tanda hubung, atau garis bawah.';
    }
    if (form.location.trim().length < 3) {
      errs.location = 'Lokasi gedung minimal 3 karakter.';
    }
    if (form.description.trim().length < 10) {
      errs.description = 'Deskripsi gedung minimal 10 karakter.';
    }
    return errs;
  };

  const executeUpdate = async (): Promise<boolean> => {
    if (!building) return true;
    setSaving(true);
    setSubmitError(null);
    setStaleVersionError(null);
    try {
      const res = await api.admin.updateBuilding(building.id, {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        location: form.location.trim(),
        description: form.description.trim(),
        photo_url: form.photoUrl,
        photo_alt: form.photoAlt.trim() || null,
        is_active: form.isActive,
        expected_version: building.version,
      });

      const updated = res.data;
      setBuilding(updated);
      const nextBaseline: BuildingDraftState = {
        name: updated.name,
        code: updated.code,
        location: updated.location,
        description: updated.description,
        unitId: updated.owner_unit_id,
        photoUrl: updated.photo_url ?? null,
        photoAlt: updated.photo_alt ?? '',
        isActive: updated.is_active,
      };
      setForm(nextBaseline);
      setBaseline(nextBaseline);
      onDirtyChange?.(false);

      toast({
        tone: 'success',
        title: 'Perubahan gedung disimpan',
        message: `${updated.name} (${updated.code}) telah diperbarui.`,
      });
      await session?.refreshSession();
      onSuccess?.(updated);
      return true;
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        if (inDrawer) {
          setInlineDiffConfirm(null);
          setStaleVersionError(
            'Data berubah oleh sesi lain. Muat ulang data terbaru sebelum melanjutkan.',
          );
        } else {
          openOverlay('stale-conflict', {
            title: 'Data gedung telah diperbarui',
            message: err.message,
            onReload: loadBuildingDetail,
          });
        }
        return false;
      }
      if (isApiError(err) && err.field_errors) {
        setFieldErrors(err.field_errors);
      }
      const msg =
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal menyimpan perubahan gedung.';
      setSubmitError(msg);
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const errs = validateForm();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);

    if (!isEdit) {
      setSaving(true);
      try {
        const res = await api.admin.createBuilding({
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
          location: form.location.trim(),
          description: form.description.trim(),
          unit_id: roleMode === 'faculty' ? form.unitId || undefined : undefined,
          photo_url: form.photoUrl,
          photo_alt: form.photoAlt.trim() || null,
          is_active: form.isActive,
        });

        onDirtyChange?.(false);
        toast({
          tone: 'success',
          title: 'Gedung baru ditambahkan',
          message: `${res.data.name} (${res.data.code}) berhasil dibuat.`,
        });
        await session?.refreshSession();

        if (onSuccess) {
          onSuccess(res.data);
        } else if (!inDrawer) {
          router.push(`${basePath}/gedung/${res.data.id}`);
        }
      } catch (err: unknown) {
        if (isApiError(err) && err.field_errors) {
          setFieldErrors(err.field_errors);
        }
        setSubmitError(
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Gedung belum dapat disimpan. Silakan coba lagi.',
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    // Edit mode: route critical metadata/status changes through M31 diff confirmation
    const diffs: PolicyDiffRow[] = [];
    if (form.name.trim() !== baseline.name) {
      diffs.push({ field: 'Nama Gedung', before: baseline.name, after: form.name.trim() });
    }
    if (form.code.trim().toUpperCase() !== baseline.code) {
      diffs.push({
        field: 'Kode Gedung',
        before: baseline.code,
        after: form.code.trim().toUpperCase(),
      });
    }
    if (form.location.trim() !== baseline.location) {
      diffs.push({
        field: 'Lokasi',
        before: baseline.location,
        after: form.location.trim(),
      });
    }
    if (form.isActive !== baseline.isActive) {
      diffs.push({
        field: 'Status Gedung',
        before: baseline.isActive ? 'Aktif' : 'Nonaktif',
        after: form.isActive ? 'Aktif' : 'Nonaktif',
      });
    }
    if (form.description.trim() !== baseline.description) {
      diffs.push({
        field: 'Deskripsi',
        before: baseline.description.slice(0, 60) + (baseline.description.length > 60 ? '…' : ''),
        after: form.description.trim().slice(0, 60) + (form.description.trim().length > 60 ? '…' : ''),
      });
    }

    const hasCriticalChange =
      form.name.trim() !== baseline.name ||
      form.code.trim().toUpperCase() !== baseline.code ||
      form.location.trim() !== baseline.location ||
      form.isActive !== baseline.isActive;

    if (hasCriticalChange && diffs.length > 0) {
      const deps: string[] = [];
      if (baseline.isActive && !form.isActive && activeDependencyCount > 0) {
        deps.push(
          `Terdapat ${activeDependencyCount} pengajuan/booking aktif yang akan memblokir penonaktifan gedung.`,
        );
      }
      if (rooms.length > 0 && form.name.trim() !== baseline.name) {
        deps.push(
          `Nama gedung pada ${rooms.length} ruangan terkait akan ikut diperbarui secara otomatis.`,
        );
      }

      if (inDrawer) {
        setInlineDeactivateConfirm(null);
        setInlineDiffConfirm({ diffs, deps });
        return;
      }

      openOverlay('policy-diff', {
        title: 'Konfirmasi perubahan gedung',
        description: `Periksa ringkasan perubahan untuk ${baseline.name} sebelum disimpan.`,
        diffs,
        dependencies: deps,
        confirmLabel: 'Simpan Perubahan',
        onConfirm: () => executeUpdate(),
      });
      return;
    }

    await executeUpdate().catch(() => {});
  };

  const executeToggleActive = async (nextActive: boolean): Promise<boolean> => {
    if (!building) return true;
    setSaving(true);
    setSubmitError(null);
    setStaleVersionError(null);
    try {
      const res = await api.admin.updateBuilding(building.id, {
        is_active: nextActive,
        expected_version: building.version,
      });
      toast({
        tone: 'success',
        title: nextActive ? 'Gedung diaktifkan' : 'Gedung dinonaktifkan',
        message: `${res.data.name} kini berstatus ${nextActive ? 'Aktif' : 'Nonaktif'}.`,
      });
      setInlineDeactivateConfirm(null);
      await session?.refreshSession();
      await loadBuildingDetail();
      onSuccess?.(res.data);
      return true;
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        if (inDrawer) {
          setInlineDeactivateConfirm(null);
          setStaleVersionError(
            'Data berubah oleh sesi lain. Muat ulang data terbaru sebelum melanjutkan.',
          );
          return false;
        }
      }
      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Status gedung belum dapat diperbarui.',
      );
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const openDeactivateModal = () => {
    if (!building) return;
    const nextActive = !building.is_active;
    if (inDrawer) {
      setInlineDiffConfirm(null);
      setInlineDeactivateConfirm({
        nextActive,
        blocking: !nextActive && activeDependencyCount > 0,
        reason: '',
        reasonError: null,
      });
      return;
    }

    openOverlay('deactivate-confirm', {
      entityLabel: 'Gedung',
      entityName: `${building.name} (${building.code})`,
      actionLabel: nextActive ? 'Aktifkan' : 'Nonaktifkan',
      title: nextActive ? 'Aktifkan gedung' : 'Nonaktifkan gedung',
      description: nextActive
        ? 'Gedung akan aktif kembali untuk operasional dan katalog ruangan.'
        : 'Penonaktifan gedung diblokir apabila masih terdapat pengajuan atau booking aktif.',
      dependencies: nextActive
        ? []
        : activeDependencyCount > 0
          ? [
              {
                label: 'Pengajuan atau booking aktif yang belum berakhir',
                count: activeDependencyCount,
                blocking: true,
              },
            ]
          : [],
      requireReason: !nextActive,
      onConfirm: async () => {
        await executeToggleActive(nextActive);
      },
    });
  };

  if (!isEdit && !fallbackLoaded) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!isEdit && !canCreate) {
    return (
      <AlertBanner
        tone="danger"
        title="Akses tambah gedung tidak tersedia"
        description="Akun Anda tidak memiliki izin untuk menambahkan gedung baru. Hubungi Super Admin bila diperlukan penyesuaian penugasan."
      />
    );
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (isEdit && (error || !building)) {
    return (
      <ErrorState
        description={error ?? 'Gedung tidak ditemukan atau di luar cakupan Anda.'}
        onRetry={() => void loadBuildingDetail()}
      />
    );
  }

  const ownerUnitLabel =
    building?.owner_unit_name ||
    (roleMode === 'logas'
      ? 'Unit Logistik & Aset (LOGAS/ASUS)'
      : assignedFaculties.find((f) => f.id === form.unitId)?.name ||
        assignedFaculties[0]?.name ||
        'Unit Fakultas');

  const formElement = (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextInput
          label="Nama Gedung"
          required
          value={form.name}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, name: e.target.value }));
            if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' }));
          }}
          placeholder="Contoh: Gedung Serbaguna Selatan"
          maxLength={140}
          disabled={saving}
          error={fieldErrors.name || undefined}
        />

        <TextInput
          label="Kode Gedung"
          required
          value={form.code}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }));
            if (fieldErrors.code) setFieldErrors((prev) => ({ ...prev, code: '' }));
          }}
          placeholder="Contoh: GSS"
          helperText="Unik per unit, huruf kapital/angka/tanda hubung."
          maxLength={32}
          disabled={saving}
          error={fieldErrors.code || undefined}
        />
      </div>

      <TextInput
        label="Lokasi Gedung"
        required
        value={form.location}
        onChange={(e) => {
          setForm((prev) => ({ ...prev, location: e.target.value }));
          if (fieldErrors.location) {
            setFieldErrors((prev) => ({ ...prev, location: '' }));
          }
        }}
        placeholder="Contoh: Kawasan Pusat Kampus, Sektor Selatan"
        maxLength={200}
        disabled={saving}
        error={fieldErrors.location || undefined}
      />

      <Textarea
        label="Deskripsi Gedung"
        required
        value={form.description}
        onChange={(e) => {
          setForm((prev) => ({ ...prev, description: e.target.value }));
          if (fieldErrors.description) {
            setFieldErrors((prev) => ({ ...prev, description: '' }));
          }
        }}
        placeholder="Ringkasan fungsi gedung, aksesibilitas, dan kapasitas umum…"
        helperText="Minimal 10 karakter."
        maxLength={1500}
        showCount
        disabled={saving}
        error={fieldErrors.description || undefined}
      />

      {/* Owner unit (readonly for LOGAS or edit mode; selectable only when faculty has multiple units on create) */}
      {!isEdit && roleMode === 'faculty' && assignedFaculties.length > 1 ? (
        <Select
          label="Unit Pemilik (Fakultas)"
          required
          value={form.unitId}
          onChange={(e) => setForm((prev) => ({ ...prev, unitId: e.target.value }))}
          options={assignedFaculties.map((f) => ({ value: f.id, label: f.name }))}
          disabled={saving}
        />
      ) : (
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3.5 py-2.5 text-[13px]">
          <span className="block text-[12px] font-medium text-[var(--text-secondary)]">
            Unit Pemilik (Otomatis dari penugasan)
          </span>
          <span className="mt-0.5 block font-semibold text-[var(--text-primary)]">
            {ownerUnitLabel}
          </span>
        </div>
      )}

      {/* Photo preview + upload */}
      <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
              Foto Gedung (Opsional)
            </p>
            <p className="m-0 text-[12px] text-[var(--text-secondary)]">
              Bila belum diunggah, sistem menampilkan ilustrasi denah arsitektural.
            </p>
          </div>
          {!inDrawer && form.photoUrl ? (
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<UploadCloud className="h-4 w-4" />}
              onClick={openPhotoReplaceModal}
              disabled={saving}
            >
              Ganti / Hapus Foto
            </Button>
          ) : null}
        </div>

        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
          {form.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={form.photoUrl}
              alt={form.photoAlt || `Foto ${form.name || 'gedung'}`}
              className="aspect-[16/9] w-full object-cover"
            />
          ) : (
            <GeometricFacilityPlaceholder
              name={form.name || 'Gedung Baru'}
              facilityType={roleMode === 'logas' ? 'PUBLIC' : 'FACULTY'}
              buildingCode={form.code || undefined}
              className="aspect-[16/9] w-full"
            />
          )}
        </div>

        <FileUpload
          label="Unggah Foto Gedung"
          description="Format JPG, PNG, atau WebP maksimal 5 MB."
          accept="image/jpeg,image/png,image/webp"
          maxSizeLabel="Gambar maks. 5 MB"
          disabled={saving}
          files={photoFiles}
          onFilesSelected={(picked) => {
            if (picked[0]) void handlePhotoUpload(picked[0]);
          }}
          onRemoveFile={() => {
            setPhotoFiles([]);
            setForm((prev) => ({ ...prev, photoUrl: null }));
          }}
        />

        <TextInput
          label="Teks Alternatif Foto (Aksesibilitas)"
          value={form.photoAlt}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, photoAlt: e.target.value }))
          }
          placeholder="Contoh: Tampak depan Gedung Serbaguna dari plaza utara"
          maxLength={180}
          disabled={saving}
        />
      </div>

      {/* Status switch */}
      <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
        <Switch
          label={
            isEdit
              ? 'Status gedung aktif'
              : 'Aktifkan gedung segera setelah dibuat (default: Draf / Nonaktif)'
          }
          description={
            form.isActive
              ? 'Gedung berstatus Aktif dan dapat menampung ruangan yang dibuka di katalog.'
              : 'Gedung disimpan sebagai Draf / Nonaktif hingga siap dipublikasikan.'
          }
          checked={form.isActive}
          onCheckedChange={(checked) =>
            setForm((prev) => ({ ...prev, isActive: checked }))
          }
          disabled={saving}
        />
      </div>

      {inDrawer && staleVersionError ? (
        <AlertBanner
          tone="danger"
          title="Versi data telah berubah"
          description={staleVersionError}
          action={
            <Button
              variant="secondary"
              size="sm"
              className="min-h-[44px]"
              onClick={() => {
                setStaleVersionError(null);
                onDirtyChange?.(false);
                void loadBuildingDetail();
              }}
              disabled={saving}
            >
              Muat Ulang Data
            </Button>
          }
        />
      ) : null}

      {submitError ? (
        <AlertBanner
          tone="danger"
          title="Perubahan gedung belum berhasil disimpan"
          description={submitError}
        />
      ) : null}

      {inDrawer && inlineDiffConfirm ? (
        <div
          role="region"
          aria-label="Ringkasan perubahan gedung"
          className="space-y-3 rounded-[var(--radius-md)] border border-[var(--info-border)]/45 bg-[var(--info-bg)] p-4 text-[13px]"
        >
          <p className="m-0 font-semibold text-[var(--text-primary)]">
            Konfirmasi perubahan gedung
          </p>
          <ul className="m-0 list-disc space-y-1 pl-5 text-[var(--text-secondary)]">
            {inlineDiffConfirm.diffs.map((d) => (
              <li key={d.field}>
                <strong className="text-[var(--text-primary)]">{d.field}:</strong>{' '}
                {d.before} → {d.after}
              </li>
            ))}
          </ul>
          {inlineDiffConfirm.deps.length > 0 ? (
            <ul className="m-0 list-disc space-y-1 pl-5 text-[var(--warning-fg)]">
              {inlineDiffConfirm.deps.map((dep) => (
                <li key={dep}>{dep}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setInlineDiffConfirm(null)}
              disabled={saving}
            >
              Kembali Ubah
            </Button>
            <Button
              variant="primary"
              size="sm"
              pending={saving}
              onClick={() => {
                setInlineDiffConfirm(null);
                void executeUpdate().catch(() => {});
              }}
            >
              Konfirmasi & Simpan
            </Button>
          </div>
        </div>
      ) : null}

      {inDrawer && inlineDeactivateConfirm ? (
        <div
          role="region"
          aria-label="Konfirmasi status gedung"
          className="space-y-3 rounded-[var(--radius-md)] border border-[var(--danger-border)]/45 bg-[var(--danger-bg)] p-4 text-[13px]"
        >
          <p className="m-0 font-semibold text-[var(--text-primary)]">
            {inlineDeactivateConfirm.nextActive
              ? 'Aktifkan gedung ini?'
              : 'Nonaktifkan gedung ini?'}
          </p>
          {inlineDeactivateConfirm.blocking ? (
            <p className="m-0 font-medium text-[var(--danger-fg)]">
              Terdapat {activeDependencyCount} pengajuan atau booking aktif yang
              memblokir penonaktifan gedung.
            </p>
          ) : null}
          {!inlineDeactivateConfirm.nextActive &&
          !inlineDeactivateConfirm.blocking ? (
            <TextInput
              label="Alasan penonaktifan"
              required
              value={inlineDeactivateConfirm.reason}
              onChange={(e) =>
                setInlineDeactivateConfirm((prev) =>
                  prev
                    ? { ...prev, reason: e.target.value, reasonError: null }
                    : prev,
                )
              }
              error={inlineDeactivateConfirm.reasonError ?? undefined}
              disabled={saving}
            />
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setInlineDeactivateConfirm(null)}
              disabled={saving}
            >
              Batal
            </Button>
            <Button
              variant="danger"
              size="sm"
              pending={saving}
              disabled={inlineDeactivateConfirm.blocking}
              onClick={() => {
                if (
                  !inlineDeactivateConfirm.nextActive &&
                  inlineDeactivateConfirm.reason.trim().length < 5
                ) {
                  setInlineDeactivateConfirm((prev) =>
                    prev
                      ? {
                          ...prev,
                          reasonError: 'Alasan penonaktifan minimal 5 karakter.',
                        }
                      : prev,
                  );
                  return;
                }
                void executeToggleActive(inlineDeactivateConfirm.nextActive).catch(
                  () => {},
                );
              }}
            >
              {inlineDeactivateConfirm.nextActive
                ? 'Aktifkan Gedung'
                : 'Nonaktifkan Gedung'}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          {isEdit && building ? (
            <Button
              variant="danger"
              leadingIcon={<Power className="h-4 w-4" />}
              onClick={openDeactivateModal}
              disabled={saving}
            >
              {building.is_active ? 'Nonaktifkan Gedung' : 'Aktifkan Gedung'}
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCancel ? (
            <Button variant="secondary" onClick={onCancel} disabled={saving}>
              Batal
            </Button>
          ) : !inDrawer ? (
            <Link
              href={`${basePath}/gedung`}
              className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px] no-underline"
            >
              Kembali
            </Link>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            leadingIcon={<Save className="h-4 w-4" />}
            pending={saving}
            disabled={isEdit && !isDirty}
            pendingLabel="Menyimpan…"
          >
            {isEdit ? 'Simpan Perubahan' : 'Simpan Gedung'}
          </Button>
        </div>
      </div>
    </form>
  );

  if (inDrawer || !isEdit) {
    return (
      <div className="min-w-0 space-y-5">
        {!inDrawer ? (
          <div className="space-y-1">
            <h1 className="heading-2 text-[var(--text-primary)]">
              Tambah Gedung Baru
            </h1>
            <p className="max-w-[70ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
              Tambahkan gedung baru dalam cakupan unit Anda. Secara bawaan
              gedung baru disimpan sebagai draf agar ruangan dapat dilengkapi
              sebelum dibuka ke publik.
            </p>
          </div>
        ) : null}

        {inDrawer ? (
          formElement
        ) : (
          <SectionCard
            title="Informasi Gedung"
            description="Lengkapi identitas, lokasi, deskripsi, dan status publikasi gedung."
          >
            {formElement}
          </SectionCard>
        )}
      </div>
    );
  }

  // Full-page Detail/Edit view with 4 tabs (Informasi, Ruangan, Pengajuan, Kalender)
  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono-ref text-[13px] font-semibold text-[var(--primary)]">
              {building?.code}
            </span>
            <ToneBadge
              tone={building?.is_active ? 'success' : 'neutral'}
              label={building?.is_active ? 'Aktif' : 'Nonaktif'}
            />
            <span className="tabular text-[12px] text-[var(--text-secondary)]">
              Versi v{building?.version}
            </span>
          </div>
          <h1 className="heading-2 text-[var(--text-primary)]">
            {building?.name}
          </h1>
          <p className="text-[14px] text-[var(--text-secondary)]">
            {building?.location} · {ownerUnitLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`${basePath}/ruangan/baru?building=${encodeURIComponent(building?.id ?? '')}`}
            className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px] no-underline"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Ruangan</span>
          </Link>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as DetailTabKey)}
        ariaLabel="Bagian detail gedung"
        items={[
          { value: 'info', label: 'Informasi Gedung' },
          { value: 'rooms', label: 'Ruangan', count: rooms.length },
          {
            value: 'applications',
            label: 'Pengajuan',
            count: applications.length,
          },
          {
            value: 'calendar',
            label: 'Kalender',
            count: calendarEntries.length,
          },
        ]}
      />

      <PanelPresence panelKey={activeTab}>
        {activeTab === 'info' ? (
          <SectionCard
            title="Edit Data Gedung"
            description="Perubahan nama, kode, lokasi, atau status akan menampilkan ringkasan perbedaan sebelum disimpan."
          >
            {formElement}
          </SectionCard>
        ) : activeTab === 'rooms' ? (
          <SectionCard
            title="Daftar Ruangan di Gedung Ini"
            description="Kelola ruangan atau tambahkan ruangan baru dengan gedung terisi otomatis."
            action={
              <Link
                href={`${basePath}/ruangan/baru?building=${encodeURIComponent(building?.id ?? '')}`}
                className="btn btn-primary min-h-[44px] px-3.5 py-2 text-[13px] no-underline md:min-h-[36px]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Ruangan</span>
              </Link>
            }
          >
            {rooms.length === 0 ? (
              <EmptyState
                title="Belum ada ruangan di gedung ini"
                description="Tambahkan ruangan pertama agar gedung dapat digunakan dalam penjadwalan."
                className="border-0"
              />
            ) : (
              <ul className="m-0 list-none divide-y divide-[var(--border-subtle)] p-0">
                {rooms.map((room) => (
                  <li
                    key={room.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <DoorOpen
                          className="h-4 w-4 text-[var(--primary)]"
                          aria-hidden="true"
                        />
                        <Link
                          href={`${basePath}/ruangan/${room.id}`}
                          className="font-semibold text-[var(--text-primary)] no-underline hover:text-[var(--primary)] hover:underline"
                        >
                          {room.name}
                        </Link>
                        <span className="mono-ref text-[12px] text-[var(--text-secondary)]">
                          {room.code}
                        </span>
                        <ToneBadge
                          tone={room.is_active ? 'success' : 'neutral'}
                          label={room.is_active ? 'Aktif' : 'Nonaktif'}
                        />
                      </div>
                      <p className="tabular mt-1 mb-0 text-[13px] text-[var(--text-secondary)]">
                        Kapasitas {formatCapacity(room.capacity)}
                        {room.floor ? ` · ${room.floor}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`${basePath}/ruangan/${room.id}/aturan`}
                        className="btn btn-secondary min-h-[44px] px-3 py-1.5 text-[13px] no-underline md:min-h-[36px]"
                      >
                        Atur Aturan
                      </Link>
                      <Link
                        href={`${basePath}/ruangan/${room.id}`}
                        className="btn btn-ghost min-h-[44px] px-3 py-1.5 text-[13px] no-underline md:min-h-[36px]"
                      >
                        <span>Detail</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        ) : activeTab === 'applications' ? (
          <SectionCard
            title="Pengajuan pada Gedung Ini"
            description="Ringkasan pengajuan yang sudah masuk kewenangan gedung ini."
            action={
              <Link
                href={`${basePath}/pengajuan?building=${encodeURIComponent(building?.id ?? '')}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[36px]"
              >
                <span>Buka Daftar Lengkap</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
          >
            {applications.length === 0 ? (
              <EmptyState
                title="Belum ada pengajuan masuk"
                description="Pengajuan yang masuk untuk ruangan di gedung ini akan tampil di sini."
                className="border-0"
              />
            ) : (
              <ul className="m-0 list-none divide-y divide-[var(--border-subtle)] p-0">
                {applications.slice(0, 8).map((app) => (
                  <li
                    key={app.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mono-ref text-[13px] font-semibold text-[var(--primary)]">
                          {app.reference}
                        </span>
                        <StatusBadge kind="booking" value={app.booking_status} />
                      </div>
                      <p className="m-0 truncate text-[14px] font-medium text-[var(--text-primary)]">
                        {app.event_name}
                      </p>
                      <p className="tabular m-0 text-[12px] text-[var(--text-secondary)]">
                        {app.room_name} ·{' '}
                        {formatWibInterval(app.start_iso, app.end_iso)}
                      </p>
                    </div>
                    <Link
                      href={`${basePath}/pengajuan/${app.id}`}
                      className="btn btn-secondary min-h-[44px] px-3 py-1.5 text-[13px] no-underline md:min-h-[36px]"
                    >
                      Buka Detail
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        ) : (
          <SectionCard
            title="Jadwal Tetap 30 Hari Mendatang"
            description="Booking terkonfirmasi, jadwal eksternal, dan blokir ruangan pada gedung ini."
            action={
              <Link
                href={`${basePath}/kalender?building=${encodeURIComponent(building?.id ?? '')}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[36px]"
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>Buka Kalender Gedung</span>
              </Link>
            }
          >
            {calendarEntries.length === 0 ? (
              <EmptyState
                title="Belum ada jadwal tetap dalam 30 hari ke depan"
                description="Gunakan halaman kalender untuk menambah blokir jadwal atau jadwal eksternal."
                className="border-0"
              />
            ) : (
              <ul className="m-0 list-none divide-y divide-[var(--border-subtle)] p-0">
                {calendarEntries.slice(0, 8).map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="m-0 font-semibold text-[var(--text-primary)]">
                        {entry.title_internal || entry.title_public || 'Agenda'}
                      </p>
                      <p className="tabular mt-0.5 mb-0 text-[12px] text-[var(--text-secondary)]">
                        {entry.room_name} ·{' '}
                        {formatWibInterval(entry.start_iso, entry.end_iso)}
                      </p>
                    </div>
                    <ToneBadge
                      tone={
                        entry.source_type === 'BLOCK'
                          ? 'unavailable'
                          : entry.source_type === 'EXTERNAL'
                            ? 'info'
                            : 'success'
                      }
                      label={
                        entry.source_type === 'BLOCK'
                          ? 'Blokir'
                          : entry.source_type === 'EXTERNAL'
                            ? 'Eksternal'
                            : 'Terkonfirmasi'
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        )}
      </PanelPresence>
    </div>
  );
}
