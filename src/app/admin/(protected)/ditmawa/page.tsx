'use client';

// PRD Ref: D01, M16, M28; Design Ref: §4.2, §8.2, §8.3, §12.3
// Dashboard Overview Ditmawa: WIB header, 4 actionable KPI cards linking to filtered D02,
// oldest-first actionable review queue -> D03, today's public calendar summary -> D04,
// and recent decisions -> D06. Strictly zero ACC-duration analytics and zero inline row ACC.

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Clock,
  FileCheck,
  FilePenLine,
  History,
  TriangleAlert,
} from 'lucide-react';
import {
  api,
  isApiError,
  type AdminHistoryEntry,
  type AdminOverviewStats,
} from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatWibDate,
  formatWibDateTime,
  formatWibInterval,
  isPastEndTime,
} from '@/lib/ui/date-time';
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
  StatusBadge,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { Application, CalendarEntry } from '@/types/domain';
import type { AdminPendingCalendarItem } from '@/components/calendar/CalendarWorkspace';

export default function DitmawaOverviewPage() {
  const { openOverlay } = useOverlay();

  const [overview, setOverview] = React.useState<AdminOverviewStats | null>(
    null,
  );
  const [queueApps, setQueueApps] = React.useState<Application[]>([]);
  const [recentHistory, setRecentHistory] = React.useState<AdminHistoryEntry[]>(
    [],
  );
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

  const loadDashboard = React.useCallback(async () => {
    if (!todayWibYmd) return;
    setError(null);
    try {
      const [stats, pendingRes, histRes, calRes] = await Promise.all([
        api.admin.getOverview(),
        api.admin.listApplications({
          letter_status: 'PENDING_REVIEW',
          request_lifecycle: 'ACTIVE',
          page: 1,
          page_size: 50,
        }),
        api.admin.listHistory({ page: 1, page_size: 5 }),
        api.admin.getCalendar({
          date_from: `${todayWibYmd}T00:00:00+07:00`,
          date_to: `${todayWibYmd}T23:59:59+07:00`,
          include_pending: true,
        }),
      ]);

      setOverview(stats);

      // Oldest-first actionable queue (excluding past-end applications)
      const now = new Date().toISOString();
      const sortedOldest = pendingRes.items
        .filter((a) => !isPastEndTime(a.end_iso, now))
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
        .slice(0, 6);
      setQueueApps(sortedOldest);

      setRecentHistory(histRes.items.slice(0, 5));
      setTodayEntries(calRes.entries);
      setTodayPending(calRes.pending_items);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Ringkasan operasional Ditmawa tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, [todayWibYmd]);

  React.useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshTick]);

  const queueColumns: DataTableColumn<Application>[] = React.useMemo(
    () => [
      {
        id: 'ref',
        header: 'Referensi & Masuk',
        accessor: (row) => (
          <div className="min-w-0">
            <Link
              href={`/admin/ditmawa/pengajuan/${row.id}?from=${encodeURIComponent('/admin/ditmawa/pengajuan?tab=pending_review')}`}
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
            href={`/admin/ditmawa/pengajuan/${row.id}?from=${encodeURIComponent('/admin/ditmawa/pengajuan?tab=pending_review')}`}
            className="btn btn-secondary min-h-[40px] px-3 py-1.5 text-[13px] no-underline"
          >
            <span>Periksa</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ),
      },
    ],
    [],
  );

  const openReadonlyEntry = (entry: CalendarEntry) => {
    openOverlay('calendar-event-detail', {
      roleMode: 'ditmawa',
      kind: entry.source_type,
      entry,
      roomName: entry.room_name,
      applicationHref: entry.application_id
        ? `/admin/ditmawa/pengajuan/${entry.application_id}`
        : undefined,
    });
  };

  const openReadonlyPending = (item: AdminPendingCalendarItem) => {
    openOverlay('calendar-event-detail', {
      roleMode: 'ditmawa',
      kind: 'PENDING',
      pendingItem: item,
      roomName: item.room_name,
      applicationHref: item.application_id
        ? `/admin/ditmawa/pengajuan/${item.application_id}`
        : undefined,
    });
  };

  const openRedactedHistory = (entry: AdminHistoryEntry) => {
    openOverlay('readonly-reference', {
      mode: 'historical-decision',
      title: `Riwayat Teredaksi · ${entry.application_ref}`,
      subtitle: entry.room_name,
      badges: [{ label: 'Riwayat lintas unit (teredaksi)', tone: 'neutral' }],
      notice:
        'Pengajuan ini telah dipindahkan ke unit lain sehingga rincian pemohon dan dokumen terbaru tidak ditampilkan.',
      items: [
        {
          label: 'Nomor Referensi',
          value: entry.application_ref,
          monospace: true,
        },
        { label: 'Ruangan Sebelumnya', value: entry.room_name },
        {
          label: 'Jadwal Awal (WIB)',
          value: formatWibInterval(entry.start_iso, entry.end_iso),
        },
        { label: 'Ringkasan', value: entry.summary, fullWidth: true },
      ],
    });
  };

  return (
    <div className="min-w-0 space-y-6">
      {/* Page header with explicit WIB date */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Overview Ditmawa
          </h1>
          <p className="tabular text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {nowIso ? formatWibDate(nowIso) : 'Hari ini'} · Waktu Indonesia Barat
            (WIB) · Peninjauan surat fasilitas umum
          </p>
        </div>
        <Link
          href="/admin/ditmawa/pengajuan"
          className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px] no-underline"
        >
          <span>Buka Antrean Pengajuan</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {error ? (
        <ErrorState
          description={error}
          onRetry={() => void loadDashboard()}
        />
      ) : null}

      {/* 4 Actionable KPI Cards linking to filtered D02 — zero ACC-duration metrics */}
      <section
        aria-label="Ringkasan antrean surat Ditmawa"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KPICard
          label="Menunggu Review"
          value={overview?.pending_review_count}
          caption="Surat aktif perlu diperiksa"
          icon={<Clock className="h-5 w-5" />}
          href="/admin/ditmawa/pengajuan?tab=pending_review"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Perlu Revisi"
          value={overview?.revision_required_count}
          caption="Menunggu perbaikan pemohon"
          icon={<FilePenLine className="h-5 w-5" />}
          href="/admin/ditmawa/pengajuan?tab=revision"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="ACC Belum Submit Gedung"
          value={overview?.pre_submit_aggregate_count}
          caption="Surat disetujui, belum ke gedung"
          icon={<FileCheck className="h-5 w-5" />}
          href="/admin/ditmawa/pengajuan?tab=approved&unsubmitted=1"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Konflik Terdeteksi"
          value={overview?.active_conflicts_count}
          caption="Kelompok bentrok fasilitas umum"
          icon={<TriangleAlert className="h-5 w-5" />}
          href="/admin/ditmawa/pengajuan?tab=all&conflict=ANY"
          loading={loading}
          error={Boolean(error)}
        />
      </section>

      {/* Main operational grid */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left 8 columns: Oldest-first actionable queue + Recent decisions */}
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <SectionCard
            title="Antrean Menunggu Review"
            description="Diurutkan dari pengajuan terlama agar pemeriksaan surat tetap adil dan tepat waktu."
            action={
              <Link
                href="/admin/ditmawa/pengajuan?tab=pending_review"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[40px]"
              >
                <span>Lihat Semua</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
            bodyClassName="p-0"
          >
            <DataTable
              caption="Antrean pengajuan surat menunggu pemeriksaan Ditmawa"
              columns={queueColumns}
              rows={queueApps}
              getRowId={(r) => r.id}
              loading={loading}
              emptyTitle="Tidak ada surat menunggu pemeriksaan"
              emptyDescription="Seluruh pengajuan surat fasilitas umum yang masuk sudah ditindaklanjuti."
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
                    href={`/admin/ditmawa/pengajuan/${row.id}?from=${encodeURIComponent('/admin/ditmawa/pengajuan?tab=pending_review')}`}
                    className="btn btn-secondary min-h-[44px] w-full justify-center text-[14px] no-underline"
                  >
                    Periksa Detail
                  </Link>
                </div>
              )}
            />
          </SectionCard>

          <SectionCard
            title="Keputusan Terbaru"
            description="Catatan terbaru pemeriksaan surat dan status lanjutan fasilitas umum."
            action={
              <Link
                href="/admin/ditmawa/riwayat"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[40px]"
              >
                <History className="h-4 w-4" aria-hidden="true" />
                <span>Lihat Riwayat</span>
              </Link>
            }
          >
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : recentHistory.length === 0 ? (
              <EmptyState
                title="Belum ada keputusan tercatat"
                description="Riwayat keputusan Ditmawa akan tampil di sini setelah pemeriksaan surat dilakukan."
                className="border-0"
              />
            ) : (
              <ul className="m-0 list-none divide-y divide-[var(--border-subtle)] p-0">
                {recentHistory.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mono-ref text-[13px] font-semibold text-[var(--text-primary)]">
                          {item.application_ref}
                        </span>
                        {item.is_redacted_exposure ? (
                          <ToneBadge
                            tone="neutral"
                            icon="Archive"
                            label="Riwayat teredaksi"
                          />
                        ) : item.letter_status ? (
                          <StatusBadge
                            kind="letter"
                            value={item.letter_status}
                          />
                        ) : null}
                      </div>
                      <p className="m-0 truncate text-[14px] font-medium text-[var(--text-primary)]">
                        {item.event_name}
                      </p>
                      <p className="tabular m-0 text-[12px] text-[var(--text-secondary)]">
                        {item.room_name} · {formatWibDateTime(item.timestamp)}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {item.is_redacted_exposure ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openRedactedHistory(item)}
                        >
                          Ringkasan
                        </Button>
                      ) : (
                        <Link
                          href={`/admin/ditmawa/pengajuan/${item.application_id}`}
                          className="btn btn-ghost min-h-[44px] px-3 py-1.5 text-[13px] no-underline md:min-h-[40px]"
                        >
                          <span>Detail</span>
                          <ArrowUpRight
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        {/* Right 4 columns: Today's public calendar summary + Facility directory shortcut */}
        <div className="min-w-0 space-y-6 xl:col-span-4">
          <SectionCard
            title="Kalender Umum Hari Ini"
            description={
              nowIso
                ? `Agenda fasilitas umum pada ${formatWibDate(nowIso)} (WIB, hanya baca).`
                : 'Agenda fasilitas umum hari ini (WIB, hanya baca).'
            }
            action={
              <Link
                href="/admin/ditmawa/kalender"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[40px]"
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
                description="Belum ada booking terkonfirmasi, blokir, atau pengajuan fasilitas umum pada hari ini."
                className="border-0 py-6"
              />
            ) : (
              <ul className="m-0 list-none space-y-2.5 p-0">
                {todayEntries.slice(0, 5).map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => openReadonlyEntry(entry)}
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
                      onClick={() => openReadonlyPending(item)}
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
            title="Referensi Fasilitas Umum"
            description="Akses baca kapasitas dan fasilitas ruangan umum kampus."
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
              <Link
                href="/admin/ditmawa/fasilitas"
                className="btn btn-secondary min-h-[44px] w-full justify-center text-[14px] no-underline"
              >
                <Building2 className="h-4 w-4" aria-hidden="true" />
                <span>Buka Direktori Fasilitas</span>
              </Link>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
