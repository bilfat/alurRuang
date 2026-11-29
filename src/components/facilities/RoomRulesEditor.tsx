'use client';

// PRD Ref: L09, F09, M20, M23, M31; Design Ref: §8.1, §10, §12.4, §12.5, §13
// Shared dual-mode Room Rules & Opening Hours editor reused across LOGAS/ASUS (L09)
// and Kemahasiswaan Fakultas (F09). Shows stage-2 building documents section ONLY for
// roleMode === 'logas' (hidden for 'faculty'), displays official priority inheritance preview
// & public summary preview, and saves through M31 diff confirmation modal.

import * as React from 'react';
import Link from 'next/link';
import {
  Clock,
  FileText,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { getDbSnapshot } from '@/lib/engine/db';
import { isWithinOpeningHours } from '@/lib/engine/availability';
import { isPastEndTime } from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import type { PolicyDiffRow } from '@/components/overlays/registry';
import {
  AlertBanner,
  Button,
  Checkbox,
  ErrorState,
  NumberInput,
  SectionCard,
  Skeleton,
  Switch,
  TextInput,
  ToneBadge,
} from '@/components/ui';
import type {
  ApplicantCategory,
  GlobalConfig,
  OpeningHourWindow,
  RequiredDocumentSpec,
  Room,
  RoomPolicy,
} from '@/types/domain';

export interface RoomRulesEditorProps {
  roleMode: 'logas' | 'faculty';
  roomId: string;
  activeBuildingId?: string;
  activeFacultyId?: string;
  basePath?: string;
  inDrawer?: boolean;
  onSuccess?: (policy: RoomPolicy) => void;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const ORDERED_DAYS: Array<{
  day: OpeningHourWindow['day_of_week'];
  label: string;
}> = [
  { day: 1, label: 'Senin' },
  { day: 2, label: 'Selasa' },
  { day: 3, label: 'Rabu' },
  { day: 4, label: 'Kamis' },
  { day: 5, label: 'Jumat' },
  { day: 6, label: 'Sabtu' },
  { day: 0, label: 'Minggu' },
];

const TIME_SLOTS_WIB: string[] = Array.from({ length: 35 }, (_, idx) => {
  const mins = 6 * 60 + idx * 30; // 06:00 .. 23:00
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `${hh}:${mm}`;
});

const APPLICANT_CATEGORIES: Array<{
  code: ApplicantCategory;
  label: string;
}> = [
  { code: 'UKM', label: 'Unit Kegiatan Mahasiswa (UKM)' },
  { code: 'ORMAWA', label: 'Organisasi Kemahasiswaan (ORMAWA / Himpunan)' },
  { code: 'MAHASISWA', label: 'Mahasiswa Individu' },
  { code: 'UNIT_INTERNAL', label: 'Unit Internal Kampus' },
];

interface PolicyDraft {
  inherit_global: boolean;
  opening_hours: OpeningHourWindow[];
  min_lead_time_hours: number;
  max_lead_time_days: number;
  max_duration_hours: number;
  buffer_minutes: number;
  allowed_applicant_categories: ApplicantCategory[];
  allow_cross_faculty: boolean;
  requires_ditmawa_proof_on_acc: boolean;
  required_documents: RequiredDocumentSpec[];
}

function normalizeDraft(p: RoomPolicy): PolicyDraft {
  return {
    inherit_global: p.inherit_global,
    opening_hours: ORDERED_DAYS.map(({ day }) => {
      const found = p.opening_hours.find((w) => w.day_of_week === day);
      return found
        ? { ...found }
        : { day_of_week: day, is_open: false, open_time: '08:00', close_time: '17:00' };
    }),
    min_lead_time_hours: p.min_lead_time_hours,
    max_lead_time_days: p.max_lead_time_days,
    max_duration_hours: p.max_duration_hours,
    buffer_minutes: p.buffer_minutes,
    allowed_applicant_categories: [...p.allowed_applicant_categories],
    allow_cross_faculty: p.allow_cross_faculty,
    requires_ditmawa_proof_on_acc: p.requires_ditmawa_proof_on_acc,
    required_documents: p.required_documents.map((d) => ({ ...d })),
  };
}

function summarizeOpeningHours(windows: OpeningHourWindow[]): string {
  const openDays = ORDERED_DAYS.filter(
    ({ day }) => windows.find((w) => w.day_of_week === day)?.is_open,
  );
  if (openDays.length === 0) return 'Semua hari tutup';
  return openDays
    .map(({ day, label }) => {
      const w = windows.find((x) => x.day_of_week === day)!;
      return `${label.slice(0, 3)} ${w.open_time.replace(':', '.')}–${w.close_time.replace(':', '.')}`;
    })
    .join(', ');
}

export function RoomRulesEditor({
  roleMode,
  roomId,
  activeBuildingId: _activeBuildingId,
  activeFacultyId: _activeFacultyId,
  basePath: providedBasePath,
  inDrawer = false,
  onSuccess,
  onCancel,
  onDirtyChange,
}: RoomRulesEditorProps) {
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  void _activeBuildingId;
  void _activeFacultyId;

  const basePath =
    providedBasePath ?? (roleMode === 'logas' ? '/admin/logas' : '/admin/fakultas');

  const [room, setRoom] = React.useState<Room | null>(null);
  const [policy, setPolicy] = React.useState<RoomPolicy | null>(null);
  const [globalConfig, setGlobalConfig] = React.useState<GlobalConfig | null>(
    null,
  );
  const [draft, setDraft] = React.useState<PolicyDraft | null>(null);
  const [baselineJson, setBaselineJson] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [validationErrors, setValidationErrors] = React.useState<string[]>([]);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [staleVersionError, setStaleVersionError] = React.useState<
    string | null
  >(null);
  const [saving, setSaving] = React.useState(false);
  const [inlineDiffConfirm, setInlineDiffConfirm] = React.useState<{
    diffs: PolicyDiffRow[];
    deps: string[];
  } | null>(null);

  const [newDocLabel, setNewDocLabel] = React.useState('');
  const [newDocStage, setNewDocStage] = React.useState<'INITIAL' | 'BUILDING_SUBMIT'>(
    'INITIAL',
  );
  const [newDocRequired, setNewDocRequired] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setError(null);
    setStaleVersionError(null);
    setSubmitError(null);
    setLoading(true);
    try {
      const [roomRes, polRes] = await Promise.all([
        api.admin.getRoom(roomId),
        api.admin.getRoomPolicy(roomId),
      ]);
      const snap = getDbSnapshot();
      setGlobalConfig(snap.globalConfig);
      setRoom(roomRes.data);
      setPolicy(polRes.data);
      const norm = normalizeDraft(polRes.data);
      setDraft(norm);
      setBaselineJson(JSON.stringify(norm));
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Aturan operasional ruangan belum dapat dimuat.',
      );
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const isDirty = React.useMemo(() => {
    if (!draft) return false;
    return JSON.stringify(draft) !== baselineJson;
  }, [draft, baselineJson]);

  React.useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const updateDayWindow = (
    day: OpeningHourWindow['day_of_week'],
    patch: Partial<OpeningHourWindow>,
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        opening_hours: prev.opening_hours.map((w) =>
          w.day_of_week === day ? { ...w, ...patch } : w,
        ),
      };
    });
  };

  const toggleCategory = (cat: ApplicantCategory, checked: boolean) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = checked
        ? Array.from(new Set([...prev.allowed_applicant_categories, cat]))
        : prev.allowed_applicant_categories.filter((c) => c !== cat);
      return { ...prev, allowed_applicant_categories: next };
    });
  };

  const toggleDocRequired = (kind: string, stage: RequiredDocumentSpec['stage'], required: boolean) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        required_documents: prev.required_documents.map((d) =>
          d.kind === kind && d.stage === stage ? { ...d, required } : d,
        ),
      };
    });
  };

  const removeCustomDoc = (kind: string, stage: RequiredDocumentSpec['stage']) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        required_documents: prev.required_documents.filter(
          (d) => !(d.kind === kind && d.stage === stage),
        ),
      };
    });
  };

  const handleAddDocumentSpec = () => {
    const cleanLabel = newDocLabel.trim();
    if (cleanLabel.length < 3) return;
    const slugKind = cleanLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    if (!slugKind) return;

    const effectiveStage = roleMode === 'logas' ? newDocStage : 'INITIAL';

    setDraft((prev) => {
      if (!prev) return prev;
      if (
        prev.required_documents.some(
          (d) => d.kind === slugKind && d.stage === effectiveStage,
        )
      ) {
        return prev;
      }
      return {
        ...prev,
        required_documents: [
          ...prev.required_documents,
          {
            kind: slugKind,
            label: cleanLabel,
            required: newDocRequired,
            allowed_mime_types: ['application/pdf'],
            max_size_bytes: 10 * 1024 * 1024,
            stage: effectiveStage,
          },
        ],
      };
    });
    setNewDocLabel('');
    setNewDocRequired(false);
  };

  const validateDraft = (d: PolicyDraft): string[] => {
    const errs: string[] = [];
    for (const { day, label } of ORDERED_DAYS) {
      const w = d.opening_hours.find((x) => x.day_of_week === day);
      if (w?.is_open && w.open_time >= w.close_time) {
        errs.push(`Jam tutup hari ${label} harus lebih akhir daripada jam buka.`);
      }
    }
    if (d.min_lead_time_hours < 0) {
      errs.push('Lead time minimum tidak boleh negatif.');
    }
    if (d.max_lead_time_days < 1) {
      errs.push('Batas pengajuan maksimum minimal 1 hari.');
    }
    if (d.max_duration_hours < 0.5 || d.max_duration_hours > 24) {
      errs.push('Durasi maksimum harus antara 0,5 hingga 24 jam.');
    }
    if (d.buffer_minutes < 0 || d.buffer_minutes > 240) {
      errs.push('Jeda antar kegiatan harus antara 0 hingga 240 menit.');
    }
    if (d.allowed_applicant_categories.length === 0) {
      errs.push('Pilih minimal satu kategori pemohon yang diizinkan.');
    }
    return errs;
  };

  const buildDiffRows = (before: PolicyDraft, after: PolicyDraft): PolicyDiffRow[] => {
    const rows: PolicyDiffRow[] = [];
    if (before.inherit_global !== after.inherit_global) {
      rows.push({
        field: 'Pewarisan Kebijakan Global',
        before: before.inherit_global ? 'Ikuti global' : 'Aturan khusus ruangan',
        after: after.inherit_global ? 'Ikuti global' : 'Aturan khusus ruangan',
      });
    }
    const beforeHours = summarizeOpeningHours(before.opening_hours);
    const afterHours = summarizeOpeningHours(after.opening_hours);
    if (beforeHours !== afterHours) {
      rows.push({
        field: 'Jam Operasional (WIB)',
        before: beforeHours,
        after: afterHours,
      });
    }
    if (before.min_lead_time_hours !== after.min_lead_time_hours) {
      rows.push({
        field: 'Lead Time Minimum',
        before: `${before.min_lead_time_hours} jam`,
        after: `${after.min_lead_time_hours} jam`,
      });
    }
    if (before.max_lead_time_days !== after.max_lead_time_days) {
      rows.push({
        field: 'Batas Pengajuan Maksimum',
        before: `${before.max_lead_time_days} hari`,
        after: `${after.max_lead_time_days} hari`,
      });
    }
    if (before.max_duration_hours !== after.max_duration_hours) {
      rows.push({
        field: 'Durasi Maksimum',
        before: `${before.max_duration_hours} jam`,
        after: `${after.max_duration_hours} jam`,
      });
    }
    if (before.buffer_minutes !== after.buffer_minutes) {
      rows.push({
        field: 'Jeda Antar Kegiatan (Buffer)',
        before: `${before.buffer_minutes} menit`,
        after: `${after.buffer_minutes} menit`,
      });
    }
    const beforeCats = [...before.allowed_applicant_categories].sort().join(', ');
    const afterCats = [...after.allowed_applicant_categories].sort().join(', ');
    if (beforeCats !== afterCats) {
      rows.push({
        field: 'Kategori Pemohon Diizinkan',
        before: beforeCats,
        after: afterCats,
      });
    }
    if (before.allow_cross_faculty !== after.allow_cross_faculty) {
      rows.push({
        field: 'Izinkan Pemohon Lintas Fakultas',
        before: before.allow_cross_faculty ? 'Diizinkan' : 'Terbatas internal',
        after: after.allow_cross_faculty ? 'Diizinkan' : 'Terbatas internal',
      });
    }
    if (
      roleMode === 'logas' &&
      before.requires_ditmawa_proof_on_acc !== after.requires_ditmawa_proof_on_acc
    ) {
      rows.push({
        field: 'Wajib Lampiran Bukti ACC Ditmawa',
        before: before.requires_ditmawa_proof_on_acc ? 'Wajib' : 'Opsional',
        after: after.requires_ditmawa_proof_on_acc ? 'Wajib' : 'Opsional',
      });
    }
    if (
      JSON.stringify(before.required_documents) !==
      JSON.stringify(after.required_documents)
    ) {
      rows.push({
        field: 'Dokumen Persyaratan',
        before: `${before.required_documents.length} jenis dokumen`,
        after: `${after.required_documents.length} jenis dokumen`,
      });
    }
    return rows;
  };

  const executeSave = async (targetDraft: PolicyDraft): Promise<boolean> => {
    if (!policy) return true;
    setSaving(true);
    setSubmitError(null);
    setStaleVersionError(null);
    try {
      const effectiveMinLead =
        targetDraft.inherit_global && globalConfig
          ? globalConfig.default_min_lead_time_hours
          : targetDraft.min_lead_time_hours;
      const effectiveMaxLead =
        targetDraft.inherit_global && globalConfig
          ? globalConfig.default_max_lead_time_days
          : targetDraft.max_lead_time_days;
      const effectiveMaxDur =
        targetDraft.inherit_global && globalConfig
          ? globalConfig.default_max_duration_hours
          : targetDraft.max_duration_hours;
      const effectiveBuffer =
        targetDraft.inherit_global && globalConfig
          ? globalConfig.default_buffer_minutes
          : targetDraft.buffer_minutes;

      const res = await api.admin.updateRoomPolicy(roomId, {
        inherit_global: targetDraft.inherit_global,
        opening_hours: targetDraft.opening_hours,
        min_lead_time_hours: effectiveMinLead,
        max_lead_time_days: effectiveMaxLead,
        max_duration_hours: effectiveMaxDur,
        buffer_minutes: effectiveBuffer,
        allowed_applicant_categories: targetDraft.allowed_applicant_categories,
        allow_cross_faculty: targetDraft.allow_cross_faculty,
        requires_ditmawa_proof_on_acc:
          roleMode === 'logas'
            ? targetDraft.requires_ditmawa_proof_on_acc
            : false,
        required_documents:
          roleMode === 'logas'
            ? targetDraft.required_documents
            : targetDraft.required_documents.filter((d) => d.stage === 'INITIAL'),
        expected_version: policy.version,
      });

      setPolicy(res.data);
      const norm = normalizeDraft(res.data);
      setDraft(norm);
      setBaselineJson(JSON.stringify(norm));
      onDirtyChange?.(false);

      toast({
        tone: 'success',
        title: 'Aturan ruangan disimpan',
        message: `Aturan operasional ${room?.name ?? 'ruangan'} kini berlaku.`,
      });
      onSuccess?.(res.data);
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
            title: 'Aturan ruangan telah diperbarui',
            message: err.message,
            onReload: loadData,
          });
        }
        return false;
      }
      const msg =
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Aturan ruangan belum dapat disimpan.';
      setSubmitError(msg);
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft || !policy || saving) return;

    const errs = validateDraft(draft);
    if (errs.length > 0) {
      setValidationErrors(errs);
      return;
    }
    setValidationErrors([]);
    setSubmitError(null);

    const beforeDraft = normalizeDraft(policy);
    const diffs = buildDiffRows(beforeDraft, draft);

    // Check dependency impact against existing future confirmed bookings
    const snap = getDbSnapshot();
    const now = new Date().toISOString();
    const previewPolicy: RoomPolicy = {
      ...policy,
      ...draft,
    };
    const conflictingConfirmed = snap.calendarEntries.filter(
      (c) =>
        c.room_id === roomId &&
        c.status === 'CONFIRMED' &&
        !isPastEndTime(c.end_iso, now) &&
        !isWithinOpeningHours(previewPolicy, c.start_iso, c.end_iso).valid,
    );

    const deps: string[] = [];
    if (conflictingConfirmed.length > 0) {
      deps.push(
        `Terdapat ${conflictingConfirmed.length} booking terkonfirmasi mendatang yang berada di luar jam buka baru — sistem akan menolak perubahan ini sampai jadwal tersebut disesuaikan.`,
      );
    }
    if (draft.buffer_minutes !== beforeDraft.buffer_minutes) {
      deps.push(
        'Perubahan jeda antar kegiatan akan menghitung ulang status konflik pada pengajuan aktif yang berdekatan.',
      );
    }

    if (inDrawer) {
      setInlineDiffConfirm({ diffs, deps });
      return;
    }

    openOverlay('policy-diff', {
      title: 'Konfirmasi perubahan aturan ruangan',
      description: `Periksa perbedaan aturan untuk ${room?.name ?? 'ruangan'} sebelum diterapkan.`,
      effectiveAt: new Date().toISOString(),
      diffs,
      dependencies: deps,
      confirmLabel: 'Terapkan Aturan',
      onConfirm: () => executeSave(draft),
    });
  };

  if (loading || !draft || !policy) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (error || !room) {
    return (
      <ErrorState
        description={error ?? 'Aturan ruangan tidak ditemukan.'}
        onRetry={() => void loadData()}
      />
    );
  }

  const initialDocs = draft.required_documents.filter((d) => d.stage === 'INITIAL');
  const stage2Docs = draft.required_documents.filter(
    (d) => d.stage === 'BUILDING_SUBMIT',
  );

  const effectiveLeadHours =
    draft.inherit_global && globalConfig
      ? globalConfig.default_min_lead_time_hours
      : draft.min_lead_time_hours;
  const effectiveMaxDays =
    draft.inherit_global && globalConfig
      ? globalConfig.default_max_lead_time_days
      : draft.max_lead_time_days;
  const effectiveMaxDur =
    draft.inherit_global && globalConfig
      ? globalConfig.default_max_duration_hours
      : draft.max_duration_hours;
  const effectiveBuffer =
    draft.inherit_global && globalConfig
      ? globalConfig.default_buffer_minutes
      : draft.buffer_minutes;

  const editorForm = (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {validationErrors.length > 0 ? (
        <AlertBanner
          tone="danger"
          title="Periksa kembali isian aturan operasional"
          description={
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {validationErrors.map((err, i) => (
                <li key={`${err}-${i}`}>{err}</li>
              ))}
            </ul>
          }
        />
      ) : null}

      {/* 1. Official priority inheritance preview */}
      <SectionCard
        title="Pewarisan Kebijakan Global"
        description="Urutan prioritas kebijakan: aturan khusus ruangan mengesampingkan default global kecuali opsi pewarisan diaktifkan."
      >
        <div className="space-y-4">
          <Switch
            label="Ikuti batas waktu dan jeda default kebijakan global"
            description="Jika aktif, nilai lead time, durasi maksimum, dan buffer mengikuti konfigurasi global kampus."
            checked={draft.inherit_global}
            onCheckedChange={(checked) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      inherit_global: checked,
                      ...(checked && globalConfig
                        ? {
                            min_lead_time_hours:
                              globalConfig.default_min_lead_time_hours,
                            max_lead_time_days:
                              globalConfig.default_max_lead_time_days,
                            max_duration_hours:
                              globalConfig.default_max_duration_hours,
                            buffer_minutes: globalConfig.default_buffer_minutes,
                          }
                        : {}),
                    }
                  : prev,
              )
            }
            disabled={saving}
          />

          {globalConfig ? (
            <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[12px] sm:grid-cols-4">
              <div>
                <span className="block text-[var(--text-secondary)]">
                  Default Lead Time
                </span>
                <span className="tabular font-semibold text-[var(--text-primary)]">
                  {globalConfig.default_min_lead_time_hours} jam
                </span>
              </div>
              <div>
                <span className="block text-[var(--text-secondary)]">
                  Default Maks. Jauh Hari
                </span>
                <span className="tabular font-semibold text-[var(--text-primary)]">
                  {globalConfig.default_max_lead_time_days} hari
                </span>
              </div>
              <div>
                <span className="block text-[var(--text-secondary)]">
                  Default Durasi Maks.
                </span>
                <span className="tabular font-semibold text-[var(--text-primary)]">
                  {globalConfig.default_max_duration_hours} jam
                </span>
              </div>
              <div>
                <span className="block text-[var(--text-secondary)]">
                  Default Buffer
                </span>
                <span className="tabular font-semibold text-[var(--text-primary)]">
                  {globalConfig.default_buffer_minutes} menit
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </SectionCard>

      {/* 2. Per-day WIB opening hours */}
      <SectionCard
        title="Jam Operasional Mingguan (WIB)"
        description="Atur hari buka serta jam mulai dan jam tutup operasional dalam zona waktu Asia/Jakarta (WIB)."
      >
        <div className="divide-y divide-[var(--border-subtle)]">
          {ORDERED_DAYS.map(({ day, label }) => {
            const win = draft.opening_hours.find((w) => w.day_of_week === day)!;
            const invalidRange = win.is_open && win.open_time >= win.close_time;
            return (
              <div
                key={day}
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-[140px] items-center justify-between gap-3 sm:justify-start">
                  <Switch
                    label={label}
                    checked={win.is_open}
                    onCheckedChange={(checked) =>
                      updateDayWindow(day, { is_open: checked })
                    }
                    disabled={saving}
                  />
                </div>

                {win.is_open ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`open-${day}`}>
                      Jam buka {label}
                    </label>
                    <select
                      id={`open-${day}`}
                      value={win.open_time}
                      disabled={saving}
                      onChange={(e) =>
                        updateDayWindow(day, { open_time: e.target.value })
                      }
                      className="field tabular min-h-[44px] w-[124px] text-[16px] md:min-h-[38px] md:text-[14px]"
                    >
                      {TIME_SLOTS_WIB.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot.replace(':', '.')} WIB
                        </option>
                      ))}
                    </select>
                    <span className="text-[13px] text-[var(--text-secondary)]">
                      sampai
                    </span>
                    <label className="sr-only" htmlFor={`close-${day}`}>
                      Jam tutup {label}
                    </label>
                    <select
                      id={`close-${day}`}
                      value={win.close_time}
                      disabled={saving}
                      onChange={(e) =>
                        updateDayWindow(day, { close_time: e.target.value })
                      }
                      className="field tabular min-h-[44px] w-[124px] text-[16px] md:min-h-[38px] md:text-[14px]"
                    >
                      {TIME_SLOTS_WIB.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot.replace(':', '.')} WIB
                        </option>
                      ))}
                    </select>
                    {invalidRange ? (
                      <span className="text-[12px] font-medium text-[var(--danger-fg)]">
                        Jam tutup harus &gt; jam buka
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <ToneBadge tone="neutral" label="Tutup" />
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>

      {/* 3. Lead time, duration, buffer */}
      <SectionCard
        title="Batas Waktu & Jeda Antar Kegiatan"
        description={
          draft.inherit_global
            ? 'Sedang mengikuti nilai default global. Matikan pewarisan di atas untuk mengatur nilai khusus ruangan.'
            : 'Nilai khusus ruangan ini berlaku langsung untuk setiap pengajuan baru.'
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <NumberInput
            label="Lead Time Minimum (jam)"
            min={0}
            max={720}
            value={effectiveLeadHours}
            disabled={saving || draft.inherit_global}
            onChange={(e) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      min_lead_time_hours: Math.max(
                        0,
                        Number(e.target.value) || 0,
                      ),
                    }
                  : prev,
              )
            }
            helperText="Batas minimal pengajuan sebelum waktu mulai kegiatan."
          />

          <NumberInput
            label="Batas Pengajuan Maksimum (hari)"
            min={1}
            max={365}
            value={effectiveMaxDays}
            disabled={saving || draft.inherit_global}
            onChange={(e) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      max_lead_time_days: Math.max(
                        1,
                        Number(e.target.value) || 1,
                      ),
                    }
                  : prev,
              )
            }
            helperText="Seberapa jauh ke depan ruangan dapat dipesan."
          />

          <NumberInput
            label="Durasi Maksimum per Pengajuan (jam)"
            min={0.5}
            max={24}
            step={0.5}
            value={effectiveMaxDur}
            disabled={saving || draft.inherit_global}
            onChange={(e) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      max_duration_hours: Math.max(
                        0.5,
                        Number(e.target.value) || 0.5,
                      ),
                    }
                  : prev,
              )
            }
            helperText="Batas durasi maksimal dalam satu sesi peminjaman."
          />

          <NumberInput
            label="Jeda Antar Kegiatan / Buffer (menit)"
            min={0}
            max={240}
            step={15}
            value={effectiveBuffer}
            disabled={saving || draft.inherit_global}
            onChange={(e) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      buffer_minutes: Math.max(0, Number(e.target.value) || 0),
                    }
                  : prev,
              )
            }
            helperText="Waktu jeda pembersihan/persiapan antar jadwal tetap."
          />
        </div>
      </SectionCard>

      {/* 4. Allowed applicant categories */}
      <SectionCard
        title="Kategori Pemohon yang Diizinkan"
        description="Tentukan kelompok pemohon yang diperbolehkan mengajukan peminjaman ruangan ini."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {APPLICANT_CATEGORIES.map((cat) => (
              <Checkbox
                key={cat.code}
                label={cat.label}
                checked={draft.allowed_applicant_categories.includes(cat.code)}
                onCheckedChange={(val) => toggleCategory(cat.code, val === true)}
                disabled={saving}
              />
            ))}
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <Switch
              label="Izinkan pemohon lintas fakultas / unit"
              description="Jika nonaktif, peminjaman diprioritaskan untuk unit atau fakultas pemilik ruangan."
              checked={draft.allow_cross_faculty}
              onCheckedChange={(checked) =>
                setDraft((prev) =>
                  prev ? { ...prev, allow_cross_faculty: checked } : prev,
                )
              }
              disabled={saving}
            />
          </div>
        </div>
      </SectionCard>

      {/* 5. Required & optional documents */}
      <SectionCard
        title="Dokumen Persyaratan Pengajuan"
        description={
          roleMode === 'logas'
            ? 'Kelola dokumen tahap pengajuan awal serta dokumen tambahan khusus tahap pengajuan gedung (tahap 2).'
            : 'Kelola dokumen wajib dan opsional yang harus diunggah pemohon saat mengajukan ruangan fakultas.'
        }
      >
        <div className="space-y-5">
          {/* Initial stage documents */}
          <div className="space-y-2.5">
            <p className="m-0 text-[13px] font-semibold text-[var(--text-primary)]">
              Dokumen Pengajuan Awal
            </p>
            <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              {initialDocs.map((doc) => (
                <div
                  key={`${doc.stage}-${doc.kind}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="m-0 flex items-center gap-2 text-[14px] font-medium text-[var(--text-primary)]">
                      <FileText
                        className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      <span>{doc.label}</span>
                    </p>
                    {doc.description ? (
                      <p className="mt-0.5 mb-0 text-[12px] text-[var(--text-secondary)]">
                        {doc.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <Switch
                      label={doc.required ? 'Wajib' : 'Opsional'}
                      checked={doc.required}
                      onCheckedChange={(val) =>
                        toggleDocRequired(doc.kind, doc.stage, val)
                      }
                      disabled={saving || doc.kind === 'surat_permohonan'}
                    />
                    {doc.kind !== 'surat_permohonan' && doc.kind !== 'proposal' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Hapus dokumen ${doc.label}`}
                        onClick={() => removeCustomDoc(doc.kind, doc.stage)}
                        disabled={saving}
                      >
                        <Trash2 className="h-4 w-4 text-[var(--danger-fg)]" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Stage-2 building documents — STRICTLY LOGAS ONLY (hidden for faculty) */}
          {roleMode === 'logas' ? (
            <div
              className="space-y-3 rounded-[var(--radius-md)] border border-[var(--info-border)]/35 bg-[var(--info-bg)]/50 p-4"
              data-testid="logas-stage2-documents-section"
            >
              <div className="space-y-1">
                <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
                  Dokumen Tambahan Tahap Pengajuan Gedung (Tahap 2)
                </p>
                <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                  Khusus fasilitas umum dua tahap: dokumen yang diminta saat
                  pemohon meneruskan pengajuan ke pengelola gedung setelah surat
                  disetujui Ditmawa.
                </p>
              </div>

              <Switch
                label="Wajibkan unggahan berkas PDF bukti persetujuan surat (ACC) dari Ditmawa"
                description="Jika aktif, Ditmawa wajib melampirkan berkas bukti ACC saat menyetujui surat untuk ruangan ini."
                checked={draft.requires_ditmawa_proof_on_acc}
                onCheckedChange={(checked) =>
                  setDraft((prev) =>
                    prev
                      ? { ...prev, requires_ditmawa_proof_on_acc: checked }
                      : prev,
                  )
                }
                disabled={saving}
              />

              {stage2Docs.length === 0 ? (
                <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                  Belum ada dokumen tambahan khusus tahap gedung. Tambahkan di
                  bawah bila ruangan memerlukan denah tata letak, daftar alat,
                  atau formulir keamanan.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)]">
                  {stage2Docs.map((doc) => (
                    <div
                      key={`${doc.stage}-${doc.kind}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <span className="text-[14px] font-medium text-[var(--text-primary)]">
                        {doc.label}
                      </span>
                      <div className="flex items-center gap-3">
                        <Switch
                          label={doc.required ? 'Wajib' : 'Opsional'}
                          checked={doc.required}
                          onCheckedChange={(val) =>
                            toggleDocRequired(doc.kind, doc.stage, val)
                          }
                          disabled={saving}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Hapus dokumen ${doc.label}`}
                          onClick={() => removeCustomDoc(doc.kind, doc.stage)}
                          disabled={saving}
                        >
                          <Trash2 className="h-4 w-4 text-[var(--danger-fg)]" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* Add custom document kind */}
          <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <TextInput
                label="Tambah Jenis Dokumen Baru"
                value={newDocLabel}
                onChange={(e) => setNewDocLabel(e.target.value)}
                placeholder={
                  roleMode === 'logas'
                    ? 'Contoh: Denah Tata Letak Kursi & Listrik'
                    : 'Contoh: Surat Rekomendasi Dosen Pembimbing'
                }
                disabled={saving}
              />
            </div>

            {roleMode === 'logas' ? (
              <div className="w-full sm:w-[190px]">
                <label
                  htmlFor="new-doc-stage"
                  className="mb-1 block text-[13px] font-semibold text-[var(--text-primary)]"
                >
                  Tahap
                </label>
                <select
                  id="new-doc-stage"
                  value={newDocStage}
                  onChange={(e) =>
                    setNewDocStage(
                      e.target.value as 'INITIAL' | 'BUILDING_SUBMIT',
                    )
                  }
                  disabled={saving}
                  className="field min-h-[44px] w-full text-[16px] md:min-h-[40px] md:text-[14px]"
                >
                  <option value="INITIAL">Pengajuan Awal</option>
                  <option value="BUILDING_SUBMIT">Tahap Gedung (Tahap 2)</option>
                </select>
              </div>
            ) : null}

            <div className="flex items-center gap-3">
              <Checkbox
                label="Wajib"
                checked={newDocRequired}
                onCheckedChange={(val) => setNewDocRequired(val === true)}
                disabled={saving}
              />
              <Button
                variant="secondary"
                leadingIcon={<Plus className="h-4 w-4" />}
                onClick={handleAddDocumentSpec}
                disabled={saving || newDocLabel.trim().length < 3}
              >
                Tambah
              </Button>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 6. Public summary preview */}
      <SectionCard
        title="Pratinjau Ringkasan Aturan untuk Pemohon"
        description="Tampilan ringkas ketentuan operasional yang akan dilihat pemohon pada detail ruangan."
      >
        <div className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4 text-[13px]">
          <div className="flex items-start gap-2">
            <Clock
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
              aria-hidden="true"
            />
            <div>
              <span className="font-semibold text-[var(--text-primary)]">
                Jam Buka (WIB):{' '}
              </span>
              <span className="tabular text-[var(--text-secondary)]">
                {summarizeOpeningHours(draft.opening_hours)}
              </span>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
              aria-hidden="true"
            />
            <div className="tabular text-[var(--text-secondary)]">
              Pengajuan minimal{' '}
              <strong className="text-[var(--text-primary)]">
                {effectiveLeadHours} jam
              </strong>{' '}
              sebelum mulai, maksimal{' '}
              <strong className="text-[var(--text-primary)]">
                {effectiveMaxDays} hari
              </strong>{' '}
              ke depan · Durasi maks.{' '}
              <strong className="text-[var(--text-primary)]">
                {effectiveMaxDur} jam
              </strong>{' '}
              · Jeda antar kegiatan{' '}
              <strong className="text-[var(--text-primary)]">
                {effectiveBuffer} menit
              </strong>
              .
            </div>
          </div>
          <p className="m-0 text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">
              Pemohon diizinkan:{' '}
            </strong>
            {draft.allowed_applicant_categories.join(', ') || '—'}
          </p>
          <p className="m-0 text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">
              Dokumen wajib:{' '}
            </strong>
            {draft.required_documents
              .filter(
                (d) =>
                  d.required &&
                  (roleMode === 'logas' || d.stage === 'INITIAL'),
              )
              .map((d) => d.label)
              .join(', ') || 'Tidak ada dokumen wajib'}
          </p>
        </div>
      </SectionCard>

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
          title="Aturan ruangan belum berhasil disimpan"
          description={submitError}
        />
      ) : null}

      {inDrawer && inlineDiffConfirm ? (
        <div
          role="region"
          aria-label="Ringkasan perubahan aturan ruangan"
          className="space-y-3 rounded-[var(--radius-md)] border border-[var(--info-border)]/45 bg-[var(--info-bg)] p-4 text-[13px]"
        >
          <p className="m-0 font-semibold text-[var(--text-primary)]">
            Konfirmasi perubahan aturan ruangan
          </p>
          {inlineDiffConfirm.diffs.length === 0 ? (
            <p className="m-0 text-[var(--text-secondary)]">
              Tidak ada perubahan signifikan terdeteksi.
            </p>
          ) : (
            <ul className="m-0 list-disc space-y-1 pl-5 text-[var(--text-secondary)]">
              {inlineDiffConfirm.diffs.map((d) => (
                <li key={d.field}>
                  <strong className="text-[var(--text-primary)]">{d.field}:</strong>{' '}
                  {d.before} → {d.after}
                </li>
              ))}
            </ul>
          )}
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
                if (!draft) return;
                setInlineDiffConfirm(null);
                void executeSave(draft).catch(() => {});
              }}
            >
              Terapkan Aturan
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-subtle)] pt-4">
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel} disabled={saving}>
            Batal
          </Button>
        ) : !inDrawer ? (
          <Link
            href={`${basePath}/ruangan/${room.id}`}
            className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px] no-underline"
          >
            Kembali ke Detail Ruangan
          </Link>
        ) : null}

        <Button
          type="submit"
          variant="primary"
          leadingIcon={<Save className="h-4 w-4" />}
          pending={saving}
          disabled={!isDirty}
          pendingLabel="Menyimpan aturan…"
        >
          Simpan Aturan
        </Button>
      </div>
    </form>
  );

  if (inDrawer) {
    return <div className="min-w-0 space-y-4">{editorForm}</div>;
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono-ref text-[13px] font-semibold text-[var(--primary)]">
              {room.code}
            </span>
            <span className="tabular text-[12px] text-[var(--text-secondary)]">
              Versi aturan v{policy.version}
            </span>
          </div>
          <h1 className="heading-2 text-[var(--text-primary)]">
            Aturan & Jam Operasional · {room.name}
          </h1>
          <p className="max-w-[70ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {room.building_name ?? ''} · Seluruh perubahan aturan diperiksa
            terhadap jadwal booking terkonfirmasi melalui ringkasan perbedaan
            sebelum diterapkan.
          </p>
        </div>
      </div>

      {editorForm}
    </div>
  );
}
