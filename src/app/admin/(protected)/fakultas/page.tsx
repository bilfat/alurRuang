'use client';

// PRD Ref: F01, M16; Design Ref: §4.2, §8.2, §8.3, §12.5
// Dashboard Overview Kemahasiswaan Fakultas: active faculty scope header, 5 KPI cards
// (zero "ACC belum submit gedung" card), actionable 1-stage queue -> F03,
// today's faculty room schedule -> F04 (M16), room/building management CTAs -> F05/F07,
// and onboarding card when facility setup is empty.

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
  DoorOpen,
  FilePenLine,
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

export default function FacultyOverviewPage() {
  const {
    activeFacultyId,
    assignedFaculties,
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

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const activeFaculty = React.useMemo(
    () => assignedFaculties.find((f) => f.id === activeFacultyId) ?? null,
    [assignedFaculties, activeFacultyId],
  );

  const loadDashboard = React.useCallback(async () => {
    if (!todayWibYmd) return;
    setError(null);
    try {
      const [stats, pendingRes, todayCalRes] = await Promise.all([
        api.admin.getOverview({
          unit_id: activeFacultyId ?? undefined,
        }),
        api.admin.listApplications({
          unit_id: activeFacultyId ?? undefined,
          letter_status: 'PENDING_REVIEW',
          booking_status: 'PENDING',
          request_lifecycle: 'ACTIVE',
          page: 1,
          page_size: 50,
        }),
        api.admin.getCalendar({
          unit_id: activeFacultyId ?? undefined,
          date_from: `${todayWibYmd}T00:00:00+07:00`,
          date_to: `${todayWibYmd}T23:59:59+07:00`,
          include_pending: true,
        }),
      ]);

      setOverview(stats);

      const now = new Date().toISOString();
      const sortedOldest = pendingRes.items
        .filter((a) => !isPastEndTime(a.end_iso, now))
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
        .slice(0, 6);
      setQueueApps(sortedOldest);

      setTodayEntries(todayCalRes.entries);
      setTodayPending(todayCalRes.pending_items);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Ringkasan operasional fakultas tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeFacultyId, todayWibYmd]);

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

  const needsBuildingOnboarding =
    !loading &&
    !error &&
    overview !== null &&
    assignedFaculties.length > 0 &&
    overview.active_buildings_count === 0;

  const needsRoomOnboarding =
    !loading &&
    !error &&
    overview !== null &&
    assignedFaculties.length > 0 &&
    overview.active_buildings_count > 0 &&
    overview.active_rooms_count === 0;

  const openCreateFirstBuilding = () => {
    openOverlay('master-form-drawer', {
      mode: 'building-create',
      roleMode: 'faculty',
      basePath: '/admin/fakultas',
      activeFacultyId: activeFacultyId ?? undefined,
      onDirtyChange: setIsDirty,
      onSaved: () => {
        void refreshSession();
        void loadDashboard();
      },
    });
  };

  const openCreateFirstRoom = () => {
    openOverlay('master-form-drawer', {
      mode: 'room-create',
      roleMode: 'faculty',
      basePath: '/admin/fakultas',
      activeFacultyId: activeFacultyId ?? undefined,
      onDirtyChange: setIsDirty,
      onSaved: () => {
        void refreshSession();
        void loadDashboard();
      },
    });
  };

  const openCalendarEntryModal = (entry: CalendarEntry) => {
    openOverlay('calendar-event-detail', {
      roleMode: 'faculty',
      kind: entry.source_type,
      entry,
      roomName: entry.room_name,
      applicationHref: entry.application_id
        ? `/admin/fakultas/pengajuan/${entry.application_id}`
        : undefined,
      conflictHref: '/admin/fakultas/konflik',
    });
  };

  const openPendingModal = (item: AdminPendingCalendarItem) => {
    openOverlay('calendar-event-detail', {
      roleMode: 'faculty',
      kind: 'PENDING',
      pendingItem: item,
      roomName: item.room_name,
      applicationHref:
        !item.anonymous_only && item.application_id
          ? `/admin/fakultas/pengajuan/${item.application_id}`
          : undefined,
      conflictHref: !item.anonymous_only
        ? '/admin/fakultas/konflik'
        : undefined,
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
              href={`/admin/fakultas/pengajuan/${row.id}?from=${encodeURIComponent('/admin/fakultas/pengajuan?tab=pending_review')}`}
              className="mono-ref font-semibold text-[var(--primary)] no-underline hover:underline"
            >
              {row.reference}
            </Link>
            <p className="tabular m-0 text-[12px] text-[var(--text-secondary)]">
              {formatWibDateTime(row.created_at)}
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
            href={`/admin/fakultas/pengajuan/${row.id}?from=${encodeURIComponent('/admin/fakultas/pengajuan?tab=pending_review')}`}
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
      {/* Header with active faculty scope & explicit WIB date */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Overview Kemahasiswaan Fakultas
          </h1>
          <p className="tabular text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {nowIso ? formatWibDate(nowIso) : 'Hari ini'} · Waktu Indonesia Barat
            (WIB) · Cakupan:{' '}
            <strong className="font-semibold text-[var(--text-primary)]">
              {activeFaculty
                ? `${activeFaculty.name} (${activeFaculty.code})`
                : assignedFaculties.length > 0
                  ? `Semua Fakultas Ditugaskan (${assignedFaculties.length})`
                  : 'Belum ada fakultas ditugaskan'}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/fakultas/kalender"
            className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px] no-underline"
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            <span>Kalender Ruangan</span>
          </Link>
          <Link
            href="/admin/fakultas/pengajuan"
            className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px] no-underline"
          >
            <span>Antrean Fakultas</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Onboarding card when faculty facility setup is empty */}
      {needsBuildingOnboarding ? (
        <SectionCard
          title="Lengkapi gedung dan ruangan fakultas Anda"
          description="Belum ada gedung aktif terdaftar pada cakupan fakultas ini. Tambahkan gedung fakultas pertama agar ruangan dapat dibuka untuk peminjaman."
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
              href="/admin/fakultas/gedung/baru"
              className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px] no-underline"
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>Buka Formulir Penuh</span>
            </Link>
          </div>
        </SectionCard>
      ) : needsRoomOnboarding ? (
        <SectionCard
          title="Tambahkan ruangan pertama di fakultas Anda"
          description="Gedung fakultas sudah terdaftar, namun belum ada ruangan aktif. Daftarkan ruangan pertama agar mahasiswa dapat mengajukan peminjaman."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              leadingIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateFirstRoom}
            >
              Tambah Ruangan Pertama
            </Button>
            <Link
              href="/admin/fakultas/ruangan/baru"
              className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px] no-underline"
            >
              <DoorOpen className="h-4 w-4" aria-hidden="true" />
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

      {/* 5 Actionable Faculty KPI Cards (NO "ACC belum submit gedung" card) */}
      <section
        aria-label="Ringkasan operasional kemahasiswaan fakultas"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        <KPICard
          label="Menunggu Review"
          value={overview?.pending_review_count}
          caption="Pengajuan satu jalur perlu keputusan"
          icon={<Clock className="h-5 w-5" />}
          href="/admin/fakultas/pengajuan?tab=pending_review"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Perlu Revisi"
          value={overview?.revision_required_count}
          caption="Menunggu perbaikan pemohon"
          icon={<FilePenLine className="h-5 w-5" />}
          href="/admin/fakultas/pengajuan?tab=revision"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Konflik Aktif"
          value={overview?.active_conflicts_count}
          caption="Kelompok bentrok perlu ditangani"
          icon={<TriangleAlert className="h-5 w-5" />}
          href="/admin/fakultas/konflik"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Booking Hari Ini"
          value={todayConfirmedCount}
          caption="Jadwal tetap hari ini (WIB)"
          icon={<CalendarCheck className="h-5 w-5" />}
          href="/admin/fakultas/kalender?view=day"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Permintaan Pembatalan"
          value={overview?.cancellation_requests_count}
          caption="Menunggu keputusan pembatalan"
          icon={<Ban className="h-5 w-5" />}
          href="/admin/fakultas/pengajuan?tab=confirmed&cancel=REQUESTED"
          loading={loading}
          error={Boolean(error)}
        />
      </section>

      {/* Main 8/4 operational grid */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left 8 columns: Actionable 1-stage faculty queue */}
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <SectionCard
            title="Antrean Pengajuan Peminjaman Fakultas"
            description="Persetujuan satu jalur langsung menyetujui surat sekaligus mengonfirmasi booking ruangan fakultas."
            action={
              <Link
                href="/admin/fakultas/pengajuan?tab=pending_review"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[36px]"
              >
                <span>Lihat Semua</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
            bodyClassName="p-0"
          >
            <DataTable
              caption="Daftar pengajuan peminjaman ruangan fakultas menunggu keputusan"
              columns={queueColumns}
              rows={queueApps}
              getRowId={(r) => r.id}
              loading={loading}
              emptyTitle="Tidak ada pengajuan menunggu review"
              emptyDescription="Seluruh pengajuan peminjaman ruangan fakultas dalam cakupan Anda telah diproses."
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
                    href={`/admin/fakultas/pengajuan/${row.id}?from=${encodeURIComponent('/admin/fakultas/pengajuan?tab=pending_review')}`}
                    className="btn btn-secondary min-h-[44px] w-full justify-center text-[14px] no-underline"
                  >
                    Tinjau &amp; Putuskan
                  </Link>
                </div>
              )}
            />
          </SectionCard>
        </div>

        {/* Right 4 columns: Today's faculty schedule + Quick facility management CTAs */}
        <div className="min-w-0 space-y-6 xl:col-span-4">
          <SectionCard
            title="Jadwal Ruangan Hari Ini"
            description={
              nowIso
                ? `Agenda ruangan fakultas pada ${formatWibDate(nowIso)} (WIB).`
                : 'Agenda ruangan fakultas hari ini (WIB).'
            }
            action={
              <Link
                href="/admin/fakultas/kalender?view=day"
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
                description="Belum ada booking terkonfirmasi, jadwal perkuliahan/blokir, atau jadwal eksternal pada hari ini."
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
                              ? entry.block_category === 'KULIAH'
                                ? 'Perkuliahan'
                                : 'Blokir'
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
                        {item.event_name ||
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
            title="Ringkasan Aset & Ruangan Fakultas"
            description="Akses cepat pengelolaan gedung dan ruangan fakultas dalam cakupan Anda."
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
                  href="/admin/fakultas/gedung"
                  className="btn btn-secondary min-h-[44px] justify-center text-[13px] no-underline"
                >
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  <span>Kelola Gedung</span>
                </Link>
                <Link
                  href="/admin/fakultas/ruangan"
                  className="btn btn-primary min-h-[44px] justify-center text-[13px] no-underline"
                >
                  <DoorOpen className="h-4 w-4" aria-hidden="true" />
                  <span>Kelola Ruangan</span>
                </Link>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
