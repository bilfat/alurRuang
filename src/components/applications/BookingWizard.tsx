'use client';

// PRD Ref: P05, M01, M02, M03, M23, M25, B02; Design Ref: §4.1, §8.1, §10, §12.1, §15.5
// 5-step public booking application wizard with parent-held state, StepTransition,
// live WIB availability check, automatic approval route, real IndexedDB uploads,
// dirty navigation guard, and idempotent submission via SubmitConfirmModal.

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  FileText,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  api,
  fetchAllPages,
  isApiError,
  type PublicAvailabilityEntry,
  type PublicFacilityItem,
} from '@/lib/api';
import { generateId } from '@/lib/api/client';
import {
  formatBytes,
  formatCapacity,
  formatWibInterval,
  intervalsOverlap,
  toWibIso,
} from '@/lib/ui/date-time';
import { applicantSchema } from '@/lib/ui/validators';
import type {
  ApplicantCategory,
  EventCategory,
  FacilityType,
  RequiredDocumentSpec,
  StudentSimProfile,
} from '@/types/domain';
import {
  AccordionContent,
  StepTransition,
} from '@/components/motion/content-transition';
import {
  STUDENT_SIM_EVENT,
  StudentSimMenu,
} from '@/components/auth/StudentSimMenu';
import { MandiriConsultationPanel } from './MandiriConsultationPanel';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Button,
  Card,
  Checkbox,
  DateTimePicker,
  ErrorState,
  FileUpload,
  FormErrorSummary,
  KeyValueList,
  NumberInput,
  SearchableSelect,
  Select,
  Skeleton,
  Stepper,
  Switch,
  Textarea,
  TextInput,
  ToneBadge,
  type UploadedFileItem,
} from '@/components/ui';
import {
  APPLICANT_CATEGORY_LABELS,
  EVENT_CATEGORY_LABELS,
  getApprovalRouteLabel,
  getFacilityTypeLabel,
  writeReceiptStorage,
} from './applicant-helpers';

const WIZARD_STEPS = [
  { id: 'slot', label: 'Fasilitas & Jadwal' },
  { id: 'applicant', label: 'Data Pemohon' },
  { id: 'event', label: 'Detail Kegiatan' },
  { id: 'documents', label: 'Dokumen' },
  { id: 'review', label: 'Review & Kirim' },
];

interface DraftUploadSlot {
  spec: RequiredDocumentSpec;
  localId: string;
  uploadId: string | null;
  file: File | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: 'queued' | 'uploading' | 'success' | 'error';
  progress: number;
  errorMessage?: string;
}

interface WizardState {
  facilityTypeFilter: '' | FacilityType;
  buildingId: string;
  roomId: string;
  dateYmd: string;
  startTime: string;
  endTime: string;
  fullName: string;
  identityNumber: string;
  applicantCategory: ApplicantCategory | '';
  originUnitId: string;
  organizationName: string;
  email: string;
  phoneNumber: string;
  eventName: string;
  eventCategory: EventCategory | '';
  eventDescription: string;
  participantCount: string;
  requiredAmenities: string[];
  timeFlexible: boolean;
  earliestTime: string;
  latestTime: string;
  roomFlexible: boolean;
  candidateRoomIds: string[];
  notes: string;
  consentAccepted: boolean;
  accuracyConfirmed: boolean;
}

function getDefaultWibDate(daysAhead = 3): string {
  const target = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '12';
  const d = parts.find((p) => p.type === 'day')?.value ?? '20';
  return `${y}-${m}-${d}`;
}

