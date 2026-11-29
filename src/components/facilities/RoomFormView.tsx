'use client';

// PRD Ref: L08, F08, M17, M20, M23, M25, M28, M31; Design Ref: §8.1, §12.4, §12.5, §13
// Shared dual-mode Room create/edit workspace rendered both inside MasterFormDrawer
// (inDrawer=true) and on dedicated routes (L08/F08). Enforces readonly building on edit,
// checks confirmed-booking capacity impact via M31, supports M28 catalog preview and M17 deactivation.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarDays,
  Eye,
  Inbox,
  Power,
  Save,
  SlidersVertical,
  UploadCloud,
} from 'lucide-react';
import { api, fetchAllPages, isApiError } from '@/lib/api';
import { getDbSnapshot } from '@/lib/engine/db';
import { formatCapacity, isPastEndTime } from '@/lib/ui/date-time';
import { GeometricFacilityPlaceholder } from '@/components/facilities/GeometricFacilityPlaceholder';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import type { PolicyDiffRow } from '@/components/overlays/registry';
import {
  AlertBanner,
  Button,
  Checkbox,
  ErrorState,
  FileUpload,
  NumberInput,
  SectionCard,
  Select,
  Skeleton,
  Switch,
  Textarea,
  TextInput,
  ToneBadge,
  type UploadedFileItem,
} from '@/components/ui';
import type { Building, Room } from '@/types/domain';

export interface RoomFormViewProps {
  roleMode: 'logas' | 'faculty';
  roomId?: string;
  initialBuildingId?: string;
  activeBuildingId?: string;
  activeFacultyId?: string;
  basePath?: string;
  inDrawer?: boolean;
  onSuccess?: (room: Room) => void;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

interface RoomDraftState {
  buildingId: string;
  name: string;
  code: string;
  capacity: number;
  amenities: string[];
  floor: string;
  locationDetail: string;
  description: string;
  photoUrl: string | null;
  photoAlt: string;
  isActive: boolean;
  isBookable: boolean;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, idx) => v === sb[idx]);
}

