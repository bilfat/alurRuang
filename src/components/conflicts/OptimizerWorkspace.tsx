'use client';

// PRD Ref: L11, F11, M18, M20, M32, M33, B08; Design Ref: §12.4, §12.5, §14.1
// Shared Conflict & Optimizer Workspace for LOGAS/ASUS (L11) and Kemahasiswaan Fakultas (F11).
// - Preserves filtered list return link via sanitized ?from=
// - 3 factual KPI cards (zero fabricated scores)
// - Desktop 7/5 split: overlap timeline + bounded 450ms job polling panel vs actionable list + CTAs
// - Strict LOGAS pre-stage-2 isolation: anonymous aggregate row only, never selectable
// - Honest NO_SOLUTION / FAILED / UNKNOWN / STALE banners without fake progress % or confidence scores
// - Per-request Kirim Penawaran (M18) without auto-ACC / auto-book / Approve All
// - Non-stacking M33 -> M18 and 409 STALE_VERSION -> M20

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CalendarPlus,
  CalendarX2,
  Clock,
  Lock,
  Play,
  RefreshCw,
  School,
  Send,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatCapacity,
  formatWibDateTime,
  formatWibInterval,
  formatWibTime,
} from '@/lib/ui/date-time';
import { sanitizeNextPath } from '@/lib/ui/safe-redirect';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  ConflictBadge,
  DataTable,
  EmptyState,
  ErrorState,
  KPICard,
  SectionCard,
  Skeleton,
  StatusBadge,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type {
  AlternativeOffer,
  Application,
  ConflictGroup,
  OptimizationAssignment,
  OptimizationJob,
  Room,
} from '@/types/domain';
import {
  formatElapsedSeconds,
  getJobStatusPresentation,
  getSolverStatusPresentation,
} from './conflict-helpers';

export interface OptimizerWorkspaceProps {
  roleMode: 'logas' | 'faculty';
  conflictId: string;
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  listPath: string;
  applicationBasePath: string;
  calendarPath: string;
}

const POLL_INTERVAL_MS = 450;
const TIMELINE_START_MIN = 6 * 60; // 06:00 WIB
const TIMELINE_END_MIN = 22 * 60; // 22:00 WIB

function sanitizeReturnPath(rawFrom: string | null, listPath: string): string {
  const sanitized = sanitizeNextPath(rawFrom);
  if (!sanitized) return listPath;
  if (sanitized === listPath || sanitized.startsWith(`${listPath}?`)) {
    return sanitized;
  }
  return listPath;
}

function isTerminalJobStatus(status: OptimizationJob['status']): boolean {
  return (
    status === 'SUCCEEDED' ||
    status === 'NO_SOLUTION' ||
    status === 'FAILED' ||
    status === 'STALE'
  );
}

function isoToTimelinePercent(iso: string): { leftPct: number; widthPct: number } {
  const parts = extractWibDateAndTime(iso);
  if (!parts) return { leftPct: 0, widthPct: 100 };
  const [hh, mm] = parts.time.split(':').map(Number);
  const mins = (hh ?? 0) * 60 + (mm ?? 0);
  const clamped = Math.min(
    TIMELINE_END_MIN,
    Math.max(TIMELINE_START_MIN, mins),
  );
  const span = TIMELINE_END_MIN - TIMELINE_START_MIN;
  return {
    leftPct: ((clamped - TIMELINE_START_MIN) / span) * 100,
    widthPct: 0,
  };
}

function intervalToBarStyle(
  startIso: string,
  endIso: string,
): { left: string; width: string } {
  const s = isoToTimelinePercent(startIso);
  const e = isoToTimelinePercent(endIso);
  const rawWidth = Math.max(4, e.leftPct - s.leftPct);
  const left = Math.min(96, Math.max(0, s.leftPct));
  const width = Math.min(100 - left, rawWidth);
  return {
    left: `${left.toFixed(1)}%`,
    width: `${width.toFixed(1)}%`,
  };
}