function getWibDayOfWeek(dateYmd: string): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  const d = new Date(`${dateYmd}T12:00:00+07:00`);
  return d.getUTCDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function BookingWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [facilities, setFacilities] = React.useState<PublicFacilityItem[]>([]);
  const [facultyUnits, setFacultyUnits] = React.useState<
    Array<{ id: string; code: string; name: string }>
  >([]);
  const [loadingCatalog, setLoadingCatalog] = React.useState(true);
  const [catalogError, setCatalogError] = React.useState<string | null>(null);
  const [maxUploadSizeMb, setMaxUploadSizeMb] = React.useState(10);

  const [step, setStep] = React.useState(0);
  const [studentSession, setStudentSession] =
    React.useState<StudentSimProfile | null>(null);
  const [sessionChecked, setSessionChecked] = React.useState(false);
  const [applicantMode, setApplicantMode] = React.useState<
    'ORGANISASI' | 'MAHASISWA_MANDIRI'
  >(() =>
    searchParams.get('jalur') === 'mandiri' ? 'MAHASISWA_MANDIRI' : 'ORGANISASI',
  );
  const [direction, setDirection] = React.useState<1 | -1>(1);
  const [highestStepVisited, setHighestStepVisited] = React.useState(0);
  const [mobileSummaryOpen, setMobileSummaryOpen] = React.useState(false);

  const [form, setForm] = React.useState<WizardState>(() => ({
    facilityTypeFilter: '',
    buildingId: '',
    roomId: '',
    dateYmd: '',
    startTime: '09:00',
    endTime: '11:00',
    fullName: '',
    identityNumber: '',
    applicantCategory: '',
    originUnitId: '',
    organizationName: '',
    email: '',
    phoneNumber: '',
    eventName: '',
    eventCategory: 'SEMINAR',
    eventDescription: '',
    participantCount: '',
    requiredAmenities: [],
    timeFlexible: false,
    earliestTime: '08:00',
    latestTime: '16:00',
    roomFlexible: false,
    candidateRoomIds: [],
    notes: '',
    consentAccepted: false,
    accuracyConfirmed: false,
  }));

  const [uploadsByKind, setUploadsByKind] = React.useState<
    Record<string, DraftUploadSlot>
  >({});
  const [isDirty, setIsDirty] = React.useState(false);
  const [stepErrors, setStepErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [acknowledgedPendingKey, setAcknowledgedPendingKey] = React.useState<
    string | null
  >(null);

  // Availability check state
  const [availabilityEntries, setAvailabilityEntries] = React.useState<
    PublicAvailabilityEntry[]
  >([]);
  const [checkingAvailability, setCheckingAvailability] = React.useState(false);
  const [availabilityError, setAvailabilityError] = React.useState<
    string | null
  >(null);

  const idempotencyKeyRef = React.useRef<string>(generateId('idem_create'));
  const prefillAppliedRef = React.useRef(false);
  const stepHeadingRef = React.useRef<HTMLHeadingElement>(null);

  // Load bookable facilities & public config
  const loadCatalog = React.useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [allFacilities, cfg] = await Promise.all([
        fetchAllPages((page, page_size) =>
          api.public.listFacilities({ page, page_size }),
        ),
        api.public.getPublicConfig(),
      ]);
      setFacilities(allFacilities);
      setFacultyUnits(cfg.faculty_units);
      setMaxUploadSizeMb(cfg.max_upload_size_mb);
    } catch (err: unknown) {
      setCatalogError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal memuat daftar fasilitas kampus.',
      );
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  React.useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // Sync active student session into applicant profile and unlock form access
  React.useEffect(() => {
    let active = true;
    const syncStudentProfile = async () => {
      const sim = await api.auth.getStudentDemoSession();
      if (!active) return;
      setStudentSession(sim);
      setSessionChecked(true);
      if (!sim) return;
      if (sim.affiliation_kind === 'MAHASISWA_MANDIRI') {
        setApplicantMode('MAHASISWA_MANDIRI');
      }
      setForm((prev) => ({
        ...prev,
        fullName: prev.fullName || sim.full_name,
        identityNumber: prev.identityNumber || sim.identity_number,
        email: prev.email || sim.email,
        applicantCategory:
          prev.applicantCategory ||
          (sim.affiliation_kind === 'MAHASISWA_MANDIRI'
            ? 'MAHASISWA_MANDIRI'
            : sim.affiliation_kind),
        organizationName: prev.organizationName || sim.organization_name || '',
        originUnitId: prev.originUnitId || sim.origin_unit_id || '',
      }));
    };

    void syncStudentProfile();
    const handler = () => {
      void syncStudentProfile();
    };
    window.addEventListener(STUDENT_SIM_EVENT, handler);
    return () => {
      active = false;
      window.removeEventListener(STUDENT_SIM_EVENT, handler);
    };
  }, []);

  React.useEffect(() => {
    setForm((prev) =>
      prev.dateYmd ? prev : { ...prev, dateYmd: getDefaultWibDate(3) },
    );
  }, []);

  // Apply valid query-string prefill (?room=...&date=...&start=...&end=...)
  React.useEffect(() => {
    if (loadingCatalog || prefillAppliedRef.current || facilities.length === 0) {
      return;
    }
    prefillAppliedRef.current = true;

    const qRoom = searchParams.get('room')?.trim();
    const qDate = searchParams.get('date')?.trim();
    const qStart = searchParams.get('start')?.trim();
    const qEnd = searchParams.get('end')?.trim();

    const matchedRoom = qRoom
      ? facilities.find((f) => f.id === qRoom || f.slug === qRoom)
      : undefined;

    setForm((prev) => ({
      ...prev,
      ...(matchedRoom
        ? {
            facilityTypeFilter: matchedRoom.facility_type,
            buildingId: matchedRoom.building_id,
            roomId: matchedRoom.id,
          }
        : {}),
      ...(qDate && DATE_REGEX.test(qDate) ? { dateYmd: qDate } : {}),
      ...(qStart && TIME_REGEX.test(qStart) ? { startTime: qStart } : {}),
      ...(qEnd && TIME_REGEX.test(qEnd) ? { endTime: qEnd } : {}),
    }));
  }, [loadingCatalog, facilities, searchParams]);

  // Native beforeunload protection while wizard has unsaved edits
  React.useEffect(() => {
    if (!isDirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const selectedRoom = React.useMemo(
    () => facilities.find((f) => f.id === form.roomId) ?? null,
    [facilities, form.roomId],
  );

  // Derived building & room lists for dependent selects
  const buildingsOptions = React.useMemo(() => {
    const map = new Map<string, { id: string; name: string; type: FacilityType }>();
    for (const f of facilities) {
      if (form.facilityTypeFilter && f.facility_type !== form.facilityTypeFilter) {
        continue;
      }
      if (!map.has(f.building_id)) {
        map.set(f.building_id, {
          id: f.building_id,
          name: f.building.name,
          type: f.facility_type,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'id-ID'),
    );
  }, [facilities, form.facilityTypeFilter]);

  const roomsOptions = React.useMemo(() => {
    return facilities
      .filter((f) => {
        if (form.facilityTypeFilter && f.facility_type !== form.facilityTypeFilter) {
          return false;
        }
        if (form.buildingId && f.building_id !== form.buildingId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
  }, [facilities, form.facilityTypeFilter, form.buildingId]);

  const startIso =
    form.dateYmd && form.startTime
      ? toWibIso(form.dateYmd, form.startTime)
      : '';
  const endIso =
    form.dateYmd && form.endTime ? toWibIso(form.dateYmd, form.endTime) : '';

  // Live availability fetch whenever roomId or dateYmd changes
  React.useEffect(() => {
    if (!form.roomId || !form.dateYmd || !DATE_REGEX.test(form.dateYmd)) {
      setAvailabilityEntries([]);
      setAvailabilityError(null);
      return;
    }

    let cancelled = false;
    setCheckingAvailability(true);
    setAvailabilityError(null);

    api.public
      .getAvailability({
        room_id: form.roomId,
        date_from: toWibIso(form.dateYmd, '00:00'),
        date_to: toWibIso(form.dateYmd, '23:59'),
      })
      .then((res) => {
        if (!cancelled) {
          setAvailabilityEntries(res.entries);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setAvailabilityError(
            isApiError(err) || err instanceof Error
              ? err.message
              : 'Gagal memeriksa ketersediaan slot ruangan.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCheckingAvailability(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [form.roomId, form.dateYmd]);

  // Evaluate live slot status against policy + availability entries
  const slotEvaluation = React.useMemo(() => {
    if (!selectedRoom || !startIso || !endIso) {
      return {
        status: 'INCOMPLETE' as const,
        blockingReason: null as string | null,
        pendingCount: 0,
      };
    }

    const startMs = Date.parse(startIso);
    const endMs = Date.parse(endIso);
    const nowMs = Date.now();
    const policy = selectedRoom.policy;

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
      return {
        status: 'INVALID' as const,
        blockingReason: 'Jam selesai harus lebih akhir daripada jam mulai.',
        pendingCount: 0,
      };
    }

    if (startMs <= nowMs) {
      return {
        status: 'PAST' as const,
        blockingReason: 'Waktu mulai peminjaman tidak boleh berada di masa lalu.',
        pendingCount: 0,
      };
    }

    const durationHours = (endMs - startMs) / (60 * 60 * 1000);
    if (durationHours > policy.max_duration_hours) {
      return {
        status: 'POLICY_BLOCKED' as const,
        blockingReason: `Durasi kegiatan melebihi batas maksimum ruangan (${policy.max_duration_hours} jam).`,
        pendingCount: 0,
      };
    }

    const leadHours = (startMs - nowMs) / (60 * 60 * 1000);
    if (leadHours < policy.min_lead_time_hours) {
      return {
        status: 'POLICY_BLOCKED' as const,
        blockingReason: `Pengajuan minimal dilakukan ${policy.min_lead_time_hours} jam sebelum kegiatan dimulai.`,
        pendingCount: 0,
      };
    }
    if (leadHours / 24 > policy.max_lead_time_days) {
      return {
        status: 'POLICY_BLOCKED' as const,
        blockingReason: `Pengajuan melebihi batas maksimum ${policy.max_lead_time_days} hari ke depan.`,
        pendingCount: 0,
      };
    }

    const dow = getWibDayOfWeek(form.dateYmd);
    const win = policy.opening_hours.find((w) => w.day_of_week === dow);
    if (!win || !win.is_open) {
      return {
        status: 'CLOSED' as const,
        blockingReason: 'Ruangan tutup pada hari yang dipilih.',
        pendingCount: 0,
      };
    }
    if (form.startTime < win.open_time || form.endTime > win.close_time) {
      return {
        status: 'CLOSED' as const,
        blockingReason: `Jadwal berada di luar jam operasional ruangan (${win.open_time.replace(':', '.')}–${win.close_time.replace(':', '.')} WIB).`,
        pendingCount: 0,
      };
    }

    const fixedHit = availabilityEntries.find(
      (entry) =>
        (entry.state === 'CONFIRMED' || entry.state === 'BLOCKED') &&
        intervalsOverlap(
          startIso,
          endIso,
          entry.start_iso,
          entry.end_iso,
          policy.buffer_minutes,
        ),
    );
    if (fixedHit) {
      return {
        status: fixedHit.state === 'CONFIRMED' ? ('CONFIRMED' as const) : ('BLOCKED' as const),
        blockingReason:
          fixedHit.state === 'CONFIRMED'
            ? 'Slot ruangan sudah terpesan secara tetap pada rentang waktu tersebut. Pilih jadwal atau ruangan lain.'
            : `Slot ruangan tidak tersedia (${fixedHit.label_public}). Pilih jadwal atau ruangan lain.`,
        pendingCount: 0,
      };
    }

    let pendingCount = 0;
    for (const entry of availabilityEntries) {
      if (
        entry.state === 'PENDING' &&
        intervalsOverlap(
          startIso,
          endIso,
          entry.start_iso,
          entry.end_iso,
          policy.buffer_minutes,
        )
      ) {
        pendingCount += entry.pending_count;
      }
    }

    if (pendingCount > 0) {
      return {
        status: 'PENDING' as const,
        blockingReason: null,
        pendingCount,
      };
    }

    return {
      status: 'AVAILABLE' as const,
      blockingReason: null,
      pendingCount: 0,
    };
  }, [
    selectedRoom,
    startIso,
    endIso,
    form.dateYmd,
    form.startTime,
    form.endTime,
    availabilityEntries,
  ]);

  const initialDocSpecs = React.useMemo<RequiredDocumentSpec[]>(() => {
    if (!selectedRoom) return [];
    const specs = selectedRoom.policy.required_documents.filter(
      (d) => d.stage === 'INITIAL',
    );
    if (specs.length > 0) return specs;
    return [
      {
        kind: 'surat_permohonan',
        label: 'Surat Permohonan Peminjaman',
        required: true,
        allowed_mime_types: ['application/pdf'],
        max_size_bytes: maxUploadSizeMb * 1024 * 1024,
        stage: 'INITIAL',
      },
    ];
  }, [selectedRoom, maxUploadSizeMb]);

  const updateField = <K extends keyof WizardState>(
    key: K,
    value: WizardState[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
    idempotencyKeyRef.current = generateId('idem_create');
    if (stepErrors[key]) {
      setStepErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  // Upload a file into IndexedDB via api.public.uploadTemporaryFile
  const uploadForSpec = async (spec: RequiredDocumentSpec, file: File) => {
    const localId = generateId('draft_file');
    setIsDirty(true);
    idempotencyKeyRef.current = generateId('idem_create');
    setStepErrors((prev) => {
      const next = { ...prev };
      delete next[`doc_${spec.kind}`];
      return next;
    });

    setUploadsByKind((prev) => ({
      ...prev,
      [spec.kind]: {
        spec,
        localId,
        uploadId: null,
        file,
        filename: file.name,
        mimeType: file.type || 'application/pdf',
        sizeBytes: file.size,
        status: 'uploading',
        progress: 40,
      },
    }));

    try {
      const uploaded = await api.public.uploadTemporaryFile(file, {
        kind: spec.kind,
        label: spec.label,
        filename: file.name,
        mime_type: file.type || 'application/pdf',
      });

      setUploadsByKind((prev) => ({
        ...prev,
        [spec.kind]: {
          spec,
          localId,
          uploadId: uploaded.upload_id,
          file,
          filename: uploaded.filename,
          mimeType: uploaded.mime_type,
          sizeBytes: uploaded.size_bytes,
          status: 'success',
          progress: 100,
        },
      }));
      return uploaded;
    } catch (err: unknown) {
      const message =
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal mengunggah berkas. Coba lagi.';
      setUploadsByKind((prev) => ({
        ...prev,
        [spec.kind]: {
          spec,
          localId,
          uploadId: null,
          file,
          filename: file.name,
          mimeType: file.type || 'application/pdf',
          sizeBytes: file.size,
          status: 'error',
          progress: 0,
          errorMessage: message,
        },
      }));
      throw err;
    }
  };

  const validateStep = (targetStep: number): Record<string, string> => {
    const errs: Record<string, string> = {};

    if (targetStep === 0) {
      if (!form.roomId || !selectedRoom) {
        errs.roomId = 'Pilih ruangan atau fasilitas yang akan dipinjam.';
      }
      if (!form.dateYmd || !DATE_REGEX.test(form.dateYmd)) {
        errs.schedule = 'Pilih tanggal kegiatan dalam zona waktu WIB.';
      } else if (!form.startTime || !form.endTime) {
        errs.schedule = 'Pilih jam mulai dan jam selesai kegiatan (WIB).';
      } else if (availabilityError) {
        errs.schedule =
          'Status ketersediaan ruangan belum dapat diverifikasi. Muat ulang terlebih dahulu.';
      } else if (slotEvaluation.blockingReason) {
        errs.schedule = slotEvaluation.blockingReason;
      }
    }

    if (targetStep === 1) {
      const allowedCats =
        selectedRoom?.policy.allowed_applicant_categories ?? [
          'UKM',
          'ORMAWA',
          'MAHASISWA',
          'UNIT_INTERNAL',
        ];

      if (!form.applicantCategory) {
        errs.applicantCategory = 'Pilih kategori pemohon.';
      } else if (!allowedCats.includes(form.applicantCategory)) {
        errs.applicantCategory =
          'Kategori pemohon ini tidak diizinkan oleh kebijakan ruangan yang dipilih.';
      }

      if (
        selectedRoom?.facility_type === 'FACULTY' &&
        !selectedRoom.policy.allow_cross_faculty
      ) {
        if (!form.originUnitId) {
          errs.originUnitId =
            'Ruangan ini membatasi peminjaman lintas fakultas. Pilih fakultas atau unit asal pemohon.';
        } else if (form.originUnitId !== selectedRoom.owner_unit_id) {
          errs.originUnitId =
            'Ruangan ini tidak mengizinkan peminjaman lintas fakultas/unit asal.';
        }
      }

      const parsed = applicantSchema.safeParse({
        full_name: form.fullName,
        identity_number: form.identityNumber,
        category: form.applicantCategory || undefined,
        origin_unit_id: form.originUnitId || undefined,
        organization_name: form.organizationName,
        email: form.email,
        phone_number: form.phoneNumber,
      });

      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const pathKey = String(issue.path[0] ?? 'applicant');
          if (pathKey === 'full_name') errs.fullName = issue.message;
          if (pathKey === 'identity_number') errs.identityNumber = issue.message;
          if (pathKey === 'category' && !errs.applicantCategory) {
            errs.applicantCategory = issue.message;
          }
          if (pathKey === 'organization_name') {
            errs.organizationName = issue.message;
          }
          if (pathKey === 'email') errs.email = issue.message;
          if (pathKey === 'phone_number') errs.phoneNumber = issue.message;
        }
      }
    }

    if (targetStep === 2) {
      if (form.eventName.trim().length < 3) {
        errs.eventName = 'Nama kegiatan minimal 3 karakter.';
      }
      if (!form.eventCategory) {
        errs.eventCategory = 'Pilih jenis kegiatan.';
      }
      if (form.eventDescription.trim().length < 10) {
        errs.eventDescription = 'Tujuan dan deskripsi kegiatan minimal 10 karakter.';
      }
      const pCount = Number(form.participantCount);
      if (!Number.isInteger(pCount) || pCount < 1) {
        errs.participantCount = 'Jumlah peserta harus bilangan bulat minimal 1 orang.';
      } else if (selectedRoom && pCount > selectedRoom.capacity) {
        errs.participantCount = `Jumlah peserta melebihi kapasitas ruangan (${formatCapacity(selectedRoom.capacity)}).`;
      }
      if (selectedRoom) {
        const missing = form.requiredAmenities.filter(
          (a) => !selectedRoom.amenities.includes(a),
        );
        if (missing.length > 0) {
          errs.requiredAmenities = `Ruangan terpilih tidak memiliki perlengkapan: ${missing.join(', ')}.`;
        }
      }
      if (form.timeFlexible) {
        if (!form.earliestTime || !form.latestTime || form.earliestTime >= form.latestTime) {
          errs.flexibilityTime =
            'Rentang fleksibilitas waktu tidak valid (jam paling akhir harus setelah jam paling awal).';
        }
      }
    }

    if (targetStep === 3) {
      for (const spec of initialDocSpecs) {
        const item = uploadsByKind[spec.kind];
        if (item?.status === 'uploading') {
          errs[`doc_${spec.kind}`] = `Berkas ${spec.label} masih dalam proses unggah.`;
        } else if (spec.required && (!item || item.status !== 'success' || !item.uploadId)) {
          errs[`doc_${spec.kind}`] = `Dokumen wajib "${spec.label}" harus diunggah sebelum melanjutkan.`;
        }
      }
    }

    if (targetStep === 4) {
      if (!form.consentAccepted) {
        errs.consentAccepted =
          'Anda wajib menyetujui kebijakan privasi dan ketentuan pemrosesan data.';
      }
      if (!form.accuracyConfirmed) {
        errs.accuracyConfirmed =
          'Centang pernyataan keakuratan data kegiatan sebelum mengirim.';
      }
    }

    return errs;
  };

  const navigateStep = (nextIdx: number) => {
    setDirection(nextIdx >= step ? 1 : -1);
    setStep(nextIdx);
    setHighestStepVisited((prev) => Math.max(prev, nextIdx));
    setStepErrors({});
    window.requestAnimationFrame(() => {
      stepHeadingRef.current?.focus();
    });
  };

  const handleNext = () => {
    const errs = validateStep(step);
    if (Object.keys(errs).length > 0) {
      setStepErrors(errs);
      return;
    }

    // Show M02 pending conflict warning once when leaving Step 1 with a PENDING slot
    if (step === 0 && selectedRoom && slotEvaluation.status === 'PENDING') {
      const pendingKey = `${selectedRoom.id}|${startIso}|${endIso}`;
      if (acknowledgedPendingKey !== pendingKey) {
        openOverlay('conflict-warning', {
          variant: 'POTENTIAL',
          roomName: selectedRoom.name,
          buildingName: selectedRoom.building.name,
          startIso,
          endIso,
          pendingCount: slotEvaluation.pendingCount,
          onProceed: () => {
            setAcknowledgedPendingKey(pendingKey);
            navigateStep(1);
          },
        });
        return;
      }
    }

    navigateStep(Math.min(WIZARD_STEPS.length - 1, step + 1));
  };

  const handleBack = () => {
    navigateStep(Math.max(0, step - 1));
  };

  const handleCancelWizard = () => {
    if (!isDirty) {
      router.push('/fasilitas');
      return;
    }
    openOverlay('dirty-guard', {
      title: 'Batalkan pengisian pengajuan?',
      message:
        'Isian formulir dan berkas draf yang belum dikirim akan hilang jika Anda meninggalkan halaman ini.',
      stayLabel: 'Lanjutkan Mengisi',
      leaveLabel: 'Tinggalkan Formulir',
      onConfirmLeave: () => {
        setIsDirty(false);
        router.push('/fasilitas');
      },
    });
  };

  const successfulUploadIds = Object.values(uploadsByKind)
    .filter((u) => u.status === 'success' && u.uploadId)
    .map((u) => u.uploadId!);

  const handleOpenSubmitModal = () => {
    // Revalidate all steps before opening M03
    for (let idx = 0; idx <= 4; idx += 1) {
      const errs = validateStep(idx);
      if (Object.keys(errs).length > 0) {
        if (idx !== step) {
          navigateStep(idx);
        }
        setStepErrors(errs);
        return;
      }
    }

    if (!selectedRoom || !form.applicantCategory || !form.eventCategory) return;

    const category = form.applicantCategory;
    const eventCategory = form.eventCategory;

    openOverlay('submit-confirm', {
      eventName: form.eventName.trim(),
      roomName: selectedRoom.name,
      buildingName: selectedRoom.building.name,
      ownerUnitName: selectedRoom.owner_unit_name ?? selectedRoom.building.owner_unit_name ?? '',
      facilityType: selectedRoom.facility_type,
      approvalRoute: selectedRoom.approval_route,
      startIso,
      endIso,
      participantCount: Number(form.participantCount),
      uploadedFilesCount: successfulUploadIds.length,
      consentAccepted: form.consentAccepted,
      pendingOverlapCount: slotEvaluation.pendingCount,
      onSlotConflict: () => {
        navigateStep(0);
      },
      onConfirmSubmit: async () => {
        const res = await api.public.createApplication({
          room_id: selectedRoom.id,
          applicant: {
            full_name: form.fullName.trim(),
            identity_number: form.identityNumber.trim() || undefined,
            category,
            origin_unit_id: form.originUnitId || undefined,
            organization_name: form.organizationName.trim() || undefined,
            email: form.email.trim(),
            phone_number: form.phoneNumber.trim() || undefined,
          },
          event_name: form.eventName.trim(),
          event_category: eventCategory,
          event_description: form.eventDescription.trim(),
          participant_count: Number(form.participantCount),
          required_amenities: form.requiredAmenities,
          start_iso: startIso,
          end_iso: endIso,
          notes: form.notes.trim() || undefined,
          flexibility: {
            time_flexible: form.timeFlexible,
            earliest_start_iso:
              form.timeFlexible && form.earliestTime
                ? toWibIso(form.dateYmd, form.earliestTime)
                : null,
            latest_end_iso:
              form.timeFlexible && form.latestTime
                ? toWibIso(form.dateYmd, form.latestTime)
                : null,
            room_flexible: form.roomFlexible,
            candidate_room_ids: form.roomFlexible ? form.candidateRoomIds : [],
          },
          upload_ids: successfulUploadIds,
          consent_accepted: form.consentAccepted,
          idempotency_key: idempotencyKeyRef.current,
        });

        writeReceiptStorage({
          application_id: res.application.id,
          reference: res.application.reference,
          event_name: res.application.event_name,
          room_name: res.application.room_name,
          building_name: res.application.building_name,
          owner_unit_name: res.application.owner_unit_name,
          facility_type: res.application.facility_type,
          approval_route: res.application.approval_route,
          start_iso: res.application.start_iso,
          end_iso: res.application.end_iso,
          guest_access_code: res.guest_access_code,
          warning_pending_overlap_count: res.warning_pending_overlap_count,
          created_at: res.application.created_at,
        });

        setIsDirty(false);
        toast({
          tone: 'success',
          title: 'Pengajuan diterima',
          message: `Nomor referensi ${res.application.reference} berhasil dibuat.`,
        });
        router.push('/pengajuan/berhasil');
      },
    });
  };

  if (loadingCatalog) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Memuat formulir pengajuan">
        <Skeleton className="h-14 w-full rounded-[var(--radius-lg)]" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="h-[460px] w-full rounded-[var(--radius-lg)] lg:col-span-8" />
          <Skeleton className="h-[320px] w-full rounded-[var(--radius-lg)] lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (catalogError) {
    return (
      <ErrorState
        title="Formulir pengajuan belum dapat dimuat"
        description={catalogError}
        onRetry={loadCatalog}
      />
    );
  }

  const summaryItems = [
    {
      label: 'Fasilitas & Ruangan',
      value: selectedRoom
        ? `${selectedRoom.name} (${selectedRoom.building.name})`
        : 'Belum dipilih',
    },
    {
      label: 'Jalur Persetujuan',
      value: selectedRoom
        ? getApprovalRouteLabel(selectedRoom.approval_route)
        : 'Otomatis mengikuti ruangan',
    },
    {
      label: 'Jadwal (WIB)',
      value: startIso && endIso ? formatWibInterval(startIso, endIso) : 'Belum ditentukan',
    },
    {
      label: 'Pemohon',
      value: form.fullName.trim() || 'Belum diisi',
    },
    {
      label: 'Kegiatan',
      value: form.eventName.trim() || 'Belum diisi',
    },
    {
      label: 'Peserta & Dokumen',
      value: `${form.participantCount ? formatCapacity(Number(form.participantCount)) : '—'} · ${successfulUploadIds.length} berkas`,
    },
  ];

  const errorList = Object.entries(stepErrors).map(([key, message]) => ({
    fieldId:
      key === 'schedule'
        ? 'wizard-schedule-date'
        : key === 'flexibilityTime'
          ? 'wizard-latestTime'
          : key === 'requiredAmenities'
            ? undefined
            : `wizard-${key}`,
    message,
  }));

  const baseCategories =
    selectedRoom?.policy.allowed_applicant_categories ?? [
      'UKM',
      'ORMAWA',
      'MAHASISWA',
      'UNIT_INTERNAL',
    ];
  const availableCategories: ApplicantCategory[] = [
    ...baseCategories.filter((c) => c !== 'MAHASISWA_MANDIRI'),
    'MAHASISWA_MANDIRI',
  ];

  const isMandiriSelected =
    applicantMode === 'MAHASISWA_MANDIRI' ||
    form.applicantCategory === 'MAHASISWA_MANDIRI';

  const candidateRoomChoices = facilities.filter(
    (f) => f.id !== form.roomId && (!selectedRoom || f.facility_type === selectedRoom.facility_type),
  );

  const isLockedForAuth = sessionChecked && !studentSession;

  return (
    <div className="relative">
      {isLockedForAuth ? (
        <div
          role="region"
          aria-label="Akses pengajuan memerlukan login"
          className="absolute inset-0 z-20 flex items-start justify-center rounded-[var(--radius-xl)] bg-[var(--surface)]/55 p-4 pt-10 backdrop-blur-md sm:items-center sm:pt-6"
        >
          <div className="w-full max-w-[440px] space-y-4 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)]/92 p-6 text-center shadow-[var(--shadow-3)] backdrop-blur-lg">
            <div
              className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--brand-50)] text-[var(--primary)]"
              aria-hidden="true"
            >
              <Lock className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="heading-3 text-[var(--text-primary)]">
                Wajib Login untuk Mengajukan Peminjaman
              </h2>
              <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                Silakan masuk terlebih dahulu menggunakan akun mahasiswa (UKM,
                Ormawa, atau Mahasiswa Mandiri) untuk membuka formulir pengajuan
                dan menyinkronkan riwayat peminjaman Anda.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:justify-center">
              <Link
                href="/admin/login?next=/pengajuan/baru"
                className="btn btn-primary min-h-[44px] flex-1"
              >
                Masuk Sekarang
              </Link>
              <Link
                href="/fasilitas"
                className="btn btn-secondary min-h-[44px] flex-1"
              >
                Lihat Katalog
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      <div
        aria-hidden={isLockedForAuth || undefined}
        className={
          isLockedForAuth
            ? 'pointer-events-none space-y-6 select-none opacity-60 blur-[2px] transition'
            : 'space-y-6'
        }
      >
      {/* Entry selector separating UKM/Ormawa vs Mahasiswa Mandiri (FR-02) & Student account link */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Jalur Pemohon
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Pilih status afiliasi Anda sebelum mengisi formulir peminjaman.
            </p>
          </div>
          <StudentSimMenu nextPath="/pengajuan/baru" />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setApplicantMode('ORGANISASI');
              if (form.applicantCategory === 'MAHASISWA_MANDIRI') {
                updateField('applicantCategory', '');
              }
            }}
            aria-pressed={!isMandiriSelected}
            className={[
              'flex cursor-pointer flex-col items-start gap-1 rounded-[var(--radius-md)] border p-3.5 text-left transition-colors',
              !isMandiriSelected
                ? 'border-[var(--primary)] bg-[var(--brand-50)]'
                : 'border-[var(--border-control)] bg-[var(--surface)] hover:bg-[var(--slate-50)]',
            ].join(' ')}
          >
            <span className="text-[14px] font-semibold text-[var(--text-primary)]">
              UKM / Ormawa / Unit Kampus
            </span>
            <span className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
              Pengajuan 5 tahap menuju pengesahan DKKA/Ditmawa &amp; konfirmasi
              ASUS atau Fakultas.
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setApplicantMode('MAHASISWA_MANDIRI');
              updateField('applicantCategory', 'MAHASISWA_MANDIRI');
            }}
            aria-pressed={isMandiriSelected}
            className={[
              'flex cursor-pointer flex-col items-start gap-1 rounded-[var(--radius-md)] border p-3.5 text-left transition-colors',
              isMandiriSelected
                ? 'border-[var(--warning-border)] bg-[var(--warning-bg)]'
                : 'border-[var(--border-control)] bg-[var(--surface)] hover:bg-[var(--slate-50)]',
            ].join(' ')}
          >
            <span className="text-[14px] font-semibold text-[var(--text-primary)]">
              Mahasiswa Mandiri (Tanpa Afiliasi Organisasi / Fakultas)
            </span>
            <span className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
              Dialihkan ke panduan konsultasi ASUS &amp; formulir permintaan
              informasi (bukan booking otomatis).
            </span>
          </button>
        </div>
      </Card>

      {isMandiriSelected ? (
        <MandiriConsultationPanel
          facilities={facilities}
          initialRoomId={form.roomId}
          initialFullName={form.fullName}
          initialIdentityNumber={form.identityNumber}
          initialEmail={form.email}
          onSwitchToOrganization={() => {
            setApplicantMode('ORGANISASI');
            if (form.applicantCategory === 'MAHASISWA_MANDIRI') {
              updateField('applicantCategory', '');
            }
          }}
        />
      ) : (
        <>
      <Card padding="md">
        <Stepper
          steps={WIZARD_STEPS}
          currentStepIndex={step}
          completedStepIndices={Array.from(
            { length: highestStepVisited },
            (_, i) => i,
          ).filter((i) => i < step)}
          onStepSelect={(idx) => {
            if (idx < step) {
              navigateStep(idx);
            }
          }}
        />
      </Card>

      {/* Mobile collapsible summary accordion */}
      <div className="lg:hidden">
        <Card padding="none">
          <button
            type="button"
            aria-expanded={mobileSummaryOpen}
            aria-controls="wizard-mobile-summary"
            onClick={() => setMobileSummaryOpen((v) => !v)}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                Ringkasan Pilihan Pengajuan
              </p>
              <p className="truncate text-[12px] text-[var(--text-secondary)]">
                {selectedRoom
                  ? `${selectedRoom.name} · ${startIso && endIso ? formatWibInterval(startIso, endIso) : 'Pilih waktu'}`
                  : 'Belum memilih ruangan'}
              </p>
            </div>
            {mobileSummaryOpen ? (
              <ChevronUp className="h-5 w-5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-5 w-5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
            )}
          </button>
          <AccordionContent
            id="wizard-mobile-summary"
            open={mobileSummaryOpen}
            className="border-t border-[var(--border-subtle)] px-4 py-4"
          >
            <KeyValueList columns={1} items={summaryItems} />
          </AccordionContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 lg:col-span-8">
          <Card padding="lg" elevated>
            <p className="mb-4 text-[12px] text-[var(--text-secondary)]">
              <span className="text-[var(--danger-fg)]" aria-hidden="true">
                *
              </span>{' '}
              Wajib diisi · Data tidak disimpan otomatis pada penyimpanan lokal peramban.
            </p>

            {errorList.length > 0 ? (
              <FormErrorSummary errors={errorList} className="mb-5" />
            ) : null}

            <StepTransition step={step} direction={direction}>
              {/* STEP 1: FASILITAS & JADWAL */}
              {step === 0 ? (
                <div className="space-y-5">
                  <div className="space-y-1">
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="heading-3 text-[var(--text-primary)] focus:outline-none"
                    >
                      Pilih Fasilitas dan Jadwal WIB
                    </h2>
                    <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                      Jalur persetujuan ditentukan otomatis berdasarkan kepemilikan ruangan yang Anda pilih.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <SearchableSelect
                      id="wizard-facilityTypeFilter"
                      label="Jenis Fasilitas"
                      value={form.facilityTypeFilter}
                      searchPlaceholder="Cari jenis fasilitas…"
                      onValueChange={(nextVal) => {
                        const val = nextVal as '' | FacilityType;
                        setForm((prev) => ({
                          ...prev,
                          facilityTypeFilter: val,
                          buildingId: '',
                          roomId: '',
                          candidateRoomIds: [],
                        }));
                        setIsDirty(true);
                      }}
                      options={[
                        { value: '', label: 'Semua Fasilitas Kampus' },
                        { value: 'PUBLIC', label: 'Fasilitas Umum (2 Tahap)' },
                        { value: 'FACULTY', label: 'Fasilitas Fakultas (1 Tahap)' },
                      ]}
                    />

                    <SearchableSelect
                      id="wizard-buildingId"
                      label="Gedung"
                      value={form.buildingId}
                      searchPlaceholder="Ketik nama gedung…"
                      onValueChange={(nextBuildingId) => {
                        setForm((prev) => ({
                          ...prev,
                          buildingId: nextBuildingId,
                          roomId: '',
                        }));
                        setIsDirty(true);
                      }}
                      options={[
                        { value: '', label: 'Semua Gedung' },
                        ...buildingsOptions.map((b) => ({
                          value: b.id,
                          label: b.name,
                        })),
                      ]}
                    />
                  </div>

                  <SearchableSelect
                    id="wizard-roomId"
                    label="Ruangan / Fasilitas"
                    required
                    value={form.roomId}
                    placeholder="Pilih ruangan yang ingin dipinjam"
                    searchPlaceholder="Ketik nama ruangan, gedung, atau kapasitas…"
                    error={stepErrors.roomId}
                    onValueChange={(nextRoomId) => {
                      const matched = facilities.find((f) => f.id === nextRoomId);
                      setForm((prev) => ({
                        ...prev,
                        roomId: nextRoomId,
                        buildingId: matched?.building_id ?? prev.buildingId,
                        facilityTypeFilter:
                          matched?.facility_type ?? prev.facilityTypeFilter,
                        requiredAmenities: prev.requiredAmenities.filter((a) =>
                          matched ? matched.amenities.includes(a) : true,
                        ),
                        candidateRoomIds: prev.candidateRoomIds.filter((rid) => {
                          if (rid === nextRoomId) return false;
                          if (!matched) return true;
                          const candidate = facilities.find((f) => f.id === rid);
                          return (
                            candidate !== undefined &&
                            candidate.facility_type === matched.facility_type
                          );
                        }),
                      }));
                      setIsDirty(true);
                      setStepErrors((prev) => {
                        const next = { ...prev };
                        delete next.roomId;
                        return next;
                      });
                    }}
                    options={roomsOptions.map((r) => ({
                      value: r.id,
                      label: r.name,
                      description: `${r.building.name} · Kapasitas ${formatCapacity(r.capacity)}`,
                      keywords: `${r.code} ${r.owner_unit_name ?? ''}`,
                    }))}
                  />

                  {selectedRoom ? (
                    <div className="space-y-2.5 border-t border-[var(--border-subtle)] bg-[var(--slate-50)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                          Alur Persetujuan Otomatis
                        </p>
                        <ToneBadge
                          tone={selectedRoom.facility_type === 'PUBLIC' ? 'info' : 'offer'}
                          icon="Info"
                          label={
                            selectedRoom.approval_route === 'PUBLIC_TWO_STAGE'
                              ? 'Umum · 2 Tahap'
                              : 'Fakultas · 1 Tahap'
                          }
                        />
                      </div>
                      <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                        {selectedRoom.approval_route === 'PUBLIC_TWO_STAGE'
                          ? `Pengajuan ini dikelola melalui 2 tahap: (1) Pemeriksaan surat oleh Ditmawa, lalu (2) Pengajuan jadwal ke pengelola gedung (${selectedRoom.owner_unit_name ?? 'LOGAS/ASUS'}).`
                          : `Pengajuan ini dikelola 1 tahap oleh ${selectedRoom.owner_unit_name ?? 'Kemahasiswaan Fakultas'} (persetujuan surat dan konfirmasi booking dilakukan sekaligus).`}
                      </p>
                      <p className="tabular text-[12px] text-[var(--text-secondary)]">
                        Kapasitas: {formatCapacity(selectedRoom.capacity)} · Maks. durasi:{' '}
                        {selectedRoom.policy.max_duration_hours} jam · Lead time minimal:{' '}
                        {selectedRoom.policy.min_lead_time_hours} jam
                        {selectedRoom.policy.buffer_minutes > 0
                          ? ` · Jeda antar kegiatan: ${selectedRoom.policy.buffer_minutes} menit`
                          : ''}
                      </p>
                    </div>
                  ) : null}

                  <DateTimePicker
                    id="wizard-schedule"
                    label="Tanggal dan Jam Kegiatan"
                    required
                    dateValue={form.dateYmd}
                    startTimeValue={form.startTime}
                    endTimeValue={form.endTime}
                    onDateChange={(d) => updateField('dateYmd', d)}
                    onStartTimeChange={(t) => updateField('startTime', t)}
                    onEndTimeChange={(t) => updateField('endTime', t)}
                    error={stepErrors.schedule}
                    helperText="Waktu akhir bersifat eksklusif (contoh: 08.00–10.00 WIB tidak bentrok dengan 10.00–12.00 WIB kecuali ruangan memiliki jeda)."
                  />

                  {/* Live availability feedback */}
                  {selectedRoom && form.dateYmd && form.startTime && form.endTime ? (
                    <div aria-live="polite">
                      {checkingAvailability ? (
                        <div className="flex items-center gap-2 bg-[var(--slate-50)] px-4 py-3 text-[13px] text-[var(--text-secondary)]">
                          <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Memeriksa ketersediaan jadwal ruangan…</span>
                        </div>
                      ) : availabilityError ? (
                        <AlertBanner
                          tone="danger"
                          title="Status ketersediaan belum dapat diverifikasi"
                          description={availabilityError}
                        />
                      ) : slotEvaluation.status === 'AVAILABLE' ? (
                        <AlertBanner
                          tone="success"
                          title="Jadwal tersedia untuk diajukan"
                          description="Belum ada jadwal tetap maupun pengajuan bersaing pada waktu ini. Pengiriman formulir tetap belum mengunci ruangan sebelum dikonfirmasi."
                        />
                      ) : slotEvaluation.status === 'PENDING' ? (
                        <AlertBanner
                          tone="warning"
                          title={`Ada ${slotEvaluation.pendingCount} pengajuan lain pada jadwal ini`}
                          description="Anda tetap dapat melanjutkan pengajuan, namun slot belum terkunci sampai pengelola menerbitkan konfirmasi booking."
                        />
                      ) : slotEvaluation.blockingReason ? (
                        <AlertBanner
                          tone="danger"
                          title="Jadwal tidak dapat dipilih"
                          description={slotEvaluation.blockingReason}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* STEP 2: DATA PEMOHON */}
              {step === 1 ? (
                <div className="space-y-5">
                  <div className="space-y-1">
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="heading-3 text-[var(--text-primary)] focus:outline-none"
                    >
                      Data Pemohon
                    </h2>
                    <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                      Gunakan nama lengkap sesuai surat permohonan. Data pemohon hanya tampil kepada petugas berwenang.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <TextInput
                      id="wizard-fullName"
                      label="Nama Lengkap Pemohon"
                      required
                      value={form.fullName}
                      onChange={(e) => updateField('fullName', e.target.value)}
                      placeholder="Contoh: Nadia Kusuma"
                      error={stepErrors.fullName}
                    />

                    <TextInput
                      id="wizard-identityNumber"
                      label="NIM / Nomor Identitas"
                      type="text"
                      inputMode="numeric"
                      value={form.identityNumber}
                      onChange={(e) => updateField('identityNumber', e.target.value)}
                      placeholder="Contoh: 0012345678"
                      helperText="Angka nol di awal tetap dipertahankan."
                      error={stepErrors.identityNumber}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                      id="wizard-applicantCategory"
                      label="Kategori Pemohon"
                      required
                      value={form.applicantCategory}
                      placeholder="Pilih kategori pemohon"
                      error={stepErrors.applicantCategory}
                      helperText="Mengikuti kategori yang diizinkan pada kebijakan ruangan terpilih."
                      onChange={(e) => {
                        const nextCat = e.target.value as ApplicantCategory | '';
                        updateField('applicantCategory', nextCat);
                        if (nextCat === 'MAHASISWA_MANDIRI') {
                          setApplicantMode('MAHASISWA_MANDIRI');
                        }
                      }}
                      options={availableCategories.map((cat) => ({
                        value: cat,
                        label: APPLICANT_CATEGORY_LABELS[cat],
                      }))}
                    />

                    <TextInput
                      id="wizard-organizationName"
                      label="Nama Organisasi / Unit"
                      required={
                        form.applicantCategory === 'UKM' ||
                        form.applicantCategory === 'ORMAWA' ||
                        form.applicantCategory === 'UNIT_INTERNAL'
                      }
                      value={form.organizationName}
                      onChange={(e) =>
                        updateField('organizationName', e.target.value)
                      }
                      placeholder="Contoh: Himpunan Mahasiswa Informatika"
                      helperText={
                        form.applicantCategory === 'MAHASISWA'
                          ? 'Opsional untuk pemohon perorangan.'
                          : 'Wajib diisi untuk kategori UKM, Ormawa, atau Unit Internal.'
                      }
                      error={stepErrors.organizationName}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                      id="wizard-originUnitId"
                      label="Fakultas / Unit Asal Pemohon"
                      required={
                        selectedRoom?.facility_type === 'FACULTY' &&
                        !selectedRoom.policy.allow_cross_faculty
                      }
                      value={form.originUnitId}
                      placeholder="Pilih fakultas atau unit asal"
                      error={stepErrors.originUnitId}
                      helperText={
                        selectedRoom?.facility_type === 'FACULTY' &&
                        !selectedRoom.policy.allow_cross_faculty
                          ? `Ruangan ini khusus untuk pemohon dari ${selectedRoom.owner_unit_name ?? 'fakultas pemilik'}.`
                          : 'Membantu memverifikasi kebijakan akses lintas fakultas apabila berlaku.'
                      }
                      onChange={(e) => updateField('originUnitId', e.target.value)}
                      options={[
                        ...facultyUnits.map((u) => ({
                          value: u.id,
                          label: u.name,
                        })),
                        {
                          value: 'UNIT_UNIVERSITAS',
                          label: 'UKM / Ormawa / Unit Tingkat Universitas',
                        },
                      ]}
                    />

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:col-span-2">
                      <TextInput
                        id="wizard-email"
                        label="Alamat Email Aktif"
                        type="email"
                        required
                        value={form.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        placeholder="nama@kampus.ac.id"
                        error={stepErrors.email}
                      />

                      <TextInput
                        id="wizard-phoneNumber"
                        label="Nomor Kontak / WhatsApp"
                        type="tel"
                        value={form.phoneNumber}
                        onChange={(e) => updateField('phoneNumber', e.target.value)}
                        placeholder="0812-3456-7890"
                        helperText="Opsional, memudahkan koordinasi teknis lapangan."
                        error={stepErrors.phoneNumber}
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* STEP 3: DETAIL KEGIATAN */}
              {step === 2 ? (
                <div className="space-y-5">
                  <div className="space-y-1">
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="heading-3 text-[var(--text-primary)] focus:outline-none"
                    >
                      Detail Kegiatan dan Preferensi Alternatif
                    </h2>
                    <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                      Jelaskan kebutuhan ruangan dan perlengkapan agar petugas dapat memeriksa kelayakan operasional dengan akurat.
                    </p>
                  </div>

                  <TextInput
                    id="wizard-eventName"
                    label="Nama Kegiatan"
                    required
                    value={form.eventName}
                    onChange={(e) => updateField('eventName', e.target.value)}
                    placeholder="Contoh: Seminar Nasional Keamanan Siber 2026"
                    error={stepErrors.eventName}
                  />

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                      id="wizard-eventCategory"
                      label="Jenis Kegiatan"
                      required
                      value={form.eventCategory}
                      error={stepErrors.eventCategory}
                      onChange={(e) =>
                        updateField('eventCategory', e.target.value as EventCategory)
                      }
                      options={(
                        Object.keys(EVENT_CATEGORY_LABELS) as EventCategory[]
                      ).map((code) => ({
                        value: code,
                        label: EVENT_CATEGORY_LABELS[code],
                      }))}
                    />

                    <NumberInput
                      id="wizard-participantCount"
                      label="Perkiraan Jumlah Peserta"
                      required
                      min={1}
                      max={selectedRoom?.capacity}
                      unit="orang"
                      value={form.participantCount}
                      onChange={(e) =>
                        updateField('participantCount', e.target.value)
                      }
                      helperText={
                        selectedRoom
                          ? `Kapasitas maksimum ruangan: ${formatCapacity(selectedRoom.capacity)}`
                          : undefined
                      }
                      error={stepErrors.participantCount}
                    />
                  </div>

                  <Textarea
                    id="wizard-eventDescription"
                    label="Tujuan dan Deskripsi Kegiatan"
                    required
                    value={form.eventDescription}
                    onChange={(e) =>
                      updateField('eventDescription', e.target.value)
                    }
                    placeholder="Uraikan agenda singkat, sasaran peserta, dan kebutuhan pelaksanaan…"
                    maxLength={2000}
                    showCount
                    error={stepErrors.eventDescription}
                  />

                  {selectedRoom && selectedRoom.amenities.length > 0 ? (
                    <fieldset className="space-y-2 border-0 p-0">
                      <legend className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Perlengkapan Wajib yang Dibutuhkan
                      </legend>
                      <p className="text-[13px] text-[var(--text-secondary)]">
                        Pilih perlengkapan yang wajib tersedia pada ruangan (digunakan juga bila diperlukan alternatif).
                      </p>
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {selectedRoom.amenities.map((amenity) => {
                          const checked = form.requiredAmenities.includes(amenity);
                          return (
                            <Checkbox
                              key={amenity}
                              label={amenity}
                              checked={checked}
                              onCheckedChange={(v) => {
                                const next =
                                  v === true
                                    ? [...form.requiredAmenities, amenity]
                                    : form.requiredAmenities.filter(
                                        (item) => item !== amenity,
                                      );
                                updateField('requiredAmenities', next);
                              }}
                            />
                          );
                        })}
                      </div>
                      {stepErrors.requiredAmenities ? (
                        <p role="alert" className="text-[13px] text-[var(--danger-fg)]">
                          {stepErrors.requiredAmenities}
                        </p>
                      ) : null}
                    </fieldset>
                  ) : null}

                  {/* Optimizer flexibility preferences */}
                  <div className="space-y-4 border-t border-[var(--border-subtle)] bg-[var(--slate-50)] p-4">
                    <div className="space-y-1">
                      <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Preferensi Fleksibilitas (Opsional)
                      </h3>
                      <p className="text-[13px] text-[var(--text-secondary)]">
                        Membantu pengelola menawarkan alternatif bila terjadi bentrok jadwal. Alternatif tidak pernah diterapkan tanpa persetujuan Anda.
                      </p>
                    </div>

                    <Switch
                      label="Bersedia menggeser waktu kegiatan"
                      description="Tentukan rentang jam paling awal dan paling akhir yang masih dapat diterima."
                      checked={form.timeFlexible}
                      onCheckedChange={(v) => updateField('timeFlexible', v)}
                    />

                    {form.timeFlexible ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <TextInput
                          id="wizard-earliestTime"
                          label="Jam Paling Awal (WIB)"
                          type="time"
                          value={form.earliestTime}
                          onChange={(e) =>
                            updateField('earliestTime', e.target.value)
                          }
                        />
                        <TextInput
                          id="wizard-latestTime"
                          label="Jam Paling Akhir (WIB)"
                          type="time"
                          value={form.latestTime}
                          onChange={(e) =>
                            updateField('latestTime', e.target.value)
                          }
                          error={stepErrors.flexibilityTime}
                        />
                      </div>
                    ) : null}

                    <Switch
                      label="Bersedia dipindahkan ke ruangan alternatif"
                      description="Pilih ruangan lain yang masih memenuhi kebutuhan kegiatan Anda."
                      checked={form.roomFlexible}
                      onCheckedChange={(v) => updateField('roomFlexible', v)}
                    />

                    {form.roomFlexible && candidateRoomChoices.length > 0 ? (
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {candidateRoomChoices.map((room) => {
                          const checked = form.candidateRoomIds.includes(room.id);
                          return (
                            <Checkbox
                              key={room.id}
                              label={`${room.name} (${formatCapacity(room.capacity)})`}
                              description={room.building.name}
                              checked={checked}
                              onCheckedChange={(v) => {
                                const next =
                                  v === true
                                    ? [...form.candidateRoomIds, room.id]
                                    : form.candidateRoomIds.filter(
                                        (id) => id !== room.id,
                                      );
                                updateField('candidateRoomIds', next);
                              }}
                            />
                          );
                        })}
                      </div>
                    ) : null}
                  </div>

                  <Textarea
                    id="wizard-notes"
                    label="Catatan Tambahan (Opsional)"
                    value={form.notes}
                    onChange={(e) => updateField('notes', e.target.value)}
                    placeholder="Kebutuhan teknis khusus, akses persiapan, atau informasi tambahan bagi pengelola…"
                    maxLength={1000}
                    showCount
                  />
                </div>
              ) : null}

              {/* STEP 4: DOKUMEN */}
              {step === 3 ? (
                <div className="space-y-5">
                  <div className="space-y-1">
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="heading-3 text-[var(--text-primary)] focus:outline-none"
                    >
                      Unggah Dokumen Persyaratan
                    </h2>
                    <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                      Lampirkan berkas sesuai kebijakan ruangan dalam format PDF (maksimal {maxUploadSizeMb} MB per berkas).
                    </p>
                  </div>

                  <div className="space-y-5">
                    {initialDocSpecs.map((spec) => {
                      const slot = uploadsByKind[spec.kind];
                      const maxMb = Math.max(
                        1,
                        Math.round(spec.max_size_bytes / (1024 * 1024)),
                      );
                      const fileItems: UploadedFileItem[] = slot
                        ? [
                            {
                              id: slot.localId,
                              filename: slot.filename,
                              sizeBytes: slot.sizeBytes,
                              mimeType: slot.mimeType,
                              status: slot.status,
                              progress: slot.progress,
                              errorMessage: slot.errorMessage,
                            },
                          ]
                        : [];

                      return (
                        <div
                          key={spec.kind}
                          id={`wizard-doc_${spec.kind}`}
                          className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4 first:border-t-0 first:pt-0"
                        >
                          <FileUpload
                            label={spec.label}
                            description={spec.description}
                            required={spec.required}
                            accept={spec.allowed_mime_types.join(',')}
                            maxSizeLabel={`Format PDF · Maks. ${maxMb} MB`}
                            files={fileItems}
                            error={stepErrors[`doc_${spec.kind}`]}
                            onFilesSelected={(picked) => {
                              const file = picked[0];
                              if (file) {
                                void uploadForSpec(spec, file).catch(() => {
                                  // Error already reflected inline on the file item
                                });
                              }
                            }}
                            onRetryFile={() => {
                              if (slot?.file) {
                                void uploadForSpec(spec, slot.file).catch(() => {});
                              }
                            }}
                            onRemoveFile={() => {
                              setUploadsByKind((prev) => {
                                const next = { ...prev };
                                delete next[spec.kind];
                                return next;
                              });
                              setIsDirty(true);
                            }}
                          />

                          {slot && slot.status === 'success' && slot.file ? (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <Button
                                variant="secondary"
                                size="sm"
                                leadingIcon={<Eye className="h-4 w-4" />}
                                onClick={() =>
                                  openOverlay('document-viewer', {
                                    mode: 'local-draft',
                                    title: spec.label,
                                    filename: slot.filename,
                                    mimeType: slot.mimeType,
                                    sizeBytes: slot.sizeBytes,
                                    blob: slot.file!,
                                  })
                                }
                              >
                                Pratinjau
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                leadingIcon={<FileText className="h-4 w-4" />}
                                onClick={() =>
                                  openOverlay('file-replace', {
                                    fileLabel: spec.label,
                                    currentFilename: slot.filename,
                                    currentSizeBytes: slot.sizeBytes,
                                    allowedMimeTypes: spec.allowed_mime_types,
                                    maxSizeMb: maxMb,
                                    allowRemove: true,
                                    onReplace: async (nextFile) => {
                                      await uploadForSpec(spec, nextFile);
                                    },
                                    onRemove: () => {
                                      setUploadsByKind((prev) => {
                                        const next = { ...prev };
                                        delete next[spec.kind];
                                        return next;
                                      });
                                    },
                                  })
                                }
                              >
                                Ganti / Hapus Berkas
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* STEP 5: REVIEW & SUBMIT */}
              {step === 4 ? (
                <div className="space-y-5">
                  <div className="space-y-1">
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="heading-3 text-[var(--text-primary)] focus:outline-none"
                    >
                      Tinjau dan Kirim Pengajuan
                    </h2>
                    <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                      Periksa kembali seluruh informasi sebelum mengirimkan pengajuan. Anda dapat kembali ke tahap mana pun untuk mengubah isian.
                    </p>
                  </div>

                  {selectedRoom ? (
                    <AlertBanner
                      tone="info"
                      title={
                        selectedRoom.approval_route === 'PUBLIC_TWO_STAGE'
                          ? 'Alur 2 Tahap: Surat disetujui belum berarti booking terkonfirmasi'
                          : 'Alur 1 Tahap: Pemeriksaan oleh Kemahasiswaan Fakultas'
                      }
                      description={
                        selectedRoom.approval_route === 'PUBLIC_TWO_STAGE'
                          ? 'Pengajuan fasilitas umum diperiksa Ditmawa terlebih dahulu. Setelah surat disetujui, Anda perlu meneruskannya ke pengelola gedung melalui tautan akses privat agar jadwal ruangan dikonfirmasi.'
                          : 'Pengajuan fasilitas fakultas diperiksa langsung oleh Kemahasiswaan Fakultas. Persetujuan surat dan konfirmasi booking diputuskan secara bersamaan.'
                      }
                    />
                  ) : null}

                  <div className="divide-y divide-[var(--border-subtle)]">
                    {/* Review Section 1 */}
                    <div className="pb-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                          Fasilitas & Jadwal WIB
                        </h3>
                        <Button
                          variant="ghost"
                          size="sm"
                          leadingIcon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => navigateStep(0)}
                        >
                          Ubah
                        </Button>
                      </div>
                      <KeyValueList
                        columns={2}
                        items={[
                          {
                            label: 'Ruangan',
                            value: selectedRoom
                              ? `${selectedRoom.name} · ${selectedRoom.building.name}`
                              : '—',
                          },
                          {
                            label: 'Jenis & Jalur',
                            value: selectedRoom
                              ? `${getFacilityTypeLabel(selectedRoom.facility_type)} · ${getApprovalRouteLabel(selectedRoom.approval_route)}`
                              : '—',
                          },
                          {
                            label: 'Jadwal (WIB)',
                            value:
                              startIso && endIso
                                ? formatWibInterval(startIso, endIso)
                                : '—',
                            fullWidth: true,
                          },
                        ]}
                      />
                    </div>

                    {/* Review Section 2 */}
                    <div className="py-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                          Data Pemohon
                        </h3>
                        <Button
                          variant="ghost"
                          size="sm"
                          leadingIcon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => navigateStep(1)}
                        >
                          Ubah
                        </Button>
                      </div>
                      <KeyValueList
                        columns={2}
                        items={[
                          { label: 'Nama Pemohon', value: form.fullName },
                          {
                            label: 'NIM / Identitas',
                            value: form.identityNumber || '—',
                            monospace: Boolean(form.identityNumber),
                          },
                          {
                            label: 'Kategori',
                            value: form.applicantCategory
                              ? APPLICANT_CATEGORY_LABELS[form.applicantCategory]
                              : '—',
                          },
                          {
                            label: 'Organisasi / Unit',
                            value: form.organizationName || '—',
                          },
                          { label: 'Email', value: form.email },
                          { label: 'Nomor Kontak', value: form.phoneNumber || '—' },
                        ]}
                      />
                    </div>

                    {/* Review Section 3 */}
                    <div className="py-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                          Detail Kegiatan
                        </h3>
                        <Button
                          variant="ghost"
                          size="sm"
                          leadingIcon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => navigateStep(2)}
                        >
                          Ubah
                        </Button>
                      </div>
                      <KeyValueList
                        columns={2}
                        items={[
                          { label: 'Nama Kegiatan', value: form.eventName },
                          {
                            label: 'Jenis & Peserta',
                            value: `${form.eventCategory ? EVENT_CATEGORY_LABELS[form.eventCategory] : '—'} · ${formatCapacity(Number(form.participantCount || 0))}`,
                          },
                          {
                            label: 'Tujuan & Deskripsi',
                            value: form.eventDescription,
                            fullWidth: true,
                          },
                          {
                            label: 'Perlengkapan Wajib',
                            value:
                              form.requiredAmenities.length > 0
                                ? form.requiredAmenities.join(', ')
                                : 'Tidak ada persyaratan khusus',
                          },
                          {
                            label: 'Fleksibilitas Alternatif',
                            value: [
                              form.timeFlexible
                                ? `Waktu (${form.earliestTime.replace(':', '.')}–${form.latestTime.replace(':', '.')} WIB)`
                                : null,
                              form.roomFlexible
                                ? `Ruangan (${form.candidateRoomIds.length} kandidat)`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(', ') || 'Jadwal dan ruangan tetap',
                          },
                        ]}
                      />
                    </div>

                    {/* Review Section 4 */}
                    <div className="pt-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                          Dokumen Terlampir ({successfulUploadIds.length} berkas)
                        </h3>
                        <Button
                          variant="ghost"
                          size="sm"
                          leadingIcon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => navigateStep(3)}
                        >
                          Ubah
                        </Button>
                      </div>
                      {successfulUploadIds.length > 0 ? (
                        <ul className="space-y-2">
                          {Object.values(uploadsByKind)
                            .filter((u) => u.status === 'success')
                            .map((u) => (
                              <li
                                key={u.localId}
                                className="flex items-center justify-between gap-3 bg-[var(--slate-50)] px-3 py-2 text-[13px]"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-[var(--text-primary)]">
                                    {u.spec.label}
                                  </p>
                                  <p className="break-words text-[var(--text-secondary)]">
                                    {u.filename} · {formatBytes(u.sizeBytes)}
                                  </p>
                                </div>
                              </li>
                            ))}
                        </ul>
                      ) : (
                        <p className="text-[13px] text-[var(--text-secondary)]">
                          Tidak ada berkas terlampir.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--slate-50)] p-4">
                    <Checkbox
                      id="wizard-consentAccepted"
                      label={
                        <span>
                          Saya menyetujui{' '}
                          <Link
                            href="/privasi"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[var(--link)] underline hover:text-[var(--link-hover)]"
                          >
                            Kebijakan Privasi & Ketentuan Pemrosesan Data
                          </Link>{' '}
                          AlurRuang.
                        </span>
                      }
                      description="Tautan kebijakan privasi dibuka di tab baru agar isian formulir Anda tetap aman."
                      checked={form.consentAccepted}
                      onCheckedChange={(v) =>
                        updateField('consentAccepted', v === true)
                      }
                      error={stepErrors.consentAccepted}
                    />

                    <Checkbox
                      id="wizard-accuracyConfirmed"
                      label="Saya menyatakan seluruh data kegiatan dan dokumen yang dilampirkan benar serta dapat dipertanggungjawabkan."
                      description="Pengiriman pengajuan ini belum menjadi booking resmi sebelum dikonfirmasi pengelola."
                      checked={form.accuracyConfirmed}
                      onCheckedChange={(v) =>
                        updateField('accuracyConfirmed', v === true)
                      }
                      error={stepErrors.accuracyConfirmed}
                    />
                  </div>
                </div>
              ) : null}
            </StepTransition>

            {/* Step footer actions */}
            <div className="mt-6 flex flex-col-reverse gap-3 border-t border-[var(--border-subtle)] pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {step > 0 ? (
                  <Button
                    variant="secondary"
                    leadingIcon={<ArrowLeft className="h-4 w-4" />}
                    onClick={handleBack}
                  >
                    Kembali
                  </Button>
                ) : null}
                <Button variant="ghost" onClick={handleCancelWizard}>
                  Batal
                </Button>
              </div>

              {step < WIZARD_STEPS.length - 1 ? (
                <Button
                  variant="primary"
                  trailingIcon={<ArrowRight className="h-4 w-4" />}
                  disabled={step === 0 && checkingAvailability}
                  onClick={handleNext}
                >
                  Lanjut ke {WIZARD_STEPS[step + 1]?.label}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  leadingIcon={<Send className="h-4 w-4" />}
                  onClick={handleOpenSubmitModal}
                >
                  Kirim Pengajuan
                </Button>
              )}
            </div>
          </Card>
        </div>

        {/* Desktop sticky summary card */}
        <aside className="hidden lg:col-span-4 lg:block">
          <div className="sticky top-[calc(var(--navbar-height)+24px)] space-y-4">
            <Card padding="lg" elevated className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <h2 className="heading-4 text-[var(--text-primary)]">
                  Ringkasan Pengajuan
                </h2>
                {selectedRoom ? (
                  <ToneBadge
                    tone={selectedRoom.facility_type === 'PUBLIC' ? 'info' : 'offer'}
                    icon="Info"
                    label={selectedRoom.facility_type === 'PUBLIC' ? 'Umum' : 'Fakultas'}
                  />
                ) : null}
              </div>

              <div className="space-y-3 text-[13px]">
                <div className="flex items-start gap-2.5">
                  <Building2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-secondary)]">
                      Ruangan & Gedung
                    </p>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {selectedRoom
                        ? `${selectedRoom.name} · ${selectedRoom.building.name}`
                        : 'Belum dipilih'}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <CalendarClock
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-secondary)]">
                      Jadwal (WIB)
                    </p>
                    <p className="tabular font-semibold text-[var(--text-primary)]">
                      {startIso && endIso
                        ? formatWibInterval(startIso, endIso)
                        : 'Belum ditentukan'}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Users
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-secondary)]">
                      Pemohon & Kegiatan
                    </p>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {form.eventName.trim() || 'Belum diisi'}
                    </p>
                    <p className="text-[var(--text-secondary)]">
                      {form.fullName.trim() || 'Nama pemohon belum diisi'}
                      {form.participantCount
                        ? ` · ${formatCapacity(Number(form.participantCount))}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <FileText
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-secondary)]">
                      Dokumen Terunggah
                    </p>
                    <p className="tabular font-semibold text-[var(--text-primary)]">
                      {successfulUploadIds.length} dari {initialDocSpecs.filter((s) => s.required).length} wajib siap
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t border-[var(--border-subtle)] bg-[var(--slate-50)] p-3 text-[12px] leading-[18px] text-[var(--text-secondary)]">
                <div className="flex items-start gap-2">
                  <ShieldCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>
                    Pengajuan baru tidak langsung mengunci slot ruangan hingga konfirmasi booking diterbitkan oleh pengelola.
                  </span>
                </div>
              </div>
            </Card>
          </div>
        </aside>
      </div>
        </>
      )}
      </div>
    </div>
  );
}
