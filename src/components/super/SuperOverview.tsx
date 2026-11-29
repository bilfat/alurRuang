'use client';

// PRD Ref: S01, M26, M37; Design Ref: §4.2, §8.2, §8.3, §12.6
// Dashboard Overview Tata Kelola Sistem (Super Admin):
// 4 KPI cards, recent redacted audit metadata panel, and onboarding/governance shortcuts.
// Strictly NO operational letter ACC, booking confirmation, or private applicant docs.

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  Eye,
  Network,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import { formatWibDate, formatWibDateTime } from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import {
  AlertBanner,
  Button,
  DataTable,
  ErrorState,
  KPICard,
  RoleBadge,
  SectionCard,
  ToneBadge,
  type DataTableColumn,
} from '@/components/ui';
import type { AuditLogEntry } from '@/types/domain';

interface SuperOverviewData {
  active_units_count: number;
  active_accounts_count: number;
  invited_accounts_count: number;
  active_buildings_count: number;
  active_rooms_count: number;
  orphan_buildings_count: number;
  recent_audit_logs: AuditLogEntry[];
}

const OUTCOME_TONE: Record<
  AuditLogEntry['outcome'],
  { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' }
> = {
  SUCCESS: { label: 'Berhasil', tone: 'success' },
  DENIED: { label: 'Ditolak', tone: 'danger' },
  CONFLICT: { label: 'Konflik', tone: 'warning' },
  ERROR: { label: 'Galat', tone: 'danger' },
};

export function SuperOverview() {
  const { openOverlay } = useOverlay();

  const [overview, setOverview] = React.useState<SuperOverviewData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [nowIso, setNowIso] = React.useState('');

  React.useEffect(() => {
    setNowIso(new Date().toISOString());
  }, []);

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const loadOverview = React.useCallback(async () => {
    setError(null);
    try {
      const data = await api.super.getOverview();
      setOverview(data);
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Ringkasan tata kelola sistem tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshTick]);

  const openAuditModal = React.useCallback(
    (entry: AuditLogEntry) => {
      openOverlay('audit-detail', { entry });
    },
    [openOverlay],
  );

  const openCreateAccountModal = () => {
    openOverlay('account-form', {
      mode: 'create',
      onSaved: () => void loadOverview(),
    });
  };

  const auditColumns: DataTableColumn<AuditLogEntry>[] = React.useMemo(
    () => [
      {
        id: 'time',
        header: 'Waktu (WIB)',
        accessor: (row) => (
          <span className="tabular text-[13px] text-[var(--text-secondary)]">
            {formatWibDateTime(row.timestamp)}
          </span>
        ),
      },
      {
        id: 'actor',
        header: 'Aktor',
        accessor: (row) => (
          <div className="min-w-0 space-y-1">
            <p className="m-0 font-semibold text-[var(--text-primary)]">
              {row.actor_label}
            </p>
            <RoleBadge role={row.actor_role} compact />
          </div>
        ),
      },
      {
        id: 'action',
        header: 'Aksi & Entitas',
        accessor: (row) => (
          <div className="min-w-0">
            <p className="mono-ref m-0 text-[13px] font-semibold text-[var(--text-primary)]">
              {row.action}
            </p>
            <p className="m-0 text-[12px] text-[var(--text-secondary)]">
              {row.entity_type} · {row.entity_ref}
            </p>
          </div>
        ),
      },
      {
        id: 'outcome',
        header: 'Hasil',
        accessor: (row) => {
          const meta = OUTCOME_TONE[row.outcome] ?? {
            label: row.outcome,
            tone: 'neutral' as const,
          };
          return <ToneBadge tone={meta.tone} label={meta.label} />;
        },
      },
      {
        id: 'detail',
        header: 'Detail',
        align: 'right',
        accessor: (row) => (
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<Eye className="h-4 w-4" />}
            onClick={() => openAuditModal(row)}
          >
            Lihat
          </Button>
        ),
      },
    ],
    [openAuditModal],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Overview Tata Kelola Sistem
          </h1>
          <p className="tabular text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {nowIso ? formatWibDate(nowIso) : 'Hari ini'} · Waktu Indonesia Barat
            (WIB) · Akses tata kelola akun, unit, assignment, dan audit tereduksi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            leadingIcon={<UserPlus className="h-4 w-4" />}
            onClick={openCreateAccountModal}
          >
            Buat Akun Petugas
          </Button>
          <Link
            href="/admin/super/assignment"
            className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px] no-underline"
          >
            <span>Kelola Assignment</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {!loading && overview && overview.orphan_buildings_count > 0 ? (
        <AlertBanner
          tone="warning"
          title={`${overview.orphan_buildings_count} gedung aktif belum memiliki petugas pengelola`}
          description="Tugaskan petugas pengelola gedung yang sesuai agar pengajuan peminjaman pada gedung tersebut dapat ditindaklanjuti."
          action={
            <Link
              href="/admin/super/assignment?tab=orphan"
              className="btn btn-secondary min-h-[44px] px-3.5 py-2 text-[13px] no-underline"
            >
              Tinjau Gedung Tanpa Pengelola
            </Link>
          }
        />
      ) : null}

      {error ? (
        <ErrorState
          description={error}
          onRetry={() => void loadOverview()}
        />
      ) : null}

      {/* 4 Governance KPI Cards */}
      <section
        aria-label="Ringkasan tata kelola sistem"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KPICard
          label="Unit Aktif"
          value={overview?.active_units_count}
          caption="Unit pusat & fakultas terdaftar"
          icon={<Network className="h-5 w-5" />}
          href="/admin/super/unit"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Akun Aktif"
          value={overview?.active_accounts_count}
          caption={
            overview
              ? `${overview.invited_accounts_count} akun menunggu aktivasi`
              : 'Akun petugas aktif'
          }
          icon={<Users className="h-5 w-5" />}
          href="/admin/super/akun"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Gedung / Ruangan Aktif"
          value={
            overview
              ? `${overview.active_buildings_count} / ${overview.active_rooms_count}`
              : undefined
          }
          caption="Direktori global hanya baca"
          icon={<Building2 className="h-5 w-5" />}
          href="/admin/super/fasilitas"
          loading={loading}
          error={Boolean(error)}
        />
        <KPICard
          label="Assignment Perlu Perhatian"
          value={overview?.orphan_buildings_count}
          caption="Gedung aktif tanpa pengelola"
          icon={<ShieldAlert className="h-5 w-5" />}
          href="/admin/super/assignment?tab=orphan"
          loading={loading}
          error={Boolean(error)}
        />
      </section>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-8">
          <SectionCard
            title="Audit Konfigurasi & Sistem Terbaru"
            description="Metadata kejadian sistem terbaru yang telah tereduksi. Klik baris untuk memeriksa detail audit."
            action={
              <Link
                href="/admin/super/audit"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-[var(--primary)] no-underline hover:underline md:min-h-[36px]"
              >
                <span>Buka Audit Log</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
            bodyClassName="p-0"
          >
            <DataTable
              caption="Daftar entri audit terbaru (hanya baca)"
              columns={auditColumns}
              rows={overview?.recent_audit_logs ?? []}
              getRowId={(r) => r.id}
              loading={loading}
              emptyTitle="Belum ada aktivitas audit"
              emptyDescription="Setiap perubahan akun, unit, assignment, dan konfigurasi akan tercatat di sini."
              className="rounded-none border-0"
              renderMobileCard={(row) => {
                const meta = OUTCOME_TONE[row.outcome] ?? {
                  label: row.outcome,
                  tone: 'neutral' as const,
                };
                return (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="mono-ref m-0 text-[13px] font-semibold text-[var(--text-primary)]">
                          {row.action}
                        </p>
                        <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                          {row.actor_label} · {row.entity_ref}
                        </p>
                      </div>
                      <ToneBadge tone={meta.tone} label={meta.label} />
                    </div>
                    <p className="tabular m-0 text-[12px] text-[var(--text-secondary)]">
                      {formatWibDateTime(row.timestamp)}
                    </p>
                    <Button
                      variant="secondary"
                      fullWidth
                      leadingIcon={<Eye className="h-4 w-4" />}
                      onClick={() => openAuditModal(row)}
                    >
                      Lihat Detail Audit
                    </Button>
                  </div>
                );
              }}
            />
          </SectionCard>
        </div>

        <div className="min-w-0 space-y-6 xl:col-span-4">
          <SectionCard
            title="Pintasan Tata Kelola & Onboarding"
            description="Akses langsung ke pengelolaan struktur akun, unit, penugasan, dan kebijakan default."
          >
            <div className="space-y-2.5">
              <Link
                href="/admin/super/akun"
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--text-primary)] no-underline transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="flex items-center gap-2.5">
                  <Users
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>Kelola Akun Petugas</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/admin/super/unit"
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--text-primary)] no-underline transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="flex items-center gap-2.5">
                  <Network
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>Unit Pusat &amp; Fakultas</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/admin/super/assignment"
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--text-primary)] no-underline transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="flex items-center gap-2.5">
                  <ShieldCheck
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>Hak Akses &amp; Assignment</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/admin/super/konfigurasi"
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--text-primary)] no-underline transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="flex items-center gap-2.5">
                  <Settings
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>Konfigurasi &amp; Master Data</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/admin/super/audit"
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--text-primary)] no-underline transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="flex items-center gap-2.5">
                  <ScrollText
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>Audit Log Sistem</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </SectionCard>

          <AlertBanner
            tone="info"
            title="Pemisahan wewenang operasional"
            description="Peran Super Admin berfokus pada tata kelola sistem dan tidak memiliki akses persetujuan surat, konfirmasi peminjaman, penyuntingan kalender, ataupun dokumen privat pemohon."
          />
        </div>
      </div>
    </div>
  );
}
