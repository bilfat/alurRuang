'use client';

// PRD Ref: L01, M16; Design Ref: §4.2, §8.2, §8.3, §12.4
// Dashboard Overview LOGAS/ASUS: active building scope header, 5 KPI cards,
// actionable stage-2 bookings table -> L03, today's schedule -> L04,
// strictly anonymous pre-stage-2 demand aggregate panel (ZERO applicant/event PII),
// and onboarding card with "Tambah Gedung Pertama" CTA if unassigned with create permission.

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
  Building2,
  CalendarCheck,
  CalendarDays,
  Clock,
  FilePenLine,
  Lock,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { api, isApiError, type AdminOverviewStats } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatWibDate,
  formatWibDateTime,
  formatWibInterval,
  isPastEndTime,
} from '@/lib/ui/date-time';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { useOverlay } from '@/components/overlays/OverlayContext';
import {
  Button,
  ConflictBadge,
  DataTable,
  EmptyState,
  ErrorState,
  KPICard,
  SectionCard,
  Skeleton,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { Application, CalendarEntry } from '@/types/domain';
import type { AdminPendingCalendarItem } from '@/components/calendar/CalendarWorkspace';

export default function LogasOverviewPage() {
  const {
    account,
    activeBuildingId,
    assignedBuildings,
    refreshSession,
    setIsDirty,
  } = useAdminSession();
  const { openOverlay } = useOverlay();

  const [overview, setOverview] = React.useState<AdminOverviewStats | null>(
    null,
  );
  const [queueApps, setQueueApps] = React.useState<Application[]>([]);
  const [todayEntries, setTodayEntries] = React.useState<CalendarEntry[]>([]);
  const [todayPending, setTodayPending] = React.useState<
    AdminPendingCalendarItem[]
  >([]);
  const [anonymousPreStage2Clusters, setAnonymousPreStage2Clusters] =
    React.useState<AdminPendingCalendarItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [nowIso, setNowIso] = React.useState('');
  React.useEffect(() => {
    setNowIso(new Date().toISOString());
  }, []);
  const todayWibYmd = React.useMemo(
    () => (nowIso ? extractWibDateAndTime(nowIso)?.date ?? '2026-12-01' : ''),
    [nowIso],
  );
  const horizonIso = React.useMemo(
    () =>
      nowIso
        ? new Date(Date.parse(nowIso) + 60 * 24 * 60 * 60 * 1000).toISOString()
        : '',
    [nowIso],
  );

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const activeBuilding = React.useMemo(
    () => assignedBuildings.find((b) => b.id === activeBuildingId) ?? null,
    [assignedBuildings, activeBuildingId],
  );

  const loadDashboard = React.useCallback(async () => {
    if (!todayWibYmd || !horizonIso) return;
    setError(null);
    try {
      const [stats, pendingRes, todayCalRes, upcomingCalRes] = await Promise.all([
        api.admin.getOverview({
          building_id: activeBuildingId ?? undefined,
        }),
        api.admin.listApplications({
          building_id: activeBuildingId ?? undefined,
          booking_status: 'PENDING',
          request_lifecycle: 'ACTIVE',
          page: 1,
          page_size: 50,
        }),
        api.admin.getCalendar({
          building_id: activeBuildingId ?? undefined,
          date_from: `${todayWibYmd}T00:00:00+07:00`,
          date_to: `${todayWibYmd}T23:59:59+07:00`,
          include_pending: true,
        }),
        api.admin.getCalendar({
          building_id: activeBuildingId ?? undefined,
          date_from: `${todayWibYmd}T00:00:00+07:00`,
          date_to: horizonIso,
          include_pending: true,
        }),
      ]);

      setOverview(stats);

      const now = new Date().toISOString();
      const sortedOldest = pendingRes.items
        .filter(
          (a) =>
            a.booking_status !== 'NOT_SUBMITTED' && !isPastEndTime(a.end_iso, now),
        )
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
        .slice(0, 6);
      setQueueApps(sortedOldest);

      setTodayEntries(todayCalRes.entries);
      setTodayPending(todayCalRes.pending_items);

      // Strictly anonymous pre-stage-2 demand clusters only (ZERO PII)
      const anonClusters = upcomingCalRes.pending_items
        .filter((item) => item.anonymous_only === true)
        .sort((a, b) => Date.parse(a.start_iso) - Date.parse(b.start_iso));
      setAnonymousPreStage2Clusters(anonClusters);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Ringkasan operasional LOGAS/ASUS tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeBuildingId, todayWibYmd, horizonIso]);

  React.useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshTick]);

  const todayConfirmedCount = React.useMemo(
    () =>
      todayEntries.filter(
        (e) =>
          e.status === 'CONFIRMED' &&
          (e.source_type === 'REQUEST' || e.source_type === 'EXTERNAL'),
      ).length,
    [todayEntries],
  );

  const showOnboardingCard =
    !loading &&
    assignedBuildings.length === 0 &&
    Boolean(account?.assignment.can_create_public_buildings);

  const openCreateFirstBuilding = () => {
    openOverlay('master-form-drawer', {
      mode: 'building-create',
      roleMode: 'logas',
      basePath: '/admin/logas',
      activeBuildingId: activeBuildingId ?? undefined,
      onDirtyChange: setIsDirty,
      onSaved: () => {
        void refreshSession();
        void loadDashboard();
      },
    });
  };

  const openCalendarEntryModal = (entry: CalendarEntry) => {
    openOverlay('calendar-event-detail', {
      roleMode: 'logas',
      kind: entry.source_type,
      entry,
      roomName: entry.room_name,
      applicationHref: entry.application_id
        ? `/admin/logas/pengajuan/${entry.application_id}`
        : undefined,
      conflictHref: '/admin/logas/konflik',
    });
  };

  const openPendingModal = (item: AdminPendingCalendarItem) => {
    openOverlay('calendar-event-detail', {
      roleMode: 'logas',
      kind: 'PENDING',
      pendingItem: item,
      roomName: item.room_name,
      applicationHref:
        !item.anonymous_only && item.application_id
          ? `/admin/logas/pengajuan/${item.application_id}`
          : undefined,
      conflictHref: !item.anonymous_only ? '/admin/logas/konflik' : undefined,
    });
  };

  const queueColumns: DataTableColumn<Application>[] = React.useMemo(
    () => [
      {
        id: 'ref',
        header: 'Referensi & Masuk',
        accessor: (row) => (
          <div className="min-w-0">
            <Link
              href={`/admin/logas/pengajuan/${row.id}?from=${encodeURIComponent('/admin/logas/pengajuan?tab=pending_review')}`}
              className="mono-ref font-semibold text-[var(--primary)] no-underline hover:underline"
            >
              {row.reference}
            </Link>
            <p className="tabular m-0 text-[12px] text-[var(--text-secondary)]">
              {formatWibDateTime(row.submitted_to_building_at ?? row.created_at)}
            </p>
          </div>
        ),
      },
      {
        id: 'event',
        header: 'Kegiatan & Pemohon',
        accessor: (row) => (
          <div className="min-w-0 max-w-[240px]">
            <p className="m-0 truncate font-semibold text-[var(--text-primary)]">
              {row.event_name}
            </p>
            <p className="m-0 truncate text-[12px] text-[var(--text-secondary)]">
              {row.applicant.full_name}
              {row.applicant.organization_name
                ? ` · ${row.applicant.organization_name}`
                : ''}
            </p>
          </div>
        ),
      },
      {
        id: 'schedule',
        header: 'Ruangan & Jadwal (WIB)',
        accessor: (row) => (
          <div className="min-w-0">
            <p className="m-0 font-medium text-[var(--text-primary)]">
              {row.room_name}
            </p>
            <p className="tabular m-0 text-[12px] text-[var(--text-secondary)]">
              {formatWibInterval(row.start_iso, row.end_iso)}
            </p>
          </div>
        ),
      },
      {
        id: 'conflict',
        header: 'Konflik',
        accessor: (row) => (
          <ConflictBadge state={row.conflict_state} showWhenNone />
        ),
      },
      {
        id: 'action',
        header: 'Aksi',
        align: 'right',
        accessor: (row) => (
          <Link
            href={`/admin/logas/pengajuan/${row.id}?from=${encodeURIComponent('/admin/logas/pengajuan?tab=pending_review')}`}
            className="btn btn-secondary min-h-[44px] px-3 py-1.5 text-[13px] no-underline md:min-h-[36px]"
          >
            <span>Tinjau</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ),
      },
    ],
    [],
  );

  return (
    <div className="min-w-0 space-y-6">
      {/* Header with active building scope & explicit WIB date */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Overview LOGAS/ASUS
          </h1>
          <p className="tabular text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {nowIso ? formatWibDate(nowIso) : 'Hari ini'} · Waktu Indonesia Barat
            (WIB) · Cakupan:{' '}
            <strong className="font-semibold text-[var(--text-primary)]">
              {activeBuilding
                ? `${activeBuilding.name} (${activeBuilding.code})`
                : assignedBuildings.length > 0
                  ? `Semua Gedung Ditugaskan (${assignedBuildings.length})`
                  : 'Belum ada gedung ditugaskan'}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/logas/kalender"
            className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px] no-underline"
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            <span>Kalender Booking</span>
          </Link>
          <Link
            href="/admin/logas/pengajuan"
            className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px] no-underline"
          >
            <span>Antrean Gedung</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Onboarding card for unassigned coordinator with can_create_public_buildings */}
      {showOnboardingCard ? (
        <SectionCard
          title="Mulai kelola gedung fasilitas umum pertama Anda"
          description="Akun Koordinator LOGAS/ASUS Anda belum terhubung ke gedung mana pun. Tambahkan gedung pertama untuk mulai mendaftarkan ruangan dan menerima pengajuan tahap gedung."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              leadingIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateFirstBuilding}
            >
              Tambah Gedung Pertama
            </Button>
            <Link
              href="/admin/logas/gedung/baru"
              className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px] no-underline"
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>Buka Formulir Penuh</span>
            </Link>
          </div>
        </SectionCard>
      ) : null}

      {error ? (
        <ErrorState
          description={error}
          onRetry={() => void loadDashboard()}
        />
      ) : null}

      {/* 5 Actionable KPI Cards */}
      <section
        aria-label="Ringkasan operasional pengelola gedung"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        <KPICard
          label="Menunggu Konfirmasi"
          value={overview?.pending_review_count}
          caption="Pengajuan tahap gedung aktif"
          icon={<Clock className="h-5 w-5" />}
          href="/admin/logas/pengajuan?tab=pending_review"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Perlu Revisi"
          value={overview?.revision_required_count}
          caption="Menunggu perbaikan pemohon"
          icon={<FilePenLine className="h-5 w-5" />}
          href="/admin/logas/pengajuan?tab=revision"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Konflik Aktif"
          value={overview?.active_conflicts_count}
          caption="Kelompok bentrok perlu ditangani"
          icon={<TriangleAlert className="h-5 w-5" />}
          href="/admin/logas/konflik"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Booking Hari Ini"
          value={todayConfirmedCount}
          caption="Jadwal tetap hari ini (WIB)"
          icon={<CalendarCheck className="h-5 w-5" />}
          href="/admin/logas/kalender?view=day"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Permintaan Pembatalan"
          value={overview?.cancellation_requests_count}
          caption="Menunggu keputusan pembatalan"
          icon={<Ban className="h-5 w-5" />}
          href="/admin/logas/pengajuan?tab=confirmed&cancel=REQUESTED"
          loading={loading}
          error={Boolean(error)}
        />
      </section>

      {/* Main 8/4 operational grid */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left 8 columns: Actionable stage-2 bookings table */}
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <SectionCard
            title="Antrean Konfirmasi Booking Tahap Gedung"
            description="Hanya menampilkan pengajuan yang telah disetujui suratnya dan diajukan ke pengelola gedung."
            action={
              <Link
                href="/admin/logas/pengajuan?tab=pending_review"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[36px]"
              >
                <span>Lihat Semua</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
            bodyClassName="p-0"
          >
            <DataTable
              caption="Daftar pengajuan tahap gedung menunggu konfirmasi booking"
              columns={queueColumns}
              rows={queueApps}
              getRowId={(r) => r.id}
              loading={loading}
              emptyTitle="Tidak ada booking menunggu konfirmasi"
              emptyDescription="Seluruh pengajuan tahap gedung yang masuk dalam cakupan Anda telah diproses."
              className="rounded-none border-0"
              renderMobileCard={(row) => (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="mono-ref text-[13px] font-semibold text-[var(--primary)]">
                        {row.reference}
                      </span>
                      <p className="m-0 text-[15px] font-semibold text-[var(--text-primary)]">
                        {row.event_name}
                      </p>
                      <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                        {row.applicant.full_name}
                      </p>
                    </div>
                    <ConflictBadge state={row.conflict_state} />
                  </div>
                  <p className="tabular m-0 text-[13px] text-[var(--text-secondary)]">
                    {row.room_name} ·{' '}
                    {formatWibInterval(row.start_iso, row.end_iso)}
                  </p>
                  <Link
                    href={`/admin/logas/pengajuan/${row.id}?from=${encodeURIComponent('/admin/logas/pengajuan?tab=pending_review')}`}
                    className="btn btn-secondary min-h-[44px] w-full justify-center text-[14px] no-underline"
                  >
                    Tinjau & Konfirmasi
                  </Link>
                </div>
              )}
            />
          </SectionCard>

          {/* Anonymous Pre-Stage-2 Demand Aggregate Panel — ZERO applicant/event PII */}
          <SectionCard
            title="Permintaan Pra-Tahap Gedung (Agregat Anonim)"
            description="Estimasi permintaan ruangan yang masih berada pada tahap pemeriksaan surat Ditmawa dan belum diajukan ke gedung."
            action={
              <ToneBadge
                tone="info"
                icon="Info"
                label={`Total ${overview?.pre_submit_aggregate_count ?? 0} permintaan`}
              />
            }
          >
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--info-border)]/40 bg-[var(--info-bg)] p-3 text-[13px] text-[var(--text-primary)]">
                <Lock
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--info-fg)]"
                  aria-hidden="true"
                />
                <p className="m-0 leading-[20px]">
                  Demi menjaga batas wewenang dua tahap, identitas pemohon, nama
                  kegiatan, dan dokumen belum ditampilkan sampai pemohon resmi
                  mengajukan ke pengelola gedung.
                </p>
              </div>

              {loading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : anonymousPreStage2Clusters.length === 0 ? (
                <EmptyState
                  title="Tidak ada permintaan pra-tahap gedung aktif"
                  description="Saat ini belum ada pengajuan tahap surat yang membidik ruangan dalam cakupan Anda."
                  className="border-0 py-6"
                />
              ) : (
                <ul className="m-0 list-none divide-y divide-[var(--border-subtle)] p-0">
                  {anonymousPreStage2Clusters.slice(0, 8).map((cluster) => (
                    <li
                      key={cluster.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
                          {cluster.room_name}
                        </p>
                        <p className="tabular mt-0.5 mb-0 text-[13px] text-[var(--text-secondary)]">
                          {formatWibInterval(cluster.start_iso, cluster.end_iso)}
                        </p>
                      </div>
                      <ToneBadge
                        tone="warning"
                        icon="Clock"
                        label={`${cluster.pending_count} pengajuan tahap surat`}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SectionCard>
        </div>

        {/* Right 4 columns: Today's schedule + Quick Master Shortcuts */}
        <div className="min-w-0 space-y-6 xl:col-span-4">
          <SectionCard
            title="Jadwal Hari Ini"
            description={
              nowIso
                ? `Agenda ruangan pada ${formatWibDate(nowIso)} (WIB).`
                : 'Agenda ruangan hari ini (WIB).'
            }
            action={
              <Link
                href="/admin/logas/kalender?view=day"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[36px]"
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>Buka Kalender</span>
              </Link>
            }
          >
            {loading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : todayEntries.length === 0 && todayPending.length === 0 ? (
              <EmptyState
                title="Tidak ada agenda hari ini"
                description="Belum ada booking terkonfirmasi, blokir, atau jadwal eksternal pada hari ini."
                className="border-0 py-6"
              />
            ) : (
              <ul className="m-0 list-none space-y-2.5 p-0">
                {todayEntries.slice(0, 6).map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => openCalendarEntryModal(entry)}
                      className="flex min-h-[44px] w-full cursor-pointer flex-col items-start gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3 text-left transition-colors hover:bg-[var(--surface-hover)]"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                          {entry.title_internal ||
                            entry.title_public ||
                            'Agenda Terjadwal'}
                        </span>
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
                      </div>
                      <span className="tabular text-[12px] text-[var(--text-secondary)]">
                        {entry.room_name} ·{' '}
                        {formatWibInterval(entry.start_iso, entry.end_iso)}
                      </span>
                    </button>
                  </li>
                ))}
                {todayPending.slice(0, 3).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openPendingModal(item)}
                      className="flex min-h-[44px] w-full cursor-pointer flex-col items-start gap-1 rounded-[var(--radius-md)] border border-[var(--warning-border)]/40 bg-[var(--warning-bg)] p-3 text-left transition-colors hover:opacity-90"
                    >
                      <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                        {item.anonymous_only
                          ? `${item.pending_count} pengajuan tahap surat (anonim)`
                          : item.event_name ||
                            `Pengajuan menunggu (${item.pending_count})`}
                      </span>
                      <span className="tabular text-[12px] text-[var(--text-secondary)]">
                        {item.room_name} ·{' '}
                        {formatWibInterval(item.start_iso, item.end_iso)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard
            title="Ringkasan Aset Gedung & Ruangan"
            description="Akses cepat pengelolaan master fasilitas dalam cakupan Anda."
          >
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3">
                  <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                    Gedung Aktif
                  </p>
                  <p className="tabular mt-1 mb-0 font-heading text-[22px] font-bold text-[var(--text-primary)]">
                    {loading ? '—' : (overview?.active_buildings_count ?? 0)}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3">
                  <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                    Ruangan Aktif
                  </p>
                  <p className="tabular mt-1 mb-0 font-heading text-[22px] font-bold text-[var(--text-primary)]">
                    {loading ? '—' : (overview?.active_rooms_count ?? 0)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Link
                  href="/admin/logas/gedung"
                  className="btn btn-secondary min-h-[44px] justify-center text-[13px] no-underline"
                >
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  <span>Kelola Gedung</span>
                </Link>
                <Link
                  href="/admin/logas/ruangan"
                  className="btn btn-secondary min-h-[44px] justify-center text-[13px] no-underline"
                >
                  <span>Kelola Ruangan</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
