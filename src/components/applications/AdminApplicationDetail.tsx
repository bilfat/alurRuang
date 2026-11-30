'use client';

// PRD Ref: D03, L03, F03, M01, M08, M09, M10, M20, M38, T45; Design Ref: §8.2, §9, §12.3–12.5
// Shared admin application review & decision workspace reused across Ditmawa (D03),
// LOGAS/ASUS (L03), and Kemahasiswaan Fakultas (F03).
// - Strictly renders decision buttons from server allowed_actions
// - Separates Surat (Info Blue when APPROVED) and Booking (Success Green ONLY when CONFIRMED)
// - Preserves filtered list return URL via sanitized ?from= query param
// - Chronologically sorts immutable Timeline with both public and internal notes

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Ban,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  FileCheck,
  FilePenLine,
  KeyRound,
  Lock,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatCapacity,
  formatWibDateTime,
  formatWibInterval,
  intervalsOverlap,
} from '@/lib/ui/date-time';
import { sanitizeNextPath } from '@/lib/ui/safe-redirect';
import { PanelPresence } from '@/components/motion/content-transition';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Button,
  Card,
  Checkbox,
  ConflictBadge,
  DocumentCard,
  EmptyState,
  ErrorState,
  KeyValueList,
  SectionCard,
  Skeleton,
  StatusBadge,
  Tabs,
  Timeline,
  ToneBadge,
  type TimelineItem,
} from '@/components/ui';
import type {
  Application,
  ApplicationDocument,
  CalendarEntry,
  RoomPolicy,
} from '@/types/domain';
import type { AdminPendingCalendarItem } from '@/components/calendar/CalendarWorkspace';
import {
  APPLICANT_CATEGORY_LABELS,
  EVENT_CATEGORY_LABELS,
  getApprovalRouteLabel,
  getFacilityTypeLabel,
  getRevisionFieldLabel,
} from './applicant-helpers';
import type { AdminWorkspaceRoleMode } from './AdminInboxTable';

export interface AdminApplicationDetailProps {
  roleMode: AdminWorkspaceRoleMode;
  applicationId: string;
  listPath: string;
  calendarPath: string;
  conflictPath?: string;
  /** Role-specific modal hooks for Tasks 7–8 (LOGAS/ASUS & Kemahasiswaan Fakultas). */
  onConfirmBooking?: (
    application: Application,
    reload: () => Promise<void>,
  ) => void;
  onApproveFacultyAtomic?: (
    application: Application,
    reload: () => Promise<void>,
  ) => void;
  onDecideCancellation?: (
    application: Application,
    reload: () => Promise<void>,
  ) => void;
  onCancelOperational?: (
    application: Application,
    reload: () => Promise<void>,
  ) => void;
  onCreateOffer?: (
    application: Application,
    reload: () => Promise<void>,
  ) => void;
  onOpenConflict?: (application: Application) => void;
}

type DetailTabKey = 'ringkasan' | 'dokumen' | 'kalender' | 'riwayat';

function sanitizeReturnListPath(
  rawFrom: string | null,
  listPath: string,
): string {
  const sanitized = sanitizeNextPath(rawFrom);
  if (!sanitized) return listPath;
  if (sanitized === listPath || sanitized.startsWith(`${listPath}?`)) {
    return sanitized;
  }
  return listPath;
}

function getReviewChecklistItems(roleMode: AdminWorkspaceRoleMode) {
  if (roleMode === 'ditmawa') {
    return [
      {
        id: 'identitas',
        label: 'Identitas pemohon, organisasi, dan kontak telah terverifikasi',
      },
      {
        id: 'surat',
        label: 'Surat permohonan dan proposal kegiatan lengkap serta terbaca jelas',
      },
      {
        id: 'kesesuaian',
        label: 'Tujuan, jadwal, dan jumlah peserta sesuai ketentuan kemahasiswaan',
      },
    ];
  }
  if (roleMode === 'logas') {
    return [
      {
        id: 'acc_surat',
        label: 'Persetujuan surat Ditmawa pada revisi aktif telah diverifikasi',
      },
      {
        id: 'kapasitas',
        label: 'Kapasitas ruangan, fasilitas wajib, dan kelengkapan operasional terpenuhi',
      },
      {
        id: 'slot_bebas',
        label: 'Slot waktu WIB bebas bentrok dengan booking tetap atau blokir ruangan',
      },
    ];
  }
  return [
    {
      id: 'administrasi',
      label: 'Kelengkapan surat permohonan dan identitas pemohon fakultas sesuai',
    },
    {
      id: 'operasional',
      label: 'Kapasitas, fasilitas, dan aturan ruangan fakultas terpenuhi',
    },
    {
      id: 'jadwal',
      label: 'Slot waktu WIB tersedia tanpa bentrok jadwal tetap',
    },
  ];
}