export function OptimizerWorkspace({
  roleMode,
  conflictId,
  scopeBuildingId,
  scopeFacultyId,
  listPath,
  applicationBasePath,
  calendarPath,
}: OptimizerWorkspaceProps) {
  const searchParams = useSearchParams();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const backHref = React.useMemo(
    () => sanitizeReturnPath(searchParams.get('from'), listPath),
    [searchParams, listPath],
  );

  const [group, setGroup] = React.useState<ConflictGroup | null>(null);
  const [accessibleRequests, setAccessibleRequests] = React.useState<
    Application[]
  >([]);
  const [jobs, setJobs] = React.useState<OptimizationJob[]>([]);
  const [offers, setOffers] = React.useState<AlternativeOffer[]>([]);
  const [scopedRooms, setScopedRooms] = React.useState<Room[]>([]);

  const [selectedRequestIds, setSelectedRequestIds] = React.useState<string[]>(
    [],
  );
  const [activeJobId, setActiveJobId] = React.useState<string | null>(null);
  const [polledJob, setPolledJob] = React.useState<OptimizationJob | null>(null);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  const [preparingOfferForId, setPreparingOfferForId] = React.useState<
    string | null
  >(null);

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const mountedRef = React.useRef(true);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const loadWorkspace = React.useCallback(async () => {
    setError(null);
    try {
      const [conflictRes, roomRes] = await Promise.all([
        api.admin.getConflict(conflictId),
        api.admin.listRooms({
          building_id: scopeBuildingId || undefined,
          unit_id: scopeFacultyId || undefined,
          status: 'active',
        }),
      ]);

      if (!mountedRef.current) return;

      setGroup(conflictRes.data);
      setAccessibleRequests(conflictRes.accessible_requests);
      setJobs(conflictRes.jobs);
      setOffers(conflictRes.offers);
      setScopedRooms(roomRes.items.filter((r) => r.is_bookable));

      setSelectedRequestIds((prev) => {
        const validIds = conflictRes.accessible_requests.map((r) => r.id);
        if (prev.length === 0) return validIds;
        const kept = prev.filter((id) => validIds.includes(id));
        return kept.length > 0 ? kept : validIds;
      });

      setActiveJobId((prevId) => {
        if (prevId && conflictRes.jobs.some((j) => j.id === prevId)) {
          return prevId;
        }
        return conflictRes.jobs[0]?.id ?? null;
      });
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(
        isApiError(err)
          ? err.message
          : 'Data kelompok konflik tidak dapat dimuat saat ini.',
      );
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [conflictId, scopeBuildingId, scopeFacultyId]);

  React.useEffect(() => {
    setLoading(true);
    setPolledJob(null);
    setActiveJobId(null);
    void loadWorkspace();
  }, [loadWorkspace]);

  React.useEffect(() => {
    if (refreshTick === 0) return;
    void loadWorkspace();
  }, [refreshTick, loadWorkspace]);

  const activeJob = React.useMemo(() => {
    if (polledJob && (!activeJobId || polledJob.id === activeJobId)) {
      const fromList = jobs.find((j) => j.id === polledJob.id);
      if (
        fromList &&
        isTerminalJobStatus(fromList.status) &&
        !isTerminalJobStatus(polledJob.status)
      ) {
        return fromList;
      }
      if (fromList && fromList.status === 'STALE') {
        return fromList;
      }
      return polledJob;
    }
    if (activeJobId) {
      return jobs.find((j) => j.id === activeJobId) ?? jobs[0] ?? null;
    }
    return jobs[0] ?? null;
  }, [polledJob, activeJobId, jobs]);

  const activeJobInFlight = Boolean(
    activeJob && !isTerminalJobStatus(activeJob.status),
  );

  // Bounded 450ms polling lifecycle with strict cleanup on terminal state, unmount, or scope change
  React.useEffect(() => {
    if (!activeJob || isTerminalJobStatus(activeJob.status)) return;

    let cancelled = false;
    let pollTimer: number | null = null;
    const jobIdToPoll = activeJob.id;

    const tickPoll = async () => {
      if (cancelled) return;
      try {
        const latest = await api.admin.getOptimizationJob(jobIdToPoll);
        if (cancelled || !mountedRef.current) return;
        setPolledJob(latest);
        setNowMs(Date.now());

        if (isTerminalJobStatus(latest.status)) {
          void loadWorkspace();
          return;
        }
      } catch {
        if (cancelled) return;
      }

      if (!cancelled) {
        pollTimer = window.setTimeout(tickPoll, POLL_INTERVAL_MS);
      }
    };

    pollTimer = window.setTimeout(tickPoll, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
    };
  }, [activeJob, scopeBuildingId, scopeFacultyId, conflictId, loadWorkspace]);

  // Real elapsed timer update while job is QUEUED / RUNNING
  React.useEffect(() => {
    if (!activeJobInFlight) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 200);
    return () => window.clearInterval(timer);
  }, [activeJobInFlight]);

  const openOffersByAppId = React.useMemo(() => {
    const map = new Map<string, AlternativeOffer>();
    for (const offer of offers) {
      if (offer.status === 'OPEN' && !map.has(offer.application_id)) {
        map.set(offer.application_id, offer);
      }
    }
    return map;
  }, [offers]);

  const outOfActiveScope = React.useMemo(() => {
    if (!group) return false;
    if (
      roleMode === 'logas' &&
      scopeBuildingId &&
      group.building_id !== scopeBuildingId
    ) {
      return true;
    }
    if (
      roleMode === 'faculty' &&
      scopeFacultyId &&
      group.owner_unit_id !== scopeFacultyId
    ) {
      return true;
    }
    return false;
  }, [group, roleMode, scopeBuildingId, scopeFacultyId]);

  const toggleRequestSelection = (appId: string, checked: boolean) => {
    setSelectedRequestIds((prev) => {
      if (checked) return prev.includes(appId) ? prev : [...prev, appId];
      return prev.filter((id) => id !== appId);
    });
  };

  const handleOpenRunOptimizer = () => {
    if (!group) return;
    const selectedApps = accessibleRequests.filter((r) =>
      selectedRequestIds.includes(r.id),
    );
    if (selectedApps.length === 0) return;

    openOverlay('run-optimizer', {
      conflictGroupId: group.id,
      roomName: group.room_name,
      buildingName: group.building_name,
      windowStartIso: group.window_start_iso,
      windowEndIso: group.window_end_iso,
      scopeLabel:
        roleMode === 'faculty'
          ? accessibleRequests[0]?.owner_unit_name || group.building_name
          : group.building_name,
      selectedRequests: selectedApps.map((r) => ({
        id: r.id,
        reference: r.reference,
        eventName: r.event_name,
        participantCount: r.participant_count,
      })),
      preSubmitAggregateCount:
        roleMode === 'logas' ? group.pre_submit_aggregate_count : 0,
      fixedOccupancyCount: group.fixed_occupancy.length,
      candidateRooms: scopedRooms.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        buildingName: r.building_name ?? '',
        capacity: r.capacity,
      })),
      onJobCreated: (job) => {
        setActiveJobId(job.id);
        setPolledJob(job);
        setNowMs(Date.now());
      },
    });
  };

  const handleOpenManualAlternative = (initialRequestId?: string) => {
    if (!group || accessibleRequests.length === 0) return;

    openOverlay('manual-alternative', {
      conflictGroupId: group.id,
      inputVersion: group.version,
      actionableRequests: accessibleRequests.map((r) => {
        const existingOpen = openOffersByAppId.get(r.id);
        const firstOpt = existingOpen?.options[0];
        return {
          id: r.id,
          reference: r.reference,
          eventName: r.event_name,
          roomId: r.room_id,
          roomName: r.room_name,
          buildingName: r.building_name,
          startIso: r.start_iso,
          endIso: r.end_iso,
          participantCount: r.participant_count,
          hasOpenOffer: Boolean(existingOpen),
          openOfferSummary: firstOpt
            ? `${firstOpt.room_name} · ${formatWibInterval(firstOpt.start_iso, firstOpt.end_iso)}`
            : undefined,
        };
      }),
      initialRequestId,
      scopedRooms: scopedRooms.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        buildingName: r.building_name ?? '',
        capacity: r.capacity,
        facilityType: r.facility_type,
      })),
      onOfferSent: async () => {
        await loadWorkspace();
      },
      onStaleConflict: loadWorkspace,
    });
  };

  const handleOpenSendOfferFromAssignment = async (
    assignment: OptimizationAssignment,
  ) => {
    if (!group || !activeJob) return;
    const req = accessibleRequests.find(
      (r) => r.id === assignment.application_id,
    );
    if (!req) return;

    setPreparingOfferForId(assignment.application_id);
    try {
      const preview = await api.admin.validateManualAlternative({
        application_id: assignment.application_id,
        target_room_id: assignment.proposed_room_id,
        target_start_iso: assignment.proposed_start_iso,
        target_end_iso: assignment.proposed_end_iso,
      });

      const existingOpen = openOffersByAppId.get(req.id);
      const firstOpenOpt = existingOpen?.options[0];

      openOverlay('send-offer', {
        applicationId: req.id,
        applicationRef: req.reference,
        eventName: req.event_name,
        participantCount: req.participant_count,
        beforeSummary: {
          roomName: req.room_name,
          buildingName: req.building_name,
          startIso: req.start_iso,
          endIso: req.end_iso,
        },
        draftOptions: [
          {
            id: `opt_${activeJob.id}_${assignment.application_id}`,
            roomId: assignment.proposed_room_id,
            roomName: assignment.proposed_room_name,
            buildingName: assignment.proposed_building_name,
            facilityType: preview.after.facility_type,
            startIso: assignment.proposed_start_iso,
            endIso: assignment.proposed_end_iso,
            approvalImpact: preview.approval_impact,
            approvalImpactSummary: preview.approval_impact_summary,
            documentImpacts: preview.document_impacts.map((d) => ({
              filename: d.filename,
              label: d.label,
              impact: d.impact,
              note: d.note,
            })),
            constraintNotes: assignment.constraint_notes,
            summaryNote:
              assignment.room_changed && assignment.time_changed
                ? 'Alternatif ruangan dan pergeseran jam WIB sesuai batasan.'
                : assignment.room_changed
                  ? 'Pemindahan ke ruangan lain pada waktu yang sama.'
                  : assignment.time_changed
                    ? 'Pergeseran slot waktu WIB pada ruangan yang sama.'
                    : 'Jadwal asal memenuhi batasan tanpa tabrakan tetap.',
          },
        ],
        hasExistingOpenOffer: Boolean(existingOpen),
        existingOpenOfferSummary: firstOpenOpt
          ? `${firstOpenOpt.room_name} · ${formatWibInterval(firstOpenOpt.start_iso, firstOpenOpt.end_iso)}`
          : undefined,
        optimizationJobId: activeJob.id,
        expectedInputVersion: activeJob.input_version,
        onOfferSent: async () => {
          await loadWorkspace();
        },
        onStaleConflict: loadWorkspace,
      });
    } catch (err: unknown) {
      toast({
        tone: 'danger',
        title: 'Gagal menyiapkan draf penawaran',
        message:
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Tidak dapat memvalidasi opsi alternatif saat ini.',
      });
    } finally {
      if (mountedRef.current) setPreparingOfferForId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-w-0 space-y-6" aria-busy="true">
        <Skeleton className="h-9 w-56" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="h-80 w-full lg:col-span-7" />
          <Skeleton className="h-80 w-full lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="min-w-0 space-y-4">
        <Link
          href={backHref}
          className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-medium text-[var(--link)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Daftar Konflik</span>
        </Link>
        <ErrorState
          title="Kelompok konflik tidak dapat dibuka"
          description={error ?? 'Kelompok konflik tidak ditemukan.'}
          onRetry={() => void loadWorkspace()}
        />
      </div>
    );
  }

  if (outOfActiveScope) {
    return (
      <div className="min-w-0 space-y-4">
        <Link
          href={backHref}
          className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-medium text-[var(--link)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Daftar Konflik</span>
        </Link>
        <AlertBanner
          tone="warning"
          title="Konflik berada di luar filter cakupan yang sedang aktif"
          description="Pilih Semua atau ubah cakupan gedung/fakultas di bilah atas untuk meninjau kelompok konflik ini."
          action={
            <Link href={backHref} className="btn btn-secondary">
              Lihat Daftar Sesuai Cakupan
            </Link>
          }
        />
      </div>
    );
  }

  const wibDate = extractWibDateAndTime(group.window_start_iso)?.date ?? '';
  const calendarHref = wibDate
    ? `${calendarPath}?room=${encodeURIComponent(group.room_id)}&date=${encodeURIComponent(wibDate)}`
    : `${calendarPath}?room=${encodeURIComponent(group.room_id)}`;

  const jobStatusPres = activeJob
    ? getJobStatusPresentation(activeJob.status)
    : null;
  const solverStatusPres = activeJob
    ? getSolverStatusPresentation(activeJob.solver_status)
    : null;

  const assignmentColumns: DataTableColumn<OptimizationAssignment>[] = [
    {
      id: 'request',
      header: 'Pengajuan',
      accessor: (row) => (
        <div className="min-w-0 space-y-0.5">
          <Link
            href={`${applicationBasePath}/${row.application_id}`}
            className="mono-ref font-semibold text-[var(--link)] hover:underline"
          >
            {row.application_ref}
          </Link>
          {row.event_name ? (
            <p className="text-[13px] font-medium text-[var(--text-primary)]">
              {row.event_name}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'original',
      header: 'Jadwal Asal',
      accessor: (row) => (
        <div className="min-w-0 space-y-0.5 text-[13px]">
          <p className="font-medium text-[var(--text-primary)]">
            {row.original_room_name}
          </p>
          <p className="tabular text-[var(--text-secondary)]">
            {formatWibInterval(row.original_start_iso, row.original_end_iso)}
          </p>
        </div>
      ),
    },
    {
      id: 'proposed',
      header: 'Usulan Alternatif',
      accessor: (row) => (
        <div className="min-w-0 space-y-0.5 text-[13px]">
          <p className="font-semibold text-[var(--offer-fg)]">
            {row.proposed_room_name}
          </p>
          <p className="text-[12px] text-[var(--text-secondary)]">
            {row.proposed_building_name}
          </p>
          <p className="tabular font-medium text-[var(--text-primary)]">
            {formatWibInterval(row.proposed_start_iso, row.proposed_end_iso)}
          </p>
        </div>
      ),
    },
    {
      id: 'changes',
      header: 'Perubahan',
      accessor: (row) => (
        <div className="flex flex-wrap gap-1.5">
          {row.room_changed ? (
            <ToneBadge tone="offer" icon="Info" label="Pindah ruang" />
          ) : null}
          {row.time_changed ? (
            <ToneBadge tone="info" icon="Clock" label="Geser waktu" />
          ) : null}
          {!row.room_changed && !row.time_changed ? (
            <ToneBadge tone="neutral" icon="Check" label="Slot asal" />
          ) : null}
        </div>
      ),
    },
    {
      id: 'validation',
      header: 'Validasi Batasan',
      accessor: (row) => (
        <div className="min-w-0 space-y-1">
          <ToneBadge tone="success" icon="Check" label="Memenuhi batasan" />
          {row.constraint_notes.length > 0 ? (
            <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
              {row.constraint_notes.join(' · ')}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'action',
      header: 'Aksi',
      align: 'right',
      accessor: (row) => {
        const hasOpen = openOffersByAppId.has(row.application_id);
        return (
          <div className="flex flex-col items-end gap-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={activeJob?.status === 'STALE'}
              pending={preparingOfferForId === row.application_id}
              pendingLabel="Menyiapkan…"
              leadingIcon={<Send className="h-3.5 w-3.5" />}
              onClick={() => void handleOpenSendOfferFromAssignment(row)}
            >
              {hasOpen ? 'Perbarui Penawaran' : 'Kirim Penawaran'}
            </Button>
            {hasOpen ? (
              <span className="text-[11px] font-medium text-[var(--offer-fg)]">
                Ada penawaran aktif
              </span>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="min-w-0 space-y-6">
      {/* Top navigation & context header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-medium text-[var(--link)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Daftar Konflik</span>
          </Link>
          <Breadcrumb
            items={[
              { label: 'Konflik Jadwal', href: backHref },
              { label: group.room_name },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4 md:p-5">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="page-title text-[var(--text-primary)]">
                Konflik Jadwal: {group.room_name}
              </h1>
              <ConflictBadge state={group.conflict_state} />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--slate-50)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                {roleMode === 'faculty' ? (
                  <School className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{group.building_name}</span>
              </span>
              <span className="tabular font-medium text-[var(--text-primary)]">
                {formatWibInterval(
                  group.window_start_iso,
                  group.window_end_iso,
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular">
                Diperbarui {formatWibDateTime(group.updated_at)}
              </span>
            </div>
          </div>

          <Link href={calendarHref} className="btn btn-secondary">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            <span>Lihat di Kalender</span>
          </Link>
        </div>
      </div>

      {/* Top row: 3 factual KPI cards (zero fabricated scores) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KPICard
          label="Permintaan bersaing"
          value={group.total_pending_count}
          caption={
            group.pre_submit_aggregate_count > 0 && roleMode === 'logas'
              ? `Termasuk ${group.pre_submit_aggregate_count} pra-tahap gedung (anonim)`
              : 'Total permintaan aktif pada slot beririsan'
          }
          icon={<CalendarX2 className="h-5 w-5" />}
        />
        <KPICard
          label="Dapat ditindak"
          value={group.actionable_count}
          caption={
            group.actionable_count > 0
              ? 'Pengajuan siap dioptimasi atau diberi penawaran'
              : 'Belum ada pengajuan yang masuk tahap kewenangan ini'
          }
          icon={<SlidersHorizontal className="h-5 w-5" />}
        />
        <KPICard
          label="Slot terkunci"
          value={group.fixed_occupancy.length}
          caption="Booking terkonfirmasi, blokir, atau jadwal eksternal"
          icon={<Lock className="h-5 w-5" />}
        />
      </div>

      {/* Read-only notice when actionable_count === 0 */}
      {group.actionable_count === 0 ? (
        <AlertBanner
          tone="info"
          title="Kelompok konflik ini berstatus hanya baca untuk tahap Anda"
          description={
            roleMode === 'logas' && group.pre_submit_aggregate_count > 0
              ? `Terdapat ${group.pre_submit_aggregate_count} pengajuan tahap surat yang belum diajukan ke pengelola gedung. Demi isolasi kewenangan, rincian pemohon tidak ditampilkan dan belum dapat dioptimasi atau diberi penawaran.`
              : 'Belum ada permintaan aktif yang dapat ditindak pada kelompok konflik ini.'
          }
        />
      ) : null}

      {/* Desktop 7/5 split (sequential on mobile) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 columns: Overlap Timeline + Job Progress Panel */}
        <div className="min-w-0 space-y-6 lg:col-span-7">
          {/* Overlap timeline visualization */}
          <SectionCard
            title="Visualisasi Irisan Jadwal (06.00–22.00 WIB)"
            description="Jadwal tetap (terkonfirmasi, blokir, atau jadwal eksternal) tidak pernah dipindahkan otomatis oleh optimizer."
          >
            <div className="space-y-4">
              {/* Hour axis header */}
              <div className="hidden justify-between border-b border-[var(--border-subtle)] pb-1.5 text-[11px] font-medium text-[var(--text-secondary)] sm:flex">
                <span className="tabular">06.00</span>
                <span className="tabular">10.00</span>
                <span className="tabular">14.00</span>
                <span className="tabular">18.00</span>
                <span className="tabular">22.00 WIB</span>
              </div>

              <div className="space-y-2.5">
                {/* Fixed occupancy bars */}
                {group.fixed_occupancy.map((entry) => {
                  const isConfirmedBooking = entry.source_type === 'REQUEST';
                  const barStyle = intervalToBarStyle(
                    entry.start_iso,
                    entry.end_iso,
                  );
                  return (
                    <div
                      key={entry.id}
                      className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {isConfirmedBooking
                            ? `Terpesan tetap${entry.application_ref ? ` · ${entry.application_ref}` : ''}`
                            : entry.source_type === 'BLOCK'
                              ? 'Blokir ruangan tetap'
                              : 'Jadwal eksternal tetap'}
                        </span>
                        <span className="tabular text-[var(--text-secondary)]">
                          {formatWibTime(entry.start_iso)}–
                          {formatWibTime(entry.end_iso)} WIB
                        </span>
                      </div>
                      <div className="relative h-7 w-full overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface)] ring-1 ring-[var(--border-subtle)]">
                        <div
                          style={barStyle}
                          className={[
                            'absolute top-1 bottom-1 flex items-center truncate rounded-[var(--radius-xs)] px-2 text-[11px] font-semibold',
                            isConfirmedBooking
                              ? 'border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-fg)]'
                              : 'slot-unavailable-pattern',
                          ].join(' ')}
                        >
                          <span className="truncate">
                            {entry.title_internal ||
                              entry.title_public ||
                              entry.reason_internal ||
                              'Slot terkunci'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Competing actionable pending demands (amber dashed) */}
                {accessibleRequests.map((req) => {
                  const barStyle = intervalToBarStyle(
                    req.start_iso,
                    req.end_iso,
                  );
                  return (
                    <div
                      key={req.id}
                      className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <div className="min-w-0">
                          <span className="mono-ref font-semibold text-[var(--text-primary)]">
                            {req.reference}
                          </span>
                          <span className="mx-1.5 text-[var(--text-muted)]">
                            ·
                          </span>
                          <span className="font-medium text-[var(--text-primary)]">
                            {req.event_name}
                          </span>
                        </div>
                        <span className="tabular shrink-0 text-[var(--text-secondary)]">
                          {formatWibTime(req.start_iso)}–
                          {formatWibTime(req.end_iso)} WIB ·{' '}
                          {formatCapacity(req.participant_count)}
                        </span>
                      </div>
                      <div className="relative h-7 w-full overflow-hidden rounded-[var(--radius-sm)] bg-[var(--slate-50)] ring-1 ring-[var(--border-subtle)]">
                        <div
                          style={barStyle}
                          className="absolute top-1 bottom-1 flex items-center truncate rounded-[var(--radius-xs)] border border-dashed border-[var(--warning-border)] bg-[var(--warning-bg)] px-2 text-[11px] font-semibold text-[var(--warning-fg)]"
                        >
                          <span className="truncate">
                            Menunggu · {req.reference}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* LOGAS pre-stage-2 strictly anonymous aggregate bar */}
                {roleMode === 'logas' &&
                group.pre_submit_aggregate_count > 0 ? (
                  <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Permintaan Pra-Tahap Gedung (Agregat Anonim)
                        </span>
                      </span>
                      <span className="tabular font-semibold text-[var(--text-primary)]">
                        {group.pre_submit_aggregate_count} pengajuan
                      </span>
                    </div>
                    <div className="relative h-7 w-full overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface)] ring-1 ring-[var(--border-subtle)]">
                      <div
                        style={intervalToBarStyle(
                          group.window_start_iso,
                          group.window_end_iso,
                        )}
                        className="absolute top-1 bottom-1 flex items-center truncate rounded-[var(--radius-xs)] border border-dashed border-[var(--neutral-border)] bg-[var(--neutral-bg)] px-2 text-[11px] font-semibold text-[var(--neutral-fg)]"
                      >
                        <span className="truncate">
                          {group.pre_submit_aggregate_count} pengajuan tahap
                          surat (anonim)
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-4 border-t border-[var(--border-subtle)] pt-3 text-[12px] text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-3 w-4 rounded-[2px] border border-[var(--success-border)] bg-[var(--success-bg)]"
                    aria-hidden="true"
                  />
                  <span>Booking terkonfirmasi (tetap)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="slot-unavailable-pattern inline-block h-3 w-4 rounded-[2px]"
                    aria-hidden="true"
                  />
                  <span>Blokir / Jadwal eksternal (tetap)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-3 w-4 rounded-[2px] border border-dashed border-[var(--warning-border)] bg-[var(--warning-bg)]"
                    aria-hidden="true"
                  />
                  <span>Permintaan bersaing (menunggu)</span>
                </span>
              </div>
            </div>
          </SectionCard>

          {/* Job Progress Panel */}
          <SectionCard
            title="Status Proses Pencarian Alternatif"
            description="Alternatif dihitung secara otomatis oleh algoritme pencarian lokal berdasarkan kapasitas, perlengkapan wajib, rentang waktu WIB, dan tingkat konflik."
            action={
              activeJob && jobs.length > 1 ? (
                <span className="tabular text-[12px] font-medium text-[var(--text-secondary)]">
                  {jobs.length} riwayat proses
                </span>
              ) : undefined
            }
          >
            {!activeJob ? (
              <EmptyState
                icon={<SlidersHorizontal className="h-6 w-6" />}
                title="Belum ada proses optimasi dijalankan"
                description={
                  group.actionable_count > 0
                    ? 'Pilih pengajuan yang ingin dioptimasi pada panel Permintaan Bersaing & Aksi, lalu jalankan optimasi untuk menyusun rancangan penawaran.'
                    : 'Optimasi akan tersedia setelah terdapat pengajuan yang masuk dalam tahap kewenangan Anda.'
                }
              />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {jobStatusPres ? (
                      <ToneBadge
                        tone={jobStatusPres.tone}
                        icon={jobStatusPres.icon}
                        label={jobStatusPres.label}
                      />
                    ) : null}
                    {solverStatusPres ? (
                      <ToneBadge
                        tone={solverStatusPres.tone}
                        icon={solverStatusPres.icon}
                        label={solverStatusPres.label}
                      />
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 text-[13px]">
                    <Clock
                      className="h-4 w-4 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <span className="text-[var(--text-secondary)]">
                      Waktu proses:
                    </span>
                    <span className="tabular font-semibold text-[var(--text-primary)]">
                      {formatElapsedSeconds(
                        activeJob.created_at,
                        activeJob.completed_at,
                        nowMs,
                      )}
                    </span>
                  </div>
                </div>

                {activeJobInFlight ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-[var(--radius-md)] border border-[var(--info-border)]/30 bg-[var(--info-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--info-fg)]"
                  >
                    {activeJob.status === 'QUEUED'
                      ? 'Menyiapkan antrean evaluasi jadwal…'
                      : 'Algoritme pencarian lokal sedang mengevaluasi kombinasi ruangan dan slot waktu 30 menit WIB…'}
                  </div>
                ) : null}

                <div className="space-y-1.5 text-[13px] leading-[20px] text-[var(--text-secondary)]">
                  <p className="m-0">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Kebijakan objektif:
                    </span>{' '}
                    {activeJob.policy_summary}
                  </p>
                  <p className="tabular m-0">
                    Dijalankan oleh {activeJob.created_by_label} · Versi input v
                    {activeJob.input_version} ·{' '}
                    {formatWibDateTime(activeJob.created_at)}
                  </p>
                </div>

                {activeJob.warnings.length > 0 ? (
                  <div className="space-y-1.5">
                    {activeJob.warnings.map((warn, idx) => (
                      <AlertBanner
                        key={idx}
                        tone="warning"
                        title="Catatan proses optimasi"
                        description={warn}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </SectionCard>
        </div>

        {/* Right 5 columns: Actionable Requests Selection + Triggers */}
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <SectionCard
            title="Permintaan Bersaing & Aksi"
            description="Pilih pengajuan yang akan disertakan dalam optimasi jadwal atau siapkan alternatif manual secara langsung."
            action={
              accessibleRequests.length > 0 ? (
                <span className="tabular text-[12px] font-semibold text-[var(--text-secondary)]">
                  {selectedRequestIds.length} dari {accessibleRequests.length}{' '}
                  dipilih
                </span>
              ) : undefined
            }
          >
            <div className="space-y-4">
              {accessibleRequests.length === 0 ? (
                <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                  Tidak ada pengajuan yang dapat ditindak pada kelompok konflik
                  ini.
                </p>
              ) : (
                <div className="space-y-3">
                  {accessibleRequests.map((req) => {
                    const isChecked = selectedRequestIds.includes(req.id);
                    const openOffer = openOffersByAppId.get(req.id);
                    const flexParts: string[] = [];
                    if (req.flexibility.room_flexible) {
                      flexParts.push(
                        req.flexibility.candidate_room_ids.length > 0
                          ? `Fleksibel ruang (${req.flexibility.candidate_room_ids.length} kandidat)`
                          : 'Fleksibel ruang (dalam cakupan)',
                      );
                    } else {
                      flexParts.push('Ruang terkunci');
                    }
                    if (req.flexibility.time_flexible) {
                      flexParts.push('Fleksibel waktu');
                    } else {
                      flexParts.push('Waktu terkunci');
                    }

                    return (
                      <div
                        key={req.id}
                        className={[
                          'rounded-[var(--radius-md)] border p-3 transition-colors',
                          isChecked
                            ? 'border-[var(--primary)]/40 bg-[var(--surface-selected)]/40'
                            : 'border-[var(--border-subtle)] bg-[var(--surface)]',
                        ].join(' ')}
                      >
                        <Checkbox
                          label={
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="mono-ref font-semibold text-[var(--text-primary)]">
                                {req.reference}
                              </span>
                              <span className="font-semibold text-[var(--text-primary)]">
                                {req.event_name}
                              </span>
                            </span>
                          }
                          checked={isChecked}
                          onCheckedChange={(val) =>
                            toggleRequestSelection(req.id, val === true)
                          }
                        />

                        <div className="mt-1 space-y-2 pl-8 text-[13px]">
                          <p className="text-[var(--text-secondary)]">
                            {req.applicant.organization_name ||
                              req.applicant.full_name}{' '}
                            ·{' '}
                            <span className="tabular font-medium text-[var(--text-primary)]">
                              {formatCapacity(req.participant_count)}
                            </span>
                          </p>
                          <p className="tabular text-[12px] text-[var(--text-secondary)]">
                            {formatWibInterval(req.start_iso, req.end_iso)}
                          </p>
                          <p className="text-[12px] text-[var(--text-secondary)]">
                            Batasan: {flexParts.join(' · ')}
                            {req.required_amenities.length > 0
                              ? ` · Wajib: ${req.required_amenities.join(', ')}`
                              : ''}
                          </p>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              kind="letter"
                              value={req.letter_status}
                            />
                            <StatusBadge
                              kind="booking"
                              value={req.booking_status}
                            />
                            {openOffer ? (
                              <ToneBadge
                                tone="offer"
                                icon="CalendarPlus"
                                label="Penawaran aktif"
                              />
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            <Link
                              href={`${applicationBasePath}/${req.id}`}
                              className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-[var(--link)] hover:underline md:min-h-[36px]"
                            >
                              Lihat detail pengajuan
                            </Link>
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenManualAlternative(req.id)
                              }
                              className="inline-flex min-h-[44px] cursor-pointer items-center text-[13px] font-medium text-[var(--offer-fg)] hover:underline md:min-h-[36px]"
                            >
                              Buat alternatif manual
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* LOGAS pre-stage-2 strictly non-selectable aggregate row */}
              {roleMode === 'logas' && group.pre_submit_aggregate_count > 0 ? (
                <div
                  data-testid="anonymous-prestage2-row"
                  className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5"
                >
                  <div className="flex items-start gap-2.5">
                    <Lock
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                          Permintaan Pra-Tahap Gedung (Agregat Anonim)
                        </p>
                        <ToneBadge
                          tone="neutral"
                          icon="Info"
                          label={`${group.pre_submit_aggregate_count} pengajuan`}
                        />
                      </div>
                      <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
                        Pengajuan tahap surat yang belum diajukan ke pengelola
                        gedung hanya dihitung sebagai agregat anonim. Tidak
                        dapat dipilih untuk optimasi maupun dikirimkan penawaran
                        personal.
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Workspace triggers */}
              <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-4 sm:flex-row">
                <Button
                  variant="primary"
                  fullWidth
                  leadingIcon={<Play className="h-4 w-4" />}
                  disabled={
                    group.actionable_count === 0 ||
                    selectedRequestIds.length === 0 ||
                    activeJobInFlight
                  }
                  onClick={handleOpenRunOptimizer}
                >
                  Jalankan Optimasi
                </Button>
                <Button
                  variant="secondary"
                  fullWidth
                  leadingIcon={<CalendarPlus className="h-4 w-4" />}
                  disabled={group.actionable_count === 0}
                  onClick={() => handleOpenManualAlternative()}
                >
                  Alternatif Manual
                </Button>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>

      {/* Results & Unallocated Section */}
      {activeJob && isTerminalJobStatus(activeJob.status) ? (
        <div className="space-y-6">
          {activeJob.status === 'STALE' ? (
            <AlertBanner
              tone="warning"
              title="Hasil optimasi tidak lagi mutakhir"
              description="Data konflik, jadwal tetap, atau status pengajuan berubah sejak proses optimasi ini dijalankan. Jalankan ulang optimasi pada versi terbaru sebelum mengirim penawaran."
              action={
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<RefreshCw className="h-4 w-4" />}
                    onClick={() => void loadWorkspace()}
                  >
                    Muat Data Terbaru
                  </Button>
                  {group.actionable_count > 0 ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleOpenRunOptimizer}
                    >
                      Jalankan Optimasi Ulang
                    </Button>
                  ) : null}
                </div>
              }
            />
          ) : null}

          {activeJob.status === 'NO_SOLUTION' ||
          activeJob.status === 'FAILED' ? (
            <AlertBanner
              tone={activeJob.status === 'FAILED' ? 'danger' : 'warning'}
              title={
                activeJob.status === 'FAILED'
                  ? 'Proses optimasi gagal diselesaikan'
                  : activeJob.solver_status === 'UNKNOWN'
                    ? 'Status solusi tidak pasti (batas pencarian tercapai)'
                    : 'Belum ditemukan solusi yang memenuhi seluruh batasan saat ini'
              }
              description={
                activeJob.status === 'FAILED'
                  ? 'Terjadi kendala internal saat memproses optimasi. Tidak ada skor atau solusi yang direkomendasikan. Silakan gunakan alternatif manual atau coba jalankan ulang.'
                  : activeJob.solver_status === 'UNKNOWN'
                    ? 'Pencarian solver berhenti sebelum membuktikan solusi optimal maupun ketidaklayakan penuh. Ini bukan bukti bahwa jadwal mustahil; Anda dapat mencoba alternatif manual atau meminta pemohon memperbarui preferensi fleksibilitas.'
                    : 'Berdasarkan batasan keras kapasitas, fasilitas wajib, jam operasional, fleksibilitas, dan jadwal tetap saat ini, belum ada kombinasi alokasi yang layak. Gunakan alternatif manual atau minta pemohon menyesuaikan preferensi jadwal/ruangan.'
              }
              action={
                <div className="flex flex-wrap gap-2">
                  {group.actionable_count > 0 ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<CalendarPlus className="h-4 w-4" />}
                        onClick={() => handleOpenManualAlternative()}
                      >
                        Alternatif Manual
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        leadingIcon={<RefreshCw className="h-4 w-4" />}
                        onClick={handleOpenRunOptimizer}
                      >
                        Jalankan Ulang
                      </Button>
                    </>
                  ) : null}
                </div>
              }
            />
          ) : null}

          {/* Allocation results */}
          {activeJob.result_assignments.length > 0 ? (
            <SectionCard
              title="Rekomendasi Alokasi Alternatif"
              description="Rancangan berikut memenuhi batasan keras dan tidak bertabrakan dengan slot terkunci. Kirim penawaran secara individual per pengajuan — tidak ada persetujuan atau konfirmasi otomatis."
            >
              <DataTable
                caption="Tabel hasil rekomendasi alokasi optimasi"
                columns={assignmentColumns}
                rows={activeJob.result_assignments}
                getRowId={(row) => row.application_id}
                renderMobileCard={(row) => {
                  const hasOpen = openOffersByAppId.has(row.application_id);
                  return (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`${applicationBasePath}/${row.application_id}`}
                            className="mono-ref font-semibold text-[var(--link)] hover:underline"
                          >
                            {row.application_ref}
                          </Link>
                          {row.event_name ? (
                            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                              {row.event_name}
                            </p>
                          ) : null}
                        </div>
                        <ToneBadge
                          tone="success"
                          icon="Check"
                          label="Memenuhi batasan"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3 text-[13px]">
                        <div>
                          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            Jadwal Asal
                          </p>
                          <p className="font-medium text-[var(--text-primary)]">
                            {row.original_room_name}
                          </p>
                          <p className="tabular text-[var(--text-secondary)]">
                            {formatWibInterval(
                              row.original_start_iso,
                              row.original_end_iso,
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 text-[var(--offer-fg)]">
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="text-[11px] font-semibold">
                            Usulan Alternatif
                          </span>
                        </div>
                        <div>
                          <p className="font-semibold text-[var(--offer-fg)]">
                            {row.proposed_room_name} ·{' '}
                            {row.proposed_building_name}
                          </p>
                          <p className="tabular font-medium text-[var(--text-primary)]">
                            {formatWibInterval(
                              row.proposed_start_iso,
                              row.proposed_end_iso,
                            )}
                          </p>
                        </div>
                      </div>

                      {row.constraint_notes.length > 0 ? (
                        <p className="text-[12px] text-[var(--text-secondary)]">
                          {row.constraint_notes.join(' · ')}
                        </p>
                      ) : null}

                      <Button
                        variant="secondary"
                        fullWidth
                        disabled={activeJob.status === 'STALE'}
                        pending={preparingOfferForId === row.application_id}
                        pendingLabel="Menyiapkan…"
                        leadingIcon={<Send className="h-4 w-4" />}
                        onClick={() =>
                          void handleOpenSendOfferFromAssignment(row)
                        }
                      >
                        {hasOpen ? 'Perbarui Penawaran' : 'Kirim Penawaran'}
                      </Button>
                    </div>
                  );
                }}
              />
            </SectionCard>
          ) : null}

          {/* Unallocated requests panel */}
          {activeJob.unallocated.length > 0 ? (
            <SectionCard
              title="Permintaan Belum Teralokasi"
              description="Pengajuan berikut tidak memperoleh kandidat otomatis berdasarkan batasan saat ini. Anda dapat menyusun alternatif manual atau meminta pemohon menyesuaikan preferensi."
            >
              <div className="space-y-3">
                {activeJob.unallocated.map((item) => (
                  <div
                    key={item.application_id}
                    className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--warning-border)]/35 bg-[var(--warning-bg)]/45 p-4 sm:flex-row sm:items-start"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <TriangleAlert
                          className="h-4 w-4 shrink-0 text-[var(--warning-fg)]"
                          aria-hidden="true"
                        />
                        <Link
                          href={`${applicationBasePath}/${item.application_id}`}
                          className="mono-ref font-semibold text-[var(--link)] hover:underline"
                        >
                          {item.application_ref}
                        </Link>
                        {item.event_name ? (
                          <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                            {item.event_name}
                          </span>
                        ) : null}
                      </div>
                      <ul className="m-0 list-disc space-y-1 pl-5 text-[13px] leading-[20px] text-[var(--text-primary)]">
                        {item.reasons.map((reason, rIdx) => (
                          <li key={rIdx}>{reason}</li>
                        ))}
                      </ul>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<CalendarPlus className="h-4 w-4" />}
                      onClick={() =>
                        handleOpenManualAlternative(item.application_id)
                      }
                    >
                      Alternatif Manual
                    </Button>
                  </div>
                ))}
              </div>
            </SectionCard>
          ) : null}
        </div>
      ) : null}

      {/* Offer History Section */}
      <SectionCard
        title="Riwayat Penawaran Alternatif"
        description="Daftar penawaran alternatif yang telah dikirim untuk pengajuan pada kelompok konflik ini beserta batas waktu WIB-nya."
      >
        {offers.length === 0 ? (
          <EmptyState
            icon={<CalendarPlus className="h-6 w-6" />}
            title="Belum ada penawaran alternatif dikirim"
            description="Setelah optimasi atau validasi manual menghasilkan kandidat yang layak, penawaran yang dikirim akan tercatat di sini."
          />
        ) : (
          <div className="space-y-3">
            {offers.map((offer) => (
              <Card
                key={offer.id}
                padding="sm"
                className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge kind="offer" value={offer.status} />
                    <Link
                      href={`${applicationBasePath}/${offer.application_id}`}
                      className="mono-ref font-semibold text-[var(--link)] hover:underline"
                    >
                      {offer.application_ref}
                    </Link>
                    <span className="tabular text-[12px] text-[var(--text-secondary)]">
                      Berlaku s.d. {formatWibDateTime(offer.expires_at)}
                    </span>
                  </div>

                  <ul className="m-0 list-disc space-y-1 pl-5 text-[13px] text-[var(--text-primary)]">
                    {offer.options.map((opt) => (
                      <li key={opt.id}>
                        <span className="font-medium">{opt.room_name}</span> (
                        {opt.building_name}) ·{' '}
                        <span className="tabular">
                          {formatWibInterval(opt.start_iso, opt.end_iso)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {offer.note_public ? (
                    <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                      Pesan: {offer.note_public}
                    </p>
                  ) : null}
                </div>

                <div className="shrink-0 text-[12px] text-[var(--text-secondary)] sm:text-right">
                  <p className="m-0 font-medium text-[var(--text-primary)]">
                    {offer.created_by_label}
                  </p>
                  <p className="tabular m-0">
                    Dikirim {formatWibDateTime(offer.created_at)}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