export function RoomFormView({
  roleMode,
  roomId,
  initialBuildingId,
  activeBuildingId,
  activeFacultyId,
  basePath: providedBasePath,
  inDrawer = false,
  onSuccess,
  onCancel,
  onDirtyChange,
}: RoomFormViewProps) {
  const router = useRouter();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const isEdit = Boolean(roomId);
  const basePath =
    providedBasePath ?? (roleMode === 'logas' ? '/admin/logas' : '/admin/fakultas');

  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [room, setRoom] = React.useState<Room | null>(null);
  const [activeAppCount, setActiveAppCount] = React.useState(0);
  const [futureConfirmedMaxCap, setFutureConfirmedMaxCap] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const effectiveInitialBuildingId = initialBuildingId ?? activeBuildingId;

  const [form, setForm] = React.useState<RoomDraftState>({
    buildingId: effectiveInitialBuildingId ?? '',
    name: '',
    code: '',
    capacity: 30,
    amenities: [],
    floor: '',
    locationDetail: '',
    description: '',
    photoUrl: null,
    photoAlt: '',
    isActive: true,
    isBookable: true,
  });
  const [baseline, setBaseline] = React.useState<RoomDraftState>(form);

  const [photoFiles, setPhotoFiles] = React.useState<UploadedFileItem[]>([]);
  const [showInlinePreview, setShowInlinePreview] = React.useState(false);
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
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [staleVersionError, setStaleVersionError] = React.useState<
    string | null
  >(null);
  const [saving, setSaving] = React.useState(false);

  const amenitiesCatalog = React.useMemo(
    () => getDbSnapshot().globalConfig.amenities_catalog,
    [],
  );

  const loadData = React.useCallback(async () => {
    setError(null);
    setStaleVersionError(null);
    setSubmitError(null);
    setLoading(true);
    try {
      const bldRes = await api.admin.listBuildings({
        unit_id: activeFacultyId || undefined,
        status: 'all',
      });
      setBuildings(bldRes.items);

      if (roomId) {
        const [roomRes, activeApps] = await Promise.all([
          api.admin.getRoom(roomId),
          fetchAllPages((page, page_size) =>
            api.admin.listApplications({
              room_id: roomId,
              request_lifecycle: 'ACTIVE',
              page,
              page_size,
            }),
          ),
        ]);
        const r = roomRes.data;
        setRoom(r);

        const now = new Date().toISOString();
        const activeFuture = activeApps.filter(
          (a) => a.request_lifecycle === 'ACTIVE' && !isPastEndTime(a.end_iso, now),
        );
        setActiveAppCount(activeFuture.length);
        const maxConfirmed = activeFuture
          .filter((a) => a.booking_status === 'CONFIRMED')
          .reduce((m, a) => Math.max(m, a.participant_count), 0);
        setFutureConfirmedMaxCap(maxConfirmed);

        const loaded: RoomDraftState = {
          buildingId: r.building_id,
          name: r.name,
          code: r.code,
          capacity: r.capacity,
          amenities: [...r.amenities],
          floor: r.floor ?? '',
          locationDetail: r.location_detail ?? '',
          description: r.description,
          photoUrl: r.photo_url ?? null,
          photoAlt: r.photo_alt ?? '',
          isActive: r.is_active,
          isBookable: r.is_bookable,
        };
        setForm(loaded);
        setBaseline(loaded);
      } else {
        const chosenBuildingId =
          (effectiveInitialBuildingId &&
          bldRes.items.some((b) => b.id === effectiveInitialBuildingId)
            ? effectiveInitialBuildingId
            : bldRes.items[0]?.id) ?? '';
        const fresh: RoomDraftState = {
          buildingId: chosenBuildingId,
          name: '',
          code: '',
          capacity: 30,
          amenities: ['Proyektor', 'AC', 'Wi-Fi'],
          floor: '',
          locationDetail: '',
          description: '',
          photoUrl: null,
          photoAlt: '',
          isActive: true,
          isBookable: true,
        };
        setForm(fresh);
        setBaseline(fresh);
      }
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Data ruangan belum dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, [roomId, effectiveInitialBuildingId, activeFacultyId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const isDirty = React.useMemo(() => {
    return (
      form.buildingId !== baseline.buildingId ||
      form.name !== baseline.name ||
      form.code !== baseline.code ||
      form.capacity !== baseline.capacity ||
      !sameStringArray(form.amenities, baseline.amenities) ||
      form.floor !== baseline.floor ||
      form.locationDetail !== baseline.locationDetail ||
      form.description !== baseline.description ||
      form.photoUrl !== baseline.photoUrl ||
      form.photoAlt !== baseline.photoAlt ||
      form.isActive !== baseline.isActive ||
      form.isBookable !== baseline.isBookable
    );
  }, [form, baseline]);

  React.useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const selectedBuilding = React.useMemo(
    () => buildings.find((b) => b.id === form.buildingId) ?? null,
    [buildings, form.buildingId],
  );

  const toggleAmenity = (amenity: string, checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      amenities: checked
        ? Array.from(new Set([...prev.amenities, amenity]))
        : prev.amenities.filter((a) => a !== amenity),
    }));
  };

  const handlePhotoUpload = async (file: File) => {
    const tempId = `room_photo_${Date.now()}`;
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
          kind: 'foto_ruangan',
          label: 'Foto Ruangan',
          filename: file.name,
          mime_type: file.type || 'image/jpeg',
        }),
        readFileAsDataUrl(file),
      ]);
      setForm((prev) => ({
        ...prev,
        photoUrl: dataUrl,
        photoAlt: prev.photoAlt || `Foto ${prev.name || 'ruangan'}`,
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
        : 'Gagal mengunggah foto ruangan.';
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
      fileLabel: 'Foto Ruangan',
      currentFilename: form.photoAlt || 'Foto ruangan saat ini',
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

  const openCatalogPreview = () => {
    if (inDrawer) {
      setShowInlinePreview((prev) => !prev);
      return;
    }
    openOverlay('readonly-reference', {
      mode: 'facility',
      title: form.name.trim() || 'Pratinjau Ruangan',
      subtitle: selectedBuilding?.name ?? room?.building_name ?? '',
      badges: [
        {
          label: roleMode === 'logas' ? 'Fasilitas Umum' : 'Fasilitas Fakultas',
          tone: 'info',
        },
        {
          label:
            form.isActive && form.isBookable
              ? 'Tersedia di Katalog'
              : 'Draf / Tidak Dibuka',
          tone: form.isActive && form.isBookable ? 'success' : 'neutral',
        },
      ],
      photoUrl: form.photoUrl,
      photoAlt: form.photoAlt || form.name,
      items: [
        { label: 'Kode Ruangan', value: form.code || '—', monospace: true },
        { label: 'Kapasitas', value: formatCapacity(form.capacity) },
        { label: 'Lantai', value: form.floor || '—' },
        {
          label: 'Detail Lokasi / Aksesibilitas',
          value: form.locationDetail || '—',
        },
        {
          label: 'Jalur Persetujuan',
          value:
            roleMode === 'logas'
              ? 'Dua tahap (Ditmawa lalu Pengelola Gedung LOGAS/ASUS)'
              : 'Satu tahap (Kemahasiswaan Fakultas)',
          fullWidth: true,
        },
        {
          label: 'Fasilitas',
          value: form.amenities.length > 0 ? form.amenities.join(', ') : '—',
          fullWidth: true,
        },
        {
          label: 'Deskripsi',
          value: form.description || '—',
          fullWidth: true,
        },
      ],
    });
  };

  const validateForm = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (!form.buildingId) errs.building_id = 'Pilih gedung induk ruangan.';
    if (form.name.trim().length < 3) {
      errs.name = 'Nama ruangan minimal 3 karakter.';
    }
    if (form.code.trim().length < 2) {
      errs.code = 'Kode ruangan minimal 2 karakter.';
    } else if (!/^[A-Za-z0-9_-]+$/.test(form.code.trim())) {
      errs.code =
        'Kode ruangan hanya boleh memuat huruf, angka, tanda hubung, atau garis bawah.';
    }
    if (!Number.isFinite(form.capacity) || form.capacity < 1) {
      errs.capacity = 'Kapasitas ruangan minimal 1 orang.';
    }
    if (form.description.trim().length < 10) {
      errs.description = 'Deskripsi ruangan minimal 10 karakter.';
    }
    return errs;
  };

  const executeUpdate = async (): Promise<boolean> => {
    if (!room) return true;
    setSaving(true);
    setSubmitError(null);
    setStaleVersionError(null);
    try {
      const res = await api.admin.updateRoom(room.id, {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        capacity: Number(form.capacity),
        amenities: form.amenities,
        floor: form.floor.trim() || undefined,
        location_detail: form.locationDetail.trim() || undefined,
        description: form.description.trim(),
        photo_url: form.photoUrl,
        photo_alt: form.photoAlt.trim() || null,
        is_active: form.isActive,
        is_bookable: form.isBookable,
        expected_version: room.version,
      });

      const updated = res.data;
      setRoom(updated);
      const nextBaseline: RoomDraftState = {
        buildingId: updated.building_id,
        name: updated.name,
        code: updated.code,
        capacity: updated.capacity,
        amenities: [...updated.amenities],
        floor: updated.floor ?? '',
        locationDetail: updated.location_detail ?? '',
        description: updated.description,
        photoUrl: updated.photo_url ?? null,
        photoAlt: updated.photo_alt ?? '',
        isActive: updated.is_active,
        isBookable: updated.is_bookable,
      };
      setForm(nextBaseline);
      setBaseline(nextBaseline);
      onDirtyChange?.(false);

      toast({
        tone: 'success',
        title: 'Perubahan ruangan disimpan',
        message: `${updated.name} (${updated.code}) telah diperbarui.`,
      });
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
            title: 'Data ruangan telah diperbarui',
            message: err.message,
            onReload: loadData,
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
          : 'Gagal menyimpan perubahan ruangan.';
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
        const res = await api.admin.createRoom({
          building_id: form.buildingId,
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
          capacity: Number(form.capacity),
          amenities: form.amenities,
          floor: form.floor.trim() || undefined,
          location_detail: form.locationDetail.trim() || undefined,
          description: form.description.trim(),
          photo_url: form.photoUrl,
          photo_alt: form.photoAlt.trim() || null,
          is_active: form.isActive,
          is_bookable: form.isBookable,
        });

        onDirtyChange?.(false);
        toast({
          tone: 'success',
          title: 'Ruangan baru ditambahkan',
          message: `${res.data.name} (${res.data.code}) berhasil dibuat.`,
        });
        if (onSuccess) {
          onSuccess(res.data);
        } else if (!inDrawer) {
          router.push(`${basePath}/ruangan/${res.data.id}`);
        }
      } catch (err: unknown) {
        if (isApiError(err) && err.field_errors) {
          setFieldErrors(err.field_errors);
        }
        setSubmitError(
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Ruangan belum dapat disimpan. Silakan coba lagi.',
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    // Edit mode: show M31 diff modal checking confirmed-booking impact
    const diffs: PolicyDiffRow[] = [];
    if (form.name.trim() !== baseline.name) {
      diffs.push({ field: 'Nama Ruangan', before: baseline.name, after: form.name.trim() });
    }
    if (form.code.trim().toUpperCase() !== baseline.code) {
      diffs.push({
        field: 'Kode Ruangan',
        before: baseline.code,
        after: form.code.trim().toUpperCase(),
      });
    }
    if (form.capacity !== baseline.capacity) {
      diffs.push({
        field: 'Kapasitas',
        before: formatCapacity(baseline.capacity),
        after: formatCapacity(form.capacity),
      });
    }
    if (!sameStringArray(form.amenities, baseline.amenities)) {
      diffs.push({
        field: 'Fasilitas',
        before: baseline.amenities.join(', ') || '—',
        after: form.amenities.join(', ') || '—',
      });
    }
    if (form.isActive !== baseline.isActive) {
      diffs.push({
        field: 'Status Aktif',
        before: baseline.isActive ? 'Aktif' : 'Nonaktif',
        after: form.isActive ? 'Aktif' : 'Nonaktif',
      });
    }
    if (form.isBookable !== baseline.isBookable) {
      diffs.push({
        field: 'Dibuka untuk Peminjaman',
        before: baseline.isBookable ? 'Ya' : 'Tidak',
        after: form.isBookable ? 'Ya' : 'Tidak',
      });
    }
    if (
      form.floor !== baseline.floor ||
      form.locationDetail !== baseline.locationDetail ||
      form.description !== baseline.description
    ) {
      diffs.push({
        field: 'Lokasi & Deskripsi',
        before: 'Versi sebelumnya',
        after: 'Diperbarui',
      });
    }

    const deps: string[] = [];
    if (futureConfirmedMaxCap > 0 && form.capacity < futureConfirmedMaxCap) {
      deps.push(
        `Kapasitas baru (${form.capacity} orang) lebih kecil daripada booking terkonfirmasi mendatang (${futureConfirmedMaxCap} orang) sehingga sistem akan menolak penyimpanan.`,
      );
    }
    if (
      activeAppCount > 0 &&
      ((baseline.isActive && !form.isActive) ||
        (baseline.isBookable && !form.isBookable))
    ) {
      deps.push(
        `Masih ada ${activeAppCount} pengajuan/booking aktif pada ruangan ini yang akan memblokir penonaktifan.`,
      );
    }

    if (diffs.length > 0) {
      if (inDrawer) {
        setInlineDeactivateConfirm(null);
        setInlineDiffConfirm({ diffs, deps });
        return;
      }

      openOverlay('policy-diff', {
        title: 'Konfirmasi perubahan ruangan',
        description: `Periksa perubahan data ${baseline.name} dan dampaknya terhadap booking mendatang.`,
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
    if (!room) return true;
    setSaving(true);
    setSubmitError(null);
    setStaleVersionError(null);
    try {
      const res = await api.admin.updateRoom(room.id, {
        is_active: nextActive,
        is_bookable: nextActive,
        expected_version: room.version,
      });
      toast({
        tone: 'success',
        title: nextActive ? 'Ruangan diaktifkan' : 'Ruangan dinonaktifkan',
        message: `${res.data.name} kini berstatus ${nextActive ? 'Aktif' : 'Nonaktif'}.`,
      });
      setInlineDeactivateConfirm(null);
      await loadData();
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
          : 'Status ruangan belum dapat diperbarui.',
      );
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const openDeactivateModal = () => {
    if (!room) return;
    const nextActive = !room.is_active;
    if (inDrawer) {
      setInlineDiffConfirm(null);
      setInlineDeactivateConfirm({
        nextActive,
        blocking: !nextActive && activeAppCount > 0,
        reason: '',
        reasonError: null,
      });
      return;
    }

    openOverlay('deactivate-confirm', {
      entityLabel: 'Ruangan',
      entityName: `${room.name} (${room.code})`,
      actionLabel: nextActive ? 'Aktifkan' : 'Nonaktifkan',
      title: nextActive ? 'Aktifkan ruangan' : 'Nonaktifkan ruangan',
      description: nextActive
        ? 'Ruangan akan aktif kembali di katalog publik sesuai aturan operasionalnya.'
        : 'Penonaktifan ruangan diblokir bila masih ada pengajuan atau booking aktif.',
      dependencies: nextActive
        ? []
        : activeAppCount > 0
          ? [
              {
                label: 'Pengajuan atau booking aktif yang belum selesai',
                count: activeAppCount,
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

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (error || (isEdit && !room)) {
    return (
      <ErrorState
        description={error ?? 'Ruangan tidak ditemukan atau di luar cakupan Anda.'}
        onRetry={() => void loadData()}
      />
    );
  }

  const approvalRouteLabel =
    roleMode === 'logas'
      ? 'Fasilitas Umum · Jalur dua tahap (Ditmawa → Pengelola Gedung LOGAS/ASUS)'
      : 'Fasilitas Fakultas · Jalur satu tahap (Kemahasiswaan Fakultas)';

  const formContent = (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Gedung"
          required
          value={form.buildingId}
          disabled={saving || isEdit}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, buildingId: e.target.value }));
            if (fieldErrors.building_id) {
              setFieldErrors((prev) => ({ ...prev, building_id: '' }));
            }
          }}
          options={buildings.map((b) => ({
            value: b.id,
            label: `${b.name} (${b.code})`,
          }))}
          placeholder="Pilih gedung"
          helperText={
            isEdit
              ? 'Gedung induk bersifat tetap setelah ruangan dibuat.'
              : 'Pilih gedung tempat ruangan berada.'
          }
          error={fieldErrors.building_id || undefined}
        />

        <NumberInput
          label="Kapasitas Ruangan (orang)"
          required
          min={1}
          max={50000}
          value={form.capacity}
          onChange={(e) => {
            setForm((prev) => ({
              ...prev,
              capacity: Number(e.target.value) || 0,
            }));
            if (fieldErrors.capacity) {
              setFieldErrors((prev) => ({ ...prev, capacity: '' }));
            }
          }}
          helperText={
            futureConfirmedMaxCap > 0
              ? `Booking terkonfirmasi terbesar saat ini: ${futureConfirmedMaxCap} orang.`
              : 'Jumlah peserta maksimum yang diizinkan.'
          }
          disabled={saving}
          error={fieldErrors.capacity || undefined}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextInput
          label="Nama Ruangan"
          required
          value={form.name}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, name: e.target.value }));
            if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' }));
          }}
          placeholder="Contoh: Ruang Seminar Lantai 2"
          maxLength={140}
          disabled={saving}
          error={fieldErrors.name || undefined}
        />

        <TextInput
          label="Kode Ruangan"
          required
          value={form.code}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }));
            if (fieldErrors.code) setFieldErrors((prev) => ({ ...prev, code: '' }));
          }}
          placeholder="Contoh: GSG-03"
          helperText="Unik dalam satu gedung."
          maxLength={32}
          disabled={saving}
          error={fieldErrors.code || undefined}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextInput
          label="Lantai"
          value={form.floor}
          onChange={(e) => setForm((prev) => ({ ...prev, floor: e.target.value }))}
          placeholder="Contoh: Lantai 2"
          maxLength={40}
          disabled={saving}
        />

        <TextInput
          label="Detail Lokasi & Catatan Aksesibilitas"
          value={form.locationDetail}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, locationDetail: e.target.value }))
          }
          placeholder="Contoh: Sayap Barat, akses lift dan ramp kursi roda tersedia"
          maxLength={200}
          disabled={saving}
        />
      </div>

      {/* Amenities multi-select */}
      <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
        <legend className="px-1 text-[14px] font-semibold text-[var(--text-primary)]">
          Fasilitas & Perlengkapan Ruangan
        </legend>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 md:grid-cols-3">
          {amenitiesCatalog.map((amenity) => (
            <Checkbox
              key={amenity}
              label={amenity}
              checked={form.amenities.includes(amenity)}
              onCheckedChange={(val) => toggleAmenity(amenity, val === true)}
              disabled={saving}
            />
          ))}
        </div>
      </fieldset>

      <Textarea
        label="Deskripsi Ruangan"
        required
        value={form.description}
        onChange={(e) => {
          setForm((prev) => ({ ...prev, description: e.target.value }));
          if (fieldErrors.description) {
            setFieldErrors((prev) => ({ ...prev, description: '' }));
          }
        }}
        placeholder="Jelaskan kegunaan utama ruangan, tata ruang, dan informasi penting bagi pemohon…"
        helperText="Minimal 10 karakter. Ditampilkan pada halaman katalog publik."
        maxLength={1500}
        showCount
        disabled={saving}
        error={fieldErrors.description || undefined}
      />

      {/* Readonly Owner & Approval Route */}
      <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px] sm:grid-cols-2">
        <div>
          <span className="block text-[12px] font-medium text-[var(--text-secondary)]">
            Unit Pemilik
          </span>
          <span className="mt-0.5 block font-semibold text-[var(--text-primary)]">
            {selectedBuilding?.owner_unit_name ??
              room?.owner_unit_name ??
              (roleMode === 'logas'
                ? 'Unit Logistik & Aset (LOGAS/ASUS)'
                : 'Unit Fakultas')}
          </span>
        </div>
        <div>
          <span className="block text-[12px] font-medium text-[var(--text-secondary)]">
            Jalur Persetujuan (Otomatis)
          </span>
          <span className="mt-0.5 block font-semibold text-[var(--text-primary)]">
            {approvalRouteLabel}
          </span>
        </div>
      </div>

      {/* Photo upload + geometric placeholder preview */}
      <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
              Foto Ruangan (Opsional)
            </p>
            <p className="m-0 text-[12px] text-[var(--text-secondary)]">
              Ditampilkan pada kartu katalog fasilitas dan pratinjau pemohon.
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
              alt={form.photoAlt || `Foto ${form.name || 'ruangan'}`}
              className="aspect-[16/9] w-full object-cover"
            />
          ) : (
            <GeometricFacilityPlaceholder
              name={form.name || 'Ruangan Baru'}
              facilityType={roleMode === 'logas' ? 'PUBLIC' : 'FACULTY'}
              buildingCode={selectedBuilding?.code || form.code || undefined}
              className="aspect-[16/9] w-full"
            />
          )}
        </div>

        <FileUpload
          label="Unggah Foto Ruangan"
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
          placeholder="Contoh: Ruang Seminar Lantai 2 dengan proyektor dan kursi teater"
          maxLength={180}
          disabled={saving}
        />
      </div>

      {/* Publication toggles */}
      <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4">
        <Switch
          label="Ruangan aktif"
          description="Ruangan nonaktif tidak tampil di katalog publik dan tidak menerima pengajuan baru."
          checked={form.isActive}
          onCheckedChange={(checked) =>
            setForm((prev) => ({
              ...prev,
              isActive: checked,
              isBookable: checked ? prev.isBookable : false,
            }))
          }
          disabled={saving}
        />
        <Switch
          label="Dibuka untuk peminjaman online"
          description="Bila dimatikan, ruangan tetap terlihat sebagai referensi tetapi tombol Ajukan tidak aktif."
          checked={form.isBookable}
          onCheckedChange={(checked) =>
            setForm((prev) => ({ ...prev, isBookable: checked }))
          }
          disabled={saving || !form.isActive}
        />
      </div>

      {inDrawer && showInlinePreview ? (
        <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--info-border)]/40 bg-[var(--info-bg)] p-4 text-[13px]">
          <p className="m-0 font-semibold text-[var(--info-fg)]">
            Pratinjau Katalog Publik
          </p>
          <p className="m-0 font-semibold text-[var(--text-primary)]">
            {form.name || 'Nama Ruangan'} ({form.code || 'KODE'}) ·{' '}
            {formatCapacity(form.capacity)}
          </p>
          <p className="m-0 text-[var(--text-secondary)]">
            {selectedBuilding?.name ?? '—'} ·{' '}
            {form.amenities.join(', ') || 'Tanpa fasilitas tambahan'}
          </p>
          <p className="m-0 text-[var(--text-primary)]">
            {form.description || 'Deskripsi belum diisi.'}
          </p>
        </div>
      ) : null}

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
                void loadData();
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
          title="Data ruangan belum berhasil disimpan"
          description={submitError}
        />
      ) : null}

      {inDrawer && inlineDiffConfirm ? (
        <div
          role="region"
          aria-label="Ringkasan perubahan ruangan"
          className="space-y-3 rounded-[var(--radius-md)] border border-[var(--info-border)]/45 bg-[var(--info-bg)] p-4 text-[13px]"
        >
          <p className="m-0 font-semibold text-[var(--text-primary)]">
            Konfirmasi perubahan ruangan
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
          aria-label="Konfirmasi status ruangan"
          className="space-y-3 rounded-[var(--radius-md)] border border-[var(--danger-border)]/45 bg-[var(--danger-bg)] p-4 text-[13px]"
        >
          <p className="m-0 font-semibold text-[var(--text-primary)]">
            {inlineDeactivateConfirm.nextActive
              ? 'Aktifkan ruangan ini?'
              : 'Nonaktifkan ruangan ini?'}
          </p>
          {inlineDeactivateConfirm.blocking ? (
            <p className="m-0 font-medium text-[var(--danger-fg)]">
              Terdapat {activeAppCount} pengajuan atau booking aktif yang
              memblokir penonaktifan ruangan.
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
                ? 'Aktifkan Ruangan'
                : 'Nonaktifkan Ruangan'}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            leadingIcon={<Eye className="h-4 w-4" />}
            onClick={openCatalogPreview}
            disabled={saving}
          >
            {inDrawer && showInlinePreview
              ? 'Tutup Pratinjau'
              : 'Pratinjau Katalog'}
          </Button>

          {isEdit && room ? (
            <Button
              variant="danger"
              leadingIcon={<Power className="h-4 w-4" />}
              onClick={openDeactivateModal}
              disabled={saving}
            >
              {room.is_active ? 'Nonaktifkan' : 'Aktifkan'}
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
              href={`${basePath}/ruangan`}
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
            {isEdit ? 'Simpan Perubahan' : 'Simpan Ruangan'}
          </Button>
        </div>
      </div>
    </form>
  );

  if (inDrawer) {
    return <div className="min-w-0 space-y-4">{formContent}</div>;
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          {isEdit && room ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono-ref text-[13px] font-semibold text-[var(--primary)]">
                {room.code}
              </span>
              <ToneBadge
                tone={room.is_active ? 'success' : 'neutral'}
                label={room.is_active ? 'Aktif' : 'Nonaktif'}
              />
              <span className="tabular text-[12px] text-[var(--text-secondary)]">
                Versi v{room.version}
              </span>
            </div>
          ) : null}
          <h1 className="heading-2 text-[var(--text-primary)]">
            {isEdit ? room?.name ?? 'Detail Ruangan' : 'Tambah Ruangan Baru'}
          </h1>
          <p className="max-w-[70ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {isEdit
              ? `${room?.building_name ?? ''} · Kelola profil, kapasitas, fasilitas, dan status publikasi ruangan.`
              : 'Tambahkan ruangan baru ke gedung dalam cakupan Anda lengkap dengan kapasitas dan fasilitasnya.'}
          </p>
        </div>

        {isEdit && room ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`${basePath}/ruangan/${room.id}/aturan`}
              className="btn btn-secondary min-h-[44px] px-3.5 py-2 text-[13px] no-underline md:min-h-[40px]"
            >
              <SlidersVertical className="h-4 w-4" aria-hidden="true" />
              <span>Aturan & Jam Operasional</span>
            </Link>
            <Link
              href={`${basePath}/kalender?room=${encodeURIComponent(room.id)}`}
              className="btn btn-secondary min-h-[44px] px-3.5 py-2 text-[13px] no-underline md:min-h-[40px]"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <span>Kalender</span>
            </Link>
            <Link
              href={`${basePath}/pengajuan?room=${encodeURIComponent(room.id)}`}
              className="btn btn-secondary min-h-[44px] px-3.5 py-2 text-[13px] no-underline md:min-h-[40px]"
            >
              <Inbox className="h-4 w-4" aria-hidden="true" />
              <span>Pengajuan</span>
            </Link>
          </div>
        ) : null}
      </div>

      <SectionCard
        title={isEdit ? 'Profil & Pengaturan Ruangan' : 'Informasi Ruangan'}
        description="Perubahan kapasitas atau status publikasi memeriksa dampaknya terhadap booking terkonfirmasi sebelum disimpan."
      >
        {formContent}
      </SectionCard>
    </div>
  );
}