function buildAdminTimeline(app: Application): TimelineItem[] {
  const entries: Array<{
    sortMs: number;
    tieOrder: number;
    item: TimelineItem;
  }> = [];

  const toMs = (iso: string) => {
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : 0;
  };

  entries.push({
    sortMs: toMs(app.created_at),
    tieOrder: 0,
    item: {
      id: `created-${app.id}`,
      title: 'Pengajuan diterima sistem',
      timestamp: formatWibDateTime(app.created_at),
      actor: `${app.applicant.full_name}${app.applicant.organization_name ? ` (${app.applicant.organization_name})` : ''}`,
      description: `Referensi ${app.reference} · ${app.room_name} (${formatWibInterval(app.start_iso, app.end_iso)}).`,
      state: 'completed',
    },
  });

  for (const rev of app.revisions ?? []) {
    if (rev.revision_number <= 1) continue;
    entries.push({
      sortMs: toMs(rev.created_at),
      tieOrder: 1,
      item: {
        id: `rev-${rev.id}`,
        title: `Revisi #${rev.revision_number} dikirim pemohon`,
        timestamp: formatWibDateTime(rev.created_at),
        actor: app.applicant.full_name,
        description: (
          <div className="space-y-1">
            <p className="m-0">
              {rev.change_summary ||
                rev.recovery_reason ||
                `Pembaruan jadwal atau detail pengajuan pada ${rev.room_name} (${formatWibInterval(rev.start_iso, rev.end_iso)}).`}
            </p>
          </div>
        ),
        state: 'completed',
      },
    });
  }

  for (const dec of app.decisions ?? []) {
    let title = 'Keputusan petugas';
    let state: TimelineItem['state'] = 'completed';

    if (dec.stage === 'LETTER' && dec.result === 'APPROVED') {
      title = 'Surat disetujui Ditmawa';
    } else if (dec.stage === 'LETTER' && dec.result === 'REVISION_REQUIRED') {
      title = 'Ditmawa meminta revisi surat';
      state = 'error';
    } else if (dec.stage === 'LETTER' && dec.result === 'REJECTED') {
      title = 'Surat ditolak Ditmawa';
      state = 'error';
    } else if (dec.stage === 'BOOKING' && dec.result === 'CONFIRMED') {
      title = 'Booking dikonfirmasi pengelola gedung';
    } else if (dec.stage === 'BOOKING' && dec.result === 'REVISION_REQUIRED') {
      title = 'Pengelola gedung meminta revisi operasional';
      state = 'error';
    } else if (dec.stage === 'BOOKING' && dec.result === 'REJECTED') {
      title = 'Peminjaman ditolak pengelola gedung';
      state = 'error';
    } else if (
      dec.stage === 'FACULTY_ATOMIC' &&
      (dec.result === 'CONFIRMED' || dec.result === 'APPROVED_AND_CONFIRMED')
    ) {
      title = 'Surat disetujui & booking dikonfirmasi Fakultas';
    } else if (
      dec.stage === 'FACULTY_ATOMIC' &&
      dec.result === 'REVISION_REQUIRED'
    ) {
      title = 'Fakultas meminta revisi pengajuan';
      state = 'error';
    } else if (dec.stage === 'FACULTY_ATOMIC' && dec.result === 'REJECTED') {
      title = 'Pengajuan ditolak Fakultas';
      state = 'error';
    } else if (dec.stage === 'CANCELLATION') {
      if (dec.result === 'CANCELLATION_REQUESTED') {
        title = 'Pemohon mengajukan pembatalan booking';
        state = 'active';
      } else if (dec.result === 'CANCELLED' || dec.result === 'APPROVED') {
        title = 'Booking / pengajuan dibatalkan';
      } else if (dec.result === 'DENIED') {
        title = 'Permintaan pembatalan ditolak pengelola';
      }
    } else if (dec.stage === 'RECOVERY') {
      title = 'Pemulihan jadwal / ruangan diterapkan';
    }

    entries.push({
      sortMs: toMs(dec.timestamp),
      tieOrder: 2,
      item: {
        id: `dec-${dec.id}`,
        title,
        timestamp: formatWibDateTime(dec.timestamp),
        actor: dec.actor_label,
        description: (
          <div className="space-y-2">
            {dec.reason_public ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-[13px]">
                <p className="m-0 text-[12px] font-semibold text-[var(--text-secondary)]">
                  Catatan Publik (terlihat pemohon)
                </p>
                <p className="mt-0.5 mb-0 text-[var(--text-primary)]">
                  {dec.reason_public}
                </p>
              </div>
            ) : null}

            {dec.reason_internal ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--info-border)]/35 bg-[var(--info-bg)] px-3 py-2 text-[13px]">
                <p className="m-0 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--info-fg)]">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Catatan Internal (khusus petugas)</span>
                </p>
                <p className="mt-0.5 mb-0 text-[var(--text-primary)]">
                  {dec.reason_internal}
                </p>
              </div>
            ) : null}

            {dec.requested_revision_fields &&
            dec.requested_revision_fields.length > 0 ? (
              <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                Bagian diminta revisi:{' '}
                {dec.requested_revision_fields
                  .map((f) => getRevisionFieldLabel(f))
                  .join(', ')}
              </p>
            ) : null}
          </div>
        ),
        state,
      },
    });
  }

  if (app.submitted_to_building_at) {
    entries.push({
      sortMs: toMs(app.submitted_to_building_at),
      tieOrder: 3,
      item: {
        id: `submit-bld-${app.id}`,
        title: 'Diteruskan ke pengelola gedung',
        timestamp: formatWibDateTime(app.submitted_to_building_at),
        actor: app.applicant.full_name,
        description: `Pengajuan diteruskan ke ${app.owner_unit_name} untuk pemeriksaan operasional.`,
        state: 'completed',
      },
    });
  }

  entries.sort((a, b) =>
    a.sortMs !== b.sortMs ? a.sortMs - b.sortMs : a.tieOrder - b.tieOrder,
  );

  return entries.map((e) => e.item);
}

export function AdminApplicationDetail({
  roleMode,
  applicationId,
  listPath,
  calendarPath,
  conflictPath,
  onConfirmBooking,
  onApproveFacultyAtomic,
  onDecideCancellation,
  onCancelOperational,
  onCreateOffer,
  onOpenConflict,
}: AdminApplicationDetailProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { activeOverlay, openOverlay } = useOverlay();
  const { toast } = useToast();

  const backHref = React.useMemo(
    () => sanitizeReturnListPath(searchParams.get('from'), listPath),
    [searchParams, listPath],
  );

  const [application, setApplication] = React.useState<Application | null>(null);
  const [roomPolicy, setRoomPolicy] = React.useState<RoomPolicy | null>(null);
  const [dayEntries, setDayEntries] = React.useState<CalendarEntry[]>([]);
  const [dayPending, setDayPending] = React.useState<
    AdminPendingCalendarItem[]
  >([]);
  const [calendarLoading, setCalendarLoading] = React.useState(false);

  const [loading, setLoading] = React.useState(true);
  const [notFoundState, setNotFoundState] = React.useState(false);
  const [forbiddenState, setForbiddenState] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const [activeTab, setActiveTab] = React.useState<DetailTabKey>('ringkasan');
  const [downloadPendingId, setDownloadPendingId] = React.useState<
    string | null
  >(null);
  const [localChecklist, setLocalChecklist] = React.useState<
    Record<string, boolean>
  >({});

  const activeOverlayRef = React.useRef(activeOverlay);
  React.useEffect(() => {
    activeOverlayRef.current = activeOverlay;
  }, [activeOverlay]);

  const loadApplication = React.useCallback(async () => {
    setErrorMessage(null);
    setNotFoundState(false);
    setForbiddenState(false);

    try {
      const res = await api.admin.getApplication(applicationId);
      setApplication(res.data);

      // Load room policy for M08 proof requirement & operational reference
      api.admin
        .getRoomPolicy(res.data.room_id)
        .then((policyRes) => setRoomPolicy(policyRes.data))
        .catch(() => {
          setRoomPolicy(null);
        });

      // Load same-day calendar context for Kalender & Konflik tab
      const dayYmd = extractWibDateAndTime(res.data.start_iso)?.date;
      if (dayYmd) {
        setCalendarLoading(true);
        api.admin
          .getCalendar({
            date_from: `${dayYmd}T00:00:00+07:00`,
            date_to: `${dayYmd}T23:59:59+07:00`,
            room_id: res.data.room_id,
            include_pending: true,
          })
          .then((cal) => {
            setDayEntries(cal.entries);
            setDayPending(cal.pending_items);
          })
          .catch(() => {
            setDayEntries([]);
            setDayPending([]);
          })
          .finally(() => setCalendarLoading(false));
      }
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 403) {
        setForbiddenState(true);
        setApplication(null);
        router.replace('/403');
        return;
      }
      if (isApiError(err) && err.status === 404) {
        setNotFoundState(true);
        setApplication(null);
        return;
      }
      setErrorMessage(
        isApiError(err)
          ? err.message
          : 'Detail pengajuan tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, [applicationId, router]);

  React.useEffect(() => {
    setLoading(true);
    void loadApplication();
  }, [loadApplication]);

  // Keep detail reactive to background updates when no decision modal is actively open
  React.useEffect(() => {
    return subscribeDb(() => {
      if (!activeOverlayRef.current) {
        void loadApplication();
      }
    });
  }, [loadApplication]);

  const checklistItems = React.useMemo(
    () => getReviewChecklistItems(roleMode),
    [roleMode],
  );

  const timelineItems = React.useMemo(
    () => (application ? buildAdminTimeline(application) : []),
    [application],
  );

  const handlePreviewDoc = (doc: ApplicationDocument) => {
    openOverlay('document-viewer', {
      mode: 'private-document',
      documentId: doc.id,
      title: doc.label,
      documentType: doc.kind,
      version: doc.version,
      filename: doc.filename,
    });
  };

  const handleDownloadDoc = async (doc: ApplicationDocument) => {
    setDownloadPendingId(doc.id);
    try {
      const grant = await api.documents.requestAccess(doc.id);
      const link = document.createElement('a');
      link.href = grant.blob_url;
      link.download = grant.filename;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast({
        tone: 'success',
        title: 'Unduhan dimulai',
        message: `${grant.filename} siap diunduh.`,
      });
    } catch (err: unknown) {
      toast({
        tone: 'danger',
        title: 'Gagal mengunduh dokumen',
        message: isApiError(err)
          ? err.message
          : 'Dokumen tidak dapat diakses saat ini.',
      });
    } finally {
      setDownloadPendingId(null);
    }
  };

  if (forbiddenState) {
    return (
      <div className="py-12 text-center text-[14px] text-[var(--text-secondary)]">
        Mengalihkan ke halaman batas akses…
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-w-0 space-y-5" aria-busy="true">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-28 w-full" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
          <div className="space-y-4 lg:col-span-4">
            <Skeleton className="h-56 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (notFoundState) {
    return (
      <div className="space-y-4">
        <Link
          href={backHref}
          className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-medium text-[var(--primary)] no-underline hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Daftar Pengajuan</span>
        </Link>
        <EmptyState
          title="Pengajuan tidak ditemukan atau di luar cakupan"
          description="Pengajuan yang Anda cari tidak tersedia, sudah dipindahkan ke unit lain, atau tidak berada dalam kewenangan akun Anda."
          action={
            <Link
              href={listPath}
              className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px] no-underline"
            >
              Kembali ke Daftar
            </Link>
          }
        />
      </div>
    );
  }

  if (errorMessage || !application) {
    return (
      <div className="space-y-4">
        <Link
          href={backHref}
          className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-medium text-[var(--primary)] no-underline hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Daftar Pengajuan</span>
        </Link>
        <ErrorState
          description={errorMessage ?? 'Detail pengajuan gagal dimuat.'}
          onRetry={() => void loadApplication()}
        />
      </div>
    );
  }

  const app = application;
  const actions = app.allowed_actions ?? [];

  const canApproveLetter = actions.includes('APPROVE_LETTER');
  const canConfirmBooking = actions.includes('CONFIRM_BOOKING');
  const canApproveFaculty = actions.includes('APPROVE_FACULTY_ATOMIC');
  const canRequestRevision =
    actions.includes('REQUEST_LETTER_REVISION') ||
    actions.includes('REQUEST_BOOKING_REVISION') ||
    actions.includes('REQUEST_FACULTY_REVISION');
  const canReject =
    actions.includes('REJECT_LETTER') ||
    actions.includes('REJECT_BOOKING') ||
    actions.includes('REJECT_FACULTY');
  const canDecideCancellation =
    actions.includes('APPROVE_CANCELLATION') ||
    actions.includes('DENY_CANCELLATION');
  const canCancelOperational = actions.includes('CANCEL_OPERATIONAL');
  const canCreateOffer = actions.includes('CREATE_OFFER') && Boolean(onCreateOffer);
  const canReissueGuestAccess = actions.includes('REISSUE_GUEST_ACCESS');

  const hasPrimaryDecision =
    canApproveLetter ||
    (canConfirmBooking && Boolean(onConfirmBooking)) ||
    (canApproveFaculty && Boolean(onApproveFacultyAtomic)) ||
    canRequestRevision ||
    canReject ||
    (canDecideCancellation && Boolean(onDecideCancellation)) ||
    (canCancelOperational && Boolean(onCancelOperational));

  const openApproveLetterModal = () => {
    openOverlay('approve-letter', {
      applicationId: app.id,
      reference: app.reference,
      eventName: app.event_name,
      roomName: app.room_name,
      buildingName: app.building_name,
      startIso: app.start_iso,
      endIso: app.end_iso,
      version: app.version,
      requiresProofUpload: Boolean(roomPolicy?.requires_ditmawa_proof_on_acc),
      onApproved: () => {
        void loadApplication();
      },
      onStaleConflict: loadApplication,
    });
  };

  const openRequestRevisionModal = (initialSelectedFields?: string[]) => {
    openOverlay('request-revision', {
      applicationId: app.id,
      reference: app.reference,
      eventName: app.event_name,
      roleMode,
      version: app.version,
      initialSelectedFields,
      onSubmitted: () => {
        void loadApplication();
      },
      onStaleConflict: loadApplication,
    });
  };

  const openRejectModal = () => {
    openOverlay('reject-application', {
      applicationId: app.id,
      reference: app.reference,
      eventName: app.event_name,
      roomName: app.room_name,
      startIso: app.start_iso,
      endIso: app.end_iso,
      roleMode,
      version: app.version,
      onRejected: () => {
        void loadApplication();
      },
      onStaleConflict: loadApplication,
    });
  };

  const openReissueAccessModal = () => {
    openOverlay('reissue-guest-access', {
      applicationId: app.id,
      reference: app.reference,
      eventName: app.event_name,
      applicantName: app.applicant.full_name,
      version: app.version,
      onReissued: () => {
        void loadApplication();
      },
      onStaleConflict: loadApplication,
    });
  };

  const activeDocs = (app.documents ?? []).filter((d) => d.is_active);
  const historicalDocs = (app.documents ?? []).filter((d) => !d.is_active);

  const wibDate = extractWibDateAndTime(app.start_iso)?.date ?? '';
  const calendarContextHref = `${calendarPath}?room=${encodeURIComponent(app.room_id)}${wibDate ? `&date=${encodeURIComponent(wibDate)}&view=day` : ''}`;

  const overlappingFixed = dayEntries.filter(
    (entry) =>
      entry.application_id !== app.id &&
      intervalsOverlap(
        app.start_iso,
        app.end_iso,
        entry.start_iso,
        entry.end_iso,
        roomPolicy?.buffer_minutes ?? 0,
      ),
  );

  const overlappingPending = dayPending.filter(
    (item) =>
      item.application_id !== app.id &&
      intervalsOverlap(
        app.start_iso,
        app.end_iso,
        item.start_iso,
        item.end_iso,
        roomPolicy?.buffer_minutes ?? 0,
      ),
  );

  const isDitmawaSlotUnavailable =
    roleMode === 'ditmawa' &&
    app.conflict_state === 'SLOT_UNAVAILABLE' &&
    app.request_lifecycle === 'ACTIVE' &&
    app.letter_status === 'PENDING_REVIEW';

  return (
    <div
      className={[
        'min-w-0 space-y-6',
        hasPrimaryDecision ? 'pb-24 lg:pb-0' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Back navigation preserving ?from= filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] px-1 text-[14px] font-medium text-[var(--primary)] no-underline hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Daftar Pengajuan</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)]">
          <span className="tabular rounded-full bg-[var(--slate-100)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
            Revisi #{app.active_revision_number}
          </span>
          <span className="tabular rounded-full bg-[var(--slate-100)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            Versi v{app.version}
          </span>
        </div>
      </div>

      {/* Application header */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono-ref text-[13px] font-semibold text-[var(--primary)]">
                {app.reference}
              </span>
              <span className="text-[12px] text-[var(--text-secondary)]">
                · {getFacilityTypeLabel(app.facility_type)}
              </span>
            </div>
            <h1 className="heading-2 break-words text-[var(--text-primary)]">
              {app.event_name}
            </h1>
            <p className="text-[14px] text-[var(--text-secondary)]">
              {app.room_name} · {app.building_name} ·{' '}
              <span className="tabular font-medium text-[var(--text-primary)]">
                {formatWibInterval(app.start_iso, app.end_iso)}
              </span>
            </p>
          </div>
        </div>

        {/* Separate status badges — Surat vs Booking NEVER merged */}
        <div
          className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5"
          aria-label="Ringkasan status pengajuan"
        >
          <StatusBadge
            kind="letter"
            value={app.letter_status}
            prefixLabel="Surat"
          />
          <StatusBadge
            kind="booking"
            value={app.booking_status}
            prefixLabel="Booking"
          />
          <ConflictBadge state={app.conflict_state} />
          {app.cancellation_status !== 'NONE' ? (
            <StatusBadge
              kind="cancellation"
              value={app.cancellation_status}
            />
          ) : null}
          {app.request_lifecycle === 'CLOSED' ? (
            <StatusBadge kind="lifecycle" value={app.request_lifecycle} />
          ) : null}
        </div>
      </Card>

      {/* Ditmawa SLOT_UNAVAILABLE warning directing admin to request schedule revision */}
      {isDitmawaSlotUnavailable ? (
        <AlertBanner
          tone="danger"
          title="Slot ruangan asal sudah tidak tersedia"
          description="Jadwal yang diminta sudah terisi jadwal tetap atau blokir ruangan. Persetujuan surat dinonaktifkan agar tidak menerbitkan ACC untuk jadwal yang bentrok — arahkan pemohon memperbarui jadwal melalui Minta Revisi Jadwal."
          action={
            canRequestRevision ? (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<FilePenLine className="h-4 w-4" />}
                onClick={() => openRequestRevisionModal(['schedule'])}
              >
                Minta Revisi Jadwal
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {/* Main 8/4 desktop grid, stacked mobile */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left 8 columns: 4 structured tabs */}
        <div className="min-w-0 space-y-5 lg:col-span-8">
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as DetailTabKey)}
            ariaLabel="Bagian detail pengajuan"
            items={[
              { value: 'ringkasan', label: 'Ringkasan' },
              {
                value: 'dokumen',
                label: 'Dokumen',
                count: (app.documents ?? []).length,
              },
              { value: 'kalender', label: 'Kalender & Konflik' },
              {
                value: 'riwayat',
                label: 'Riwayat',
                count: timelineItems.length,
              },
            ]}
          />

          <PanelPresence panelKey={activeTab}>
            {activeTab === 'ringkasan' ? (
              <div className="space-y-5">
                <SectionCard
                  title="Data Pemohon & Organisasi"
                  description="Informasi kontak dan kategori pemohon yang mengajukan kegiatan."
                >
                  <KeyValueList
                    columns={2}
                    items={[
                      { label: 'Nama Pemohon', value: app.applicant.full_name },
                      {
                        label: 'Nomor Identitas',
                        value: app.applicant.identity_number,
                        monospace: true,
                      },
                      {
                        label: 'Kategori Pemohon',
                        value:
                          APPLICANT_CATEGORY_LABELS[app.applicant.category] ??
                          app.applicant.category,
                      },
                      {
                        label: 'Organisasi / Unit',
                        value: app.applicant.organization_name,
                      },
                      { label: 'Email', value: app.applicant.email },
                      {
                        label: 'Nomor Kontak',
                        value: app.applicant.phone_number,
                      },
                    ]}
                  />
                </SectionCard>

                <SectionCard
                  title="Rincian Kegiatan & Kebutuhan"
                  description="Deskripsi kegiatan, estimasi peserta, dan kelengkapan ruangan yang dibutuhkan."
                >
                  <KeyValueList
                    columns={2}
                    items={[
                      { label: 'Nama Kegiatan', value: app.event_name },
                      {
                        label: 'Kategori Kegiatan',
                        value:
                          EVENT_CATEGORY_LABELS[app.event_category] ??
                          app.event_category,
                      },
                      {
                        label: 'Jumlah Peserta',
                        value: formatCapacity(app.participant_count),
                      },
                      {
                        label: 'Jalur Persetujuan',
                        value: getApprovalRouteLabel(app.approval_route),
                      },
                      {
                        label: 'Fasilitas Wajib',
                        value:
                          app.required_amenities.length > 0
                            ? app.required_amenities.join(', ')
                            : 'Tidak ada kebutuhan khusus',
                        fullWidth: true,
                      },
                      {
                        label: 'Deskripsi Kegiatan',
                        value: app.event_description,
                        fullWidth: true,
                      },
                      ...(app.notes
                        ? [
                            {
                              label: 'Catatan Pemohon',
                              value: app.notes,
                              fullWidth: true,
                            },
                          ]
                        : []),
                    ]}
                  />
                </SectionCard>

                <SectionCard
                  title="Preferensi Fleksibilitas & Linimasa Tahap"
                  description="Preferensi waktu/ruangan cadangan serta catatan waktu pemrosesan (WIB)."
                >
                  <KeyValueList
                    columns={2}
                    items={[
                      {
                        label: 'Fleksibilitas Waktu',
                        value: app.flexibility.time_flexible
                          ? 'Bersedia dijadwalkan ulang'
                          : 'Jadwal tetap (tidak fleksibel)',
                      },
                      {
                        label: 'Rentang Alternatif (WIB)',
                        value:
                          app.flexibility.time_flexible &&
                          app.flexibility.earliest_start_iso &&
                          app.flexibility.latest_end_iso
                            ? formatWibInterval(
                                app.flexibility.earliest_start_iso,
                                app.flexibility.latest_end_iso,
                              )
                            : '—',
                      },
                      {
                        label: 'Fleksibilitas Ruangan',
                        value: app.flexibility.room_flexible
                          ? `Bersedia pindah ruangan (${app.flexibility.candidate_room_ids.length} kandidat)`
                          : 'Ruangan tetap',
                      },
                      {
                        label: 'Unit Pengelola Fasilitas',
                        value: app.owner_unit_name,
                      },
                      {
                        label: 'Waktu Diajukan',
                        value: formatWibDateTime(app.created_at),
                      },
                      {
                        label: 'Terakhir Diperbarui',
                        value: formatWibDateTime(app.updated_at),
                      },
                      {
                        label: 'Diteruskan ke Gedung',
                        value: app.submitted_to_building_at
                          ? formatWibDateTime(app.submitted_to_building_at)
                          : 'Belum diteruskan',
                      },
                      {
                        label: 'Waktu Konfirmasi Booking',
                        value: app.confirmed_at
                          ? formatWibDateTime(app.confirmed_at)
                          : 'Belum dikonfirmasi',
                      },
                    ]}
                  />
                </SectionCard>
              </div>
            ) : null}

            {activeTab === 'dokumen' ? (
              <div className="space-y-5">
                <SectionCard
                  title="Dokumen Aktif"
                  description="Pratinjau dan unduh berkas melalui jalur akses resmi yang terotorisasi."
                >
                  {activeDocs.length === 0 ? (
                    <EmptyState
                      title="Belum ada dokumen aktif"
                      description="Tidak ada dokumen aktif yang terlampir pada revisi ini."
                      className="border-0"
                    />
                  ) : (
                    <div className="space-y-3">
                      {activeDocs.map((doc) => (
                        <DocumentCard
                          key={doc.id}
                          document={doc}
                          onPreview={handlePreviewDoc}
                          onDownload={handleDownloadDoc}
                          downloadPending={downloadPendingId === doc.id}
                        />
                      ))}
                    </div>
                  )}
                </SectionCard>

                {historicalDocs.length > 0 ? (
                  <SectionCard
                    title="Dokumen Versi Historis"
                    description="Arsip dokumen dari revisi sebelumnya tetap tersimpan untuk jejak pemeriksaan."
                  >
                    <div className="space-y-3">
                      {historicalDocs.map((doc) => (
                        <DocumentCard
                          key={doc.id}
                          document={doc}
                          historical
                          onPreview={handlePreviewDoc}
                          onDownload={handleDownloadDoc}
                          downloadPending={downloadPendingId === doc.id}
                        />
                      ))}
                    </div>
                  </SectionCard>
                ) : null}
              </div>
            ) : null}

            {activeTab === 'kalender' ? (
              <div className="space-y-5">
                <SectionCard
                  title="Status Ketersediaan & Konflik Slot"
                  description={`Evaluasi ruangan ${app.room_name} pada ${formatWibInterval(app.start_iso, app.end_iso)}.`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={calendarContextHref}
                        className="btn btn-secondary min-h-[44px] px-3 py-1.5 text-[13px] no-underline md:min-h-[40px]"
                      >
                        <CalendarDays className="h-4 w-4" aria-hidden="true" />
                        <span>Buka Kalender</span>
                      </Link>
                      {roleMode !== 'ditmawa' &&
                      app.conflict_state !== 'NONE' &&
                      (conflictPath || onOpenConflict) ? (
                        onOpenConflict ? (
                          <Button
                            variant="primary"
                            size="sm"
                            leadingIcon={<TriangleAlert className="h-4 w-4" />}
                            onClick={() => onOpenConflict(app)}
                          >
                            Buka Workspace Konflik
                          </Button>
                        ) : conflictPath ? (
                          <Link
                            href={`${conflictPath}?room=${encodeURIComponent(app.room_id)}`}
                            className="btn btn-primary min-h-[44px] px-3 py-1.5 text-[13px] no-underline md:min-h-[40px]"
                          >
                            <TriangleAlert
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            <span>Buka Workspace Konflik</span>
                          </Link>
                        ) : null
                      ) : null}
                    </div>
                  }
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <ConflictBadge state={app.conflict_state} showWhenNone />
                      {roomPolicy && roomPolicy.buffer_minutes > 0 ? (
                        <ToneBadge
                          tone="neutral"
                          icon="Clock"
                          label={`Jeda ruangan ${roomPolicy.buffer_minutes} menit`}
                        />
                      ) : null}
                    </div>

                    {calendarLoading ? (
                      <div className="space-y-2.5">
                        <Skeleton className="h-14 w-full" />
                        <Skeleton className="h-14 w-full" />
                      </div>
                    ) : (
                      <>
                        {overlappingFixed.length > 0 ? (
                          <div className="space-y-2">
                            <p className="text-[13px] font-semibold text-[var(--danger-fg)]">
                              Bentrok Jadwal Tetap ({overlappingFixed.length})
                            </p>
                            <ul className="m-0 list-none space-y-2 p-0">
                              {overlappingFixed.map((entry) => (
                                <li
                                  key={entry.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--danger-border)]/40 bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px]"
                                >
                                  <div className="min-w-0">
                                    <p className="m-0 font-semibold text-[var(--text-primary)]">
                                      {entry.title_internal ||
                                        entry.title_public ||
                                        'Jadwal tetap'}
                                    </p>
                                    <p className="tabular m-0 text-[var(--text-secondary)]">
                                      {formatWibInterval(
                                        entry.start_iso,
                                        entry.end_iso,
                                      )}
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
                                          : 'Booking Terkonfirmasi'
                                    }
                                  />
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : (
                          <AlertBanner
                            tone="success"
                            title="Tidak ada bentrok jadwal tetap"
                            description="Belum ada booking terkonfirmasi, jadwal eksternal, atau blokir ruangan yang beririsan dengan slot ini."
                          />
                        )}

                        {overlappingPending.length > 0 ? (
                          <div className="space-y-2">
                            <p className="text-[13px] font-semibold text-[var(--warning-fg)]">
                              Permintaan Menunggu yang Beririsan (
                              {overlappingPending.length})
                            </p>
                            <ul className="m-0 list-none space-y-2 p-0">
                              {overlappingPending.map((item) => (
                                <li
                                  key={item.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--warning-border)]/40 bg-[var(--warning-bg)] px-3.5 py-2.5 text-[13px]"
                                >
                                  <div className="min-w-0">
                                    <p className="m-0 font-semibold text-[var(--text-primary)]">
                                      {item.anonymous_only
                                        ? `Ada ${item.pending_count} pengajuan tahap surat (anonim)`
                                        : `${item.application_ref ?? ''} · ${item.event_name ?? 'Pengajuan menunggu'}`}
                                    </p>
                                    <p className="tabular m-0 text-[var(--text-secondary)]">
                                      {formatWibInterval(
                                        item.start_iso,
                                        item.end_iso,
                                      )}
                                    </p>
                                  </div>
                                  {!item.anonymous_only &&
                                  item.application_id ? (
                                    <Link
                                      href={`${listPath}/${item.application_id}`}
                                      className="inline-flex min-h-[44px] items-center gap-1 px-1 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[36px]"
                                    >
                                      <span>Lihat</span>
                                      <ExternalLink
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                    </Link>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                </SectionCard>
              </div>
            ) : null}

            {activeTab === 'riwayat' ? (
              <SectionCard
                title="Riwayat Keputusan & Revisi"
                description="Catatan kronologis permanen mencakup revisi pemohon, catatan publik, dan catatan internal petugas. Waktu pengajuan bukan aturan otomatis siapa cepat pasti mendapat ruangan."
              >
                <Timeline
                  items={timelineItems}
                  ariaLabel="Riwayat keputusan dan revisi pengajuan"
                />
              </SectionCard>
            ) : null}
          </PanelPresence>
        </div>

        {/* Right 4 columns: Review checklist + server-driven decision card */}
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-[calc(var(--topbar-height)+24px)] lg:col-span-4">
          <SectionCard
            title="Panel Keputusan Petugas"
            description="Aksi yang tampil mengikuti status terbaru dan kewenangan akun Anda."
          >
            <div className="space-y-3">
              {/* Role-specific status hint when letter already approved for Ditmawa */}
              {roleMode === 'ditmawa' &&
              app.letter_status === 'APPROVED' &&
              app.booking_status === 'NOT_SUBMITTED' ? (
                <AlertBanner
                  tone="info"
                  title="Surat sudah disahkan DKKA/Ditmawa"
                  description="Surat telah disahkan. Alokasi ruangan belum dikonfirmasi oleh ASUS. Menunggu pemohon mengajukan ke pengelola gedung."
                />
              ) : null}

              {roleMode === 'ditmawa' &&
              app.letter_status === 'PENDING_REVIEW' ? (
                <AlertBanner
                  tone="info"
                  title="Kewenangan DKKA/Ditmawa: Pengesahan Surat"
                  description="Pengesahan surat memverifikasi administrasi kegiatan dan tidak menjamin ataupun mengunci slot ruangan di ASUS."
                />
              ) : null}

              {roleMode === 'ditmawa' &&
              app.letter_status === 'APPROVED' &&
              app.booking_status !== 'NOT_SUBMITTED' ? (
                <AlertBanner
                  tone="neutral"
                  title="Sudah masuk tahap gedung"
                  description="Pengajuan telah diteruskan ke pengelola gedung. Halaman ini bersifat hanya baca untuk Ditmawa."
                />
              ) : null}

              {app.request_lifecycle === 'CLOSED' ? (
                <AlertBanner
                  tone="neutral"
                  title="Pengajuan telah ditutup"
                  description="Tidak ada keputusan lanjutan yang dapat dilakukan karena pengajuan sudah berstatus ditutup."
                />
              ) : null}

              {/* Decision buttons strictly driven by server allowed_actions */}
              <div className="space-y-2.5">
                {canApproveLetter ? (
                  <Button
                    variant="primary"
                    fullWidth
                    leadingIcon={<FileCheck className="h-4 w-4" />}
                    onClick={openApproveLetterModal}
                  >
                    Setujui Surat
                  </Button>
                ) : null}

                {canConfirmBooking && onConfirmBooking ? (
                  <Button
                    variant="primary"
                    fullWidth
                    leadingIcon={<CalendarCheck className="h-4 w-4" />}
                    onClick={() => onConfirmBooking(app, loadApplication)}
                  >
                    Konfirmasi Booking
                  </Button>
                ) : null}

                {canApproveFaculty && onApproveFacultyAtomic ? (
                  <Button
                    variant="primary"
                    fullWidth
                    leadingIcon={<CheckCircle2 className="h-4 w-4" />}
                    onClick={() => onApproveFacultyAtomic(app, loadApplication)}
                  >
                    Setujui &amp; Konfirmasi Booking
                  </Button>
                ) : null}

                {canRequestRevision ? (
                  <Button
                    variant="secondary"
                    fullWidth
                    leadingIcon={<FilePenLine className="h-4 w-4" />}
                    onClick={() =>
                      openRequestRevisionModal(
                        isDitmawaSlotUnavailable ? ['schedule'] : undefined,
                      )
                    }
                  >
                    {isDitmawaSlotUnavailable
                      ? 'Minta Revisi Jadwal'
                      : 'Minta Revisi'}
                  </Button>
                ) : null}

                {canCreateOffer ? (
                  <Button
                    variant="secondary"
                    fullWidth
                    leadingIcon={<CalendarPlus className="h-4 w-4" />}
                    onClick={() => onCreateOffer?.(app, loadApplication)}
                  >
                    Tawarkan Alternatif
                  </Button>
                ) : null}

                {canDecideCancellation && onDecideCancellation ? (
                  <Button
                    variant="primary"
                    fullWidth
                    leadingIcon={<Ban className="h-4 w-4" />}
                    onClick={() => onDecideCancellation(app, loadApplication)}
                  >
                    Putuskan Pembatalan
                  </Button>
                ) : null}

                {canReject ? (
                  <Button
                    variant="danger"
                    fullWidth
                    leadingIcon={<XCircle className="h-4 w-4" />}
                    onClick={openRejectModal}
                  >
                    Tolak Pengajuan
                  </Button>
                ) : null}

                {canCancelOperational && onCancelOperational ? (
                  <Button
                    variant="danger"
                    fullWidth
                    leadingIcon={<Ban className="h-4 w-4" />}
                    onClick={() => onCancelOperational(app, loadApplication)}
                  >
                    Batalkan Booking Operasional
                  </Button>
                ) : null}
              </div>

              {canReissueGuestAccess ? (
                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <Button
                    variant="ghost"
                    fullWidth
                    leadingIcon={<KeyRound className="h-4 w-4" />}
                    onClick={openReissueAccessModal}
                  >
                    Terbitkan Ulang Kode Akses
                  </Button>
                </div>
              ) : null}
            </div>
          </SectionCard>

          {/* Local review checklist helper */}
          {hasPrimaryDecision ? (
            <SectionCard
              title="Daftar Periksa Peninjauan"
              description="Panduan pemeriksaan sebelum menetapkan keputusan akhir."
            >
              <div className="divide-y divide-[var(--border-subtle)]">
                {checklistItems.map((item) => (
                  <Checkbox
                    key={item.id}
                    label={item.label}
                    checked={Boolean(localChecklist[item.id])}
                    onCheckedChange={(val) =>
                      setLocalChecklist((prev) => ({
                        ...prev,
                        [item.id]: val === true,
                      }))
                    }
                  />
                ))}
              </div>
            </SectionCard>
          ) : null}
        </aside>
      </div>

      {/* Mobile sticky action bar (<1024px) */}
      {hasPrimaryDecision ? (
        <div
          data-testid="mobile-sticky-action-bar"
          className="fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-[var(--border-subtle)] bg-[var(--surface)]/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[var(--shadow-2)] backdrop-blur-sm lg:hidden"
        >
          <div className="mx-auto flex max-w-[640px] flex-wrap items-center gap-2">
            {canApproveLetter ? (
              <Button
                variant="primary"
                className="flex-1"
                onClick={openApproveLetterModal}
              >
                Setujui Surat
              </Button>
            ) : null}
            {canConfirmBooking && onConfirmBooking ? (
              <Button
                variant="primary"
                className="flex-1"
                onClick={() => onConfirmBooking(app, loadApplication)}
              >
                Konfirmasi Booking
              </Button>
            ) : null}
            {canApproveFaculty && onApproveFacultyAtomic ? (
              <Button
                variant="primary"
                className="flex-1"
                onClick={() => onApproveFacultyAtomic(app, loadApplication)}
              >
                Setujui &amp; Konfirmasi
              </Button>
            ) : null}
            {canRequestRevision ? (
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() =>
                  openRequestRevisionModal(
                    isDitmawaSlotUnavailable ? ['schedule'] : undefined,
                  )
                }
              >
                Minta Revisi
              </Button>
            ) : null}
            {canDecideCancellation && onDecideCancellation ? (
              <Button
                variant="primary"
                className="flex-1"
                leadingIcon={<Ban className="h-4 w-4" />}
                onClick={() => onDecideCancellation(app, loadApplication)}
              >
                Putuskan Pembatalan
              </Button>
            ) : null}
            {canReject ? (
              <Button
                variant="danger"
                onClick={openRejectModal}
              >
                Tolak
              </Button>
            ) : null}
            {canCancelOperational && onCancelOperational ? (
              <Button
                variant="danger"
                className="flex-1"
                leadingIcon={<Ban className="h-4 w-4" />}
                onClick={() => onCancelOperational(app, loadApplication)}
              >
                Batalkan Booking Operasional
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
