'use client';

// PRD Ref: P09, M01, M06, M21, B03, B04, B07, B08, B10; Design Ref: §9, §9.1, §12.1
// Private applicant detail & live tracking workspace:
// - Strictly separates Surat (Info Blue when APPROVED) and Booking (Success Green ONLY when CONFIRMED)
// - Prominent "Langkah berikutnya" card driven by PRD §4.3 priority and server allowed_actions
// - Vertical immutable chronological Timeline, public reviewer notes, documents summary, and secondary actions

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Ban,
  Building2,
  CalendarClock,
  CalendarPlus,
  FileCheck,
  FilePenLine,
  FileText,
  HelpCircle,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import { api } from '@/lib/api';
import {
  formatCapacity,
  formatWibDateTime,
  formatWibInterval,
  isPastEndTime,
} from '@/lib/ui/date-time';
import { resolvePrimaryApplicantStatus } from '@/lib/ui/status-map';
import type { Application } from '@/types/domain';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Card,
  ConflictBadge,
  DocumentCard,
  KeyValueList,
  SectionCard,
  StatusBadge,
  Timeline,
  ToneBadge,
  type TimelineItem,
} from '@/components/ui';
import {
  APPLICANT_CATEGORY_LABELS,
  EVENT_CATEGORY_LABELS,
  getApprovalRouteLabel,
  getFacilityTypeLabel,
  getRevisionFieldLabel,
} from './applicant-helpers';

export interface PrivateDetailViewProps {
  application: Application;
  onRefresh: () => Promise<void>;
}

function buildTimelineItems(app: Application): TimelineItem[] {
  const historical: Array<{
    item: TimelineItem;
    sortMs: number;
    tieOrder: number;
  }> = [];
  const isPublic = app.approval_route === 'PUBLIC_TWO_STAGE';
  const pastEnd = isPastEndTime(app.end_iso);

  const safeMs = (iso: string) => {
    const parsed = Date.parse(iso);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  historical.push({
    sortMs: safeMs(app.created_at),
    tieOrder: 0,
    item: {
      id: `created-${app.id}`,
      title: 'Pengajuan diterima sistem',
      timestamp: formatWibDateTime(app.created_at),
      actor: app.applicant.full_name,
      description: `Nomor referensi ${app.reference} tercatat pada ${getApprovalRouteLabel(app.approval_route)}.`,
      state: 'completed',
    },
  });

  // Historical revisions (> 1)
  for (const rev of app.revisions ?? []) {
    if (rev.revision_number <= 1) continue;
    historical.push({
      sortMs: safeMs(rev.created_at),
      tieOrder: 1,
      item: {
        id: `rev-${rev.id}`,
        title: `Revisi versi ${rev.revision_number} dikirim`,
        timestamp: formatWibDateTime(rev.created_at),
        actor: app.applicant.full_name,
        description:
          rev.change_summary ||
          rev.recovery_reason ||
          `Pembaruan ruangan ke ${rev.room_name} (${formatWibInterval(rev.start_iso, rev.end_iso)}).`,
        state: 'completed',
      },
    });
  }

  // Chronological decisions
  for (const dec of app.decisions ?? []) {
    let title = 'Pembaruan proses pengajuan';
    let state: TimelineItem['state'] = 'completed';

    if (dec.stage === 'LETTER' && dec.result === 'APPROVED') {
      title = 'Surat disahkan DKKA/Ditmawa';
    } else if (dec.stage === 'LETTER' && dec.result === 'REVISION_REQUIRED') {
      title = 'DKKA/Ditmawa meminta revisi surat';
      state = 'error';
    } else if (dec.stage === 'LETTER' && dec.result === 'REJECTED') {
      title = 'Surat ditolak DKKA/Ditmawa';
      state = 'error';
    } else if (dec.stage === 'BOOKING' && dec.result === 'CONFIRMED') {
      title = 'Booking dikonfirmasi ASUS/pengelola gedung';
    } else if (dec.stage === 'BOOKING' && dec.result === 'REVISION_REQUIRED') {
      title = 'ASUS/pengelola gedung meminta revisi operasional';
      state = 'error';
    } else if (dec.stage === 'BOOKING' && dec.result === 'REJECTED') {
      title = 'Peminjaman ditolak ASUS/pengelola gedung';
      state = 'error';
    } else if (dec.stage === 'FACULTY_ATOMIC' && dec.result === 'CONFIRMED') {
      title = 'Surat disetujui dan booking dikonfirmasi Fakultas';
    } else if (
      dec.stage === 'FACULTY_ATOMIC' &&
      dec.result === 'REVISION_REQUIRED'
    ) {
      title = 'Kemahasiswaan Fakultas meminta revisi';
      state = 'error';
    } else if (dec.stage === 'FACULTY_ATOMIC' && dec.result === 'REJECTED') {
      title = 'Pengajuan ditolak Kemahasiswaan Fakultas';
      state = 'error';
    } else if (dec.stage === 'CANCELLATION') {
      if (dec.result === 'CANCELLATION_REQUESTED') {
        title = 'Permintaan pembatalan booking diajukan';
        state = 'active';
      } else if (dec.result === 'CANCELLED' || dec.result === 'APPROVED') {
        title = 'Pengajuan / booking dibatalkan';
      } else if (dec.result === 'DENIED') {
        title = 'Permintaan pembatalan ditolak pengelola';
      }
    } else if (dec.stage === 'RECOVERY') {
      title = 'Pemulihan jadwal / ruangan diterapkan';
    }

    historical.push({
      sortMs: safeMs(dec.timestamp),
      tieOrder: 2,
      item: {
        id: `dec-${dec.id}`,
        title,
        timestamp: formatWibDateTime(dec.timestamp),
        actor: dec.actor_label,
        description: dec.reason_public || undefined,
        state,
      },
    });
  }

  if (app.submitted_to_building_at) {
    historical.push({
      sortMs: safeMs(app.submitted_to_building_at),
      tieOrder: 3,
      item: {
        id: `submit-bld-${app.id}`,
        title: 'Diteruskan ke pengelola gedung',
        timestamp: formatWibDateTime(app.submitted_to_building_at),
        actor: app.applicant.full_name,
        description: `Pengajuan diteruskan ke ${app.owner_unit_name} untuk pemeriksaan operasional dan konfirmasi jadwal.`,
        state: 'completed',
      },
    });
  }

  historical.sort((a, b) =>
    a.sortMs !== b.sortMs ? a.sortMs - b.sortMs : a.tieOrder - b.tieOrder,
  );

  const items: TimelineItem[] = historical.map((entry) => entry.item);

  // Current active / upcoming milestone indicator
  if (app.request_lifecycle === 'ACTIVE') {
    if (app.cancellation_status === 'REQUESTED') {
      items.push({
        id: 'pending-cancel',
        title: 'Menunggu keputusan pembatalan dari pengelola',
        description:
          'Booking masih berstatus terkonfirmasi dan slot tetap terkunci sampai pengelola memutuskan.',
        state: 'active',
      });
    } else if (app.booking_status === 'CONFIRMED') {
      items.push({
        id: 'confirmed-state',
        title: pastEnd
          ? 'Waktu peminjaman berakhir'
          : 'Booking resmi terkonfirmasi',
        timestamp: app.confirmed_at
          ? formatWibDateTime(app.confirmed_at)
          : undefined,
        description: pastEnd
          ? 'Jadwal peminjaman telah selesai menurut waktu WIB.'
          : 'Ruangan telah resmi terpesan untuk kegiatan Anda.',
        state: 'completed',
      });
    } else if (
      app.letter_status === 'REVISION_REQUIRED' ||
      app.booking_status === 'REVISION_REQUIRED'
    ) {
      items.push({
        id: 'awaiting-revision',
        title: 'Menunggu perbaikan dari pemohon',
        description:
          'Perbarui bagian yang diminta pemeriksa melalui halaman revisi.',
        state: 'active',
      });
    } else if (app.letter_status === 'PENDING_REVIEW') {
      items.push({
        id: 'awaiting-letter',
        title: isPublic
          ? 'Sedang diperiksa oleh Ditmawa'
          : 'Sedang diperiksa oleh Kemahasiswaan Fakultas',
        description: 'Slot ruangan belum terkunci sebelum konfirmasi booking diterbitkan.',
        state: 'active',
      });
      if (isPublic) {
        items.push({
          id: 'future-building',
          title: 'Tahap berikutnya: Ajukan ke pengelola gedung',
          description:
            'Tersedia setelah surat disetujui oleh Ditmawa.',
          state: 'future',
        });
      }
    } else if (
      isPublic &&
      app.letter_status === 'APPROVED' &&
      app.booking_status === 'NOT_SUBMITTED'
    ) {
      items.push({
        id: 'awaiting-building-submit',
        title: 'Menunggu pengiriman ke pengelola gedung',
        description:
          'Surat telah disetujui Ditmawa, namun peminjaman ruangan belum dikonfirmasi. Lanjutkan ke pengelola gedung.',
        state: 'active',
      });
    } else if (app.booking_status === 'PENDING') {
      items.push({
        id: 'awaiting-booking-confirm',
        title: 'Menunggu konfirmasi pengelola fasilitas',
        description: `Pengajuan sedang ditinjau oleh ${app.owner_unit_name}.`,
        state: 'active',
      });
    }
  }

  return items;
}

export function PrivateDetailView({
  application: app,
  onRefresh,
}: PrivateDetailViewProps) {
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const primaryStatus = resolvePrimaryApplicantStatus(app);
  const pastEnd = isPastEndTime(app.end_iso);
  const timelineItems = React.useMemo(() => buildTimelineItems(app), [app]);

  const activeDocs = (app.documents ?? []).filter((d) => d.is_active);
  const canSubmitBuilding = app.allowed_actions.includes('SUBMIT_TO_BUILDING');
  const canRevise = app.allowed_actions.includes('REVISE_APPLICATION');
  const hasOpenOffer = app.allowed_actions.includes('VIEW_OFFERS');
  const canRecover = app.allowed_actions.includes('RECOVER_APPLICATION');
  const canCancelDirect = app.allowed_actions.includes('CANCEL_APPLICATION');
  const canRequestCancel = app.allowed_actions.includes('REQUEST_CANCELLATION');

  const handleCancelClick = () => {
    const isConfirmed = app.booking_status === 'CONFIRMED';
    openOverlay('cancel-request', {
      reference: app.reference,
      eventName: app.event_name,
      roomName: app.room_name,
      startIso: app.start_iso,
      endIso: app.end_iso,
      isConfirmedBooking: isConfirmed,
      onStaleConflict: onRefresh,
      onConfirmCancel: async (reason) => {
        await api.guest.cancelApplication({
          expected_version: app.version,
          reason,
        });
        await onRefresh();
        toast({
          tone: isConfirmed ? 'warning' : 'info',
          title: isConfirmed
            ? 'Permintaan pembatalan terkirim'
            : 'Pengajuan dibatalkan',
          message: isConfirmed
            ? 'Booking tetap terkonfirmasi sampai pengelola fasilitas memutuskan.'
            : `Pengajuan ${app.reference} telah ditutup.`,
        });
        headingRef.current?.focus();
      },
    });
  };

  // Next Action Card tone & primary CTA strictly aligned with PRD §4.3 + allowed_actions
  const nextActionTone =
    primaryStatus.tone === 'success' ||
    primaryStatus.tone === 'info' ||
    primaryStatus.tone === 'warning' ||
    primaryStatus.tone === 'danger' ||
    primaryStatus.tone === 'revision'
      ? primaryStatus.tone
      : 'neutral';

  return (
    <div className="mx-auto max-w-[var(--public-max)] space-y-6 px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
      <Breadcrumb
        items={[
          { label: 'Beranda', href: '/' },
          { label: 'Lacak Pengajuan', href: '/lacak' },
          { label: app.reference },
        ]}
      />

      {/* Header */}
      <div className="space-y-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-secondary)]">
              <span className="mono-ref font-semibold text-[var(--text-primary)]">
                {app.reference}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular">Versi {app.active_revision_number}</span>
              <span aria-hidden="true">·</span>
              <span>{getFacilityTypeLabel(app.facility_type)}</span>
            </div>

            <h1
              ref={headingRef}
              tabIndex={-1}
              className="page-title break-words text-[var(--text-primary)] focus:outline-none"
            >
              {app.event_name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[14px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {app.room_name} · {app.building_name}
                </span>
              </span>
              <span className="tabular inline-flex items-center gap-1.5">
                <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formatWibInterval(app.start_iso, app.end_iso)}</span>
              </span>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void onRefresh()}
          >
            Muat Ulang
          </Button>
        </div>

        {/* STRICTLY SEPARATED STATUS BADGES (Surat vs Booking + Conflict + Cancellation + Derived Past End) */}
        <div
          className="flex flex-wrap items-center gap-2"
          aria-label="Status pengajuan"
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
          <StatusBadge
            kind="cancellation"
            value={app.cancellation_status}
            hideWhenNone
          />
          {app.booking_status === 'CONFIRMED' && pastEnd ? (
            <ToneBadge
              tone="neutral"
              icon="Archive"
              label="Waktu peminjaman berakhir"
            />
          ) : null}
          {hasOpenOffer ? (
            <StatusBadge kind="offer" value="OPEN" />
          ) : null}
        </div>
      </div>

      {/* Prominent "Langkah berikutnya" card */}
      <section aria-label="Langkah berikutnya">
        <Card padding="lg" elevated className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 className="heading-4 text-[var(--text-primary)]">
                Langkah berikutnya
              </h2>
              <p className="text-[14px] leading-[22px] text-[var(--text-primary)]">
                {primaryStatus.code === 'LETTER_APPROVED_AWAITING_BUILDING_SUBMIT'
                  ? 'Surat telah disahkan. Alokasi ruangan belum dikonfirmasi oleh ASUS. Lanjutkan pengajuan ke pengelola gedung agar jadwal ruangan dapat diperiksa.'
                  : primaryStatus.nextStepHint}
              </p>
            </div>
            <ToneBadge
              tone={primaryStatus.tone}
              icon={primaryStatus.icon}
              label={primaryStatus.label}
            />
          </div>

          {app.latest_public_reason ? (
            <AlertBanner
              tone={nextActionTone}
              title="Catatan terbaru dari petugas"
              description={app.latest_public_reason}
            />
          ) : null}

          {app.conflict_state === 'POTENTIAL' &&
          primaryStatus.code !== 'SLOT_UNAVAILABLE' &&
          app.request_lifecycle === 'ACTIVE' &&
          app.booking_status !== 'CONFIRMED' ? (
            <AlertBanner
              tone="warning"
              title="Ada permohonan lain untuk waktu ini. Slot belum dipesan."
              description="Pengelola fasilitas dapat menawarkan alternatif ruangan atau jadwal apabila terjadi bentrok."
            />
          ) : null}

          {app.requested_revision_fields &&
          app.requested_revision_fields.length > 0 &&
          (app.letter_status === 'REVISION_REQUIRED' ||
            app.booking_status === 'REVISION_REQUIRED') ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--revision-border)]/30 bg-[var(--revision-bg)] px-4 py-3 text-[13px] text-[var(--revision-fg)]">
              <p className="font-semibold">Bagian yang diminta untuk direvisi:</p>
              <ul className="mt-1 list-disc pl-5">
                {app.requested_revision_fields.map((field) => (
                  <li key={field}>{getRevisionFieldLabel(field)}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Action buttons driven strictly by allowed_actions & PRD §4.3 priority */}
          {(() => {
            const slotUnavailablePriority =
              primaryStatus.code === 'SLOT_UNAVAILABLE' &&
              (hasOpenOffer || canRecover);
            const alternativesIsPrimary =
              slotUnavailablePriority ||
              ((hasOpenOffer || canRecover) && !canSubmitBuilding && !canRevise);
            const submitBuildingIsPrimary =
              canSubmitBuilding && !slotUnavailablePriority && !canRevise;

            return (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {canRevise ? (
                  <Link
                    href={`/pengajuan/${app.id}/revisi`}
                    className="btn btn-primary min-h-[44px]"
                  >
                    <FilePenLine className="h-4 w-4" aria-hidden="true" />
                    <span>Perbaiki Pengajuan</span>
                  </Link>
                ) : null}

                {slotUnavailablePriority ? (
                  <Link
                    href={`/pengajuan/${app.id}/alternatif`}
                    className="btn btn-primary min-h-[44px]"
                  >
                    <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {hasOpenOffer
                        ? 'Lihat Tawaran Alternatif'
                        : 'Lihat Alternatif'}
                    </span>
                  </Link>
                ) : null}

                {canSubmitBuilding ? (
                  <Link
                    href={`/pengajuan/${app.id}/ajukan-gedung`}
                    className={[
                      'btn min-h-[44px]',
                      submitBuildingIsPrimary ? 'btn-primary' : 'btn-secondary',
                    ].join(' ')}
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Ajukan ke Pengelola Gedung</span>
                  </Link>
                ) : null}

                {(hasOpenOffer || canRecover) && !slotUnavailablePriority ? (
                  <Link
                    href={`/pengajuan/${app.id}/alternatif`}
                    className={[
                      'btn min-h-[44px]',
                      alternativesIsPrimary ? 'btn-primary' : 'btn-secondary',
                    ].join(' ')}
                  >
                    <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {hasOpenOffer
                        ? 'Lihat Tawaran Alternatif'
                        : 'Lihat Alternatif'}
                    </span>
                  </Link>
                ) : null}

                {app.booking_status === 'CONFIRMED' ? (
                  <Link
                    href={`/pengajuan/${app.id}/bukti`}
                    className="btn btn-primary min-h-[44px]"
                  >
                    <FileCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Lihat Bukti & Dokumen</span>
                  </Link>
                ) : (
                  <Link
                    href={`/pengajuan/${app.id}/bukti`}
                    className="btn btn-secondary min-h-[44px]"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    <span>Bukti & Dokumen</span>
                  </Link>
                )}

                {app.request_lifecycle === 'CLOSED' ? (
                  <Link
                    href="/pengajuan/baru"
                    className="btn btn-primary min-h-[44px]"
                  >
                    <span>Buat Pengajuan Baru</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            );
          })()}
        </Card>
      </section>

      {/* Main 8/4 content layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <SectionCard
            title="Riwayat & Tahapan Pengajuan"
            description="Catatan kronologis versi dan keputusan dalam zona waktu WIB. Waktu tercatat adalah histori pengajuan, bukan aturan otomatis siapa cepat pasti mendapat ruangan."
          >
            <Timeline items={timelineItems} />
          </SectionCard>

          <SectionCard
            title="Dokumen Aktif"
            description="Dokumen terlampir yang berlaku pada versi aktif pengajuan."
            action={
              <Link
                href={`/pengajuan/${app.id}/bukti`}
                className="btn btn-ghost min-h-[44px] text-[13px]"
              >
                <span>Semua Bukti & Versi</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
          >
            {activeDocs.length > 0 ? (
              <div className="space-y-3">
                {activeDocs.map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    document={doc}
                    onPreview={(target) =>
                      openOverlay('document-viewer', {
                        mode: 'private-document',
                        documentId: target.id,
                        title: target.label,
                        documentType: target.kind,
                        version: target.version,
                        filename: target.filename,
                      })
                    }
                  />
                ))}
              </div>
            ) : (
              <p className="text-[14px] text-[var(--text-secondary)]">
                Belum ada berkas terlampir pada pengajuan ini.
              </p>
            )}
          </SectionCard>
        </div>

        <aside className="min-w-0 space-y-6 lg:col-span-4">
          <SectionCard title="Ringkasan Kegiatan & Fasilitas">
            <KeyValueList
              columns={1}
              items={[
                {
                  label: 'Jalur Persetujuan',
                  value: getApprovalRouteLabel(app.approval_route),
                },
                {
                  label: 'Unit Pengelola',
                  value: app.owner_unit_name,
                },
                {
                  label: 'Jenis Kegiatan',
                  value: EVENT_CATEGORY_LABELS[app.event_category],
                },
                {
                  label: 'Perkiraan Peserta',
                  value: formatCapacity(app.participant_count),
                },
                {
                  label: 'Perlengkapan Wajib',
                  value:
                    app.required_amenities.length > 0
                      ? app.required_amenities.join(', ')
                      : 'Tidak ada persyaratan khusus',
                },
                {
                  label: 'Deskripsi Kegiatan',
                  value: app.event_description,
                },
                ...(app.notes
                  ? [{ label: 'Catatan Pemohon', value: app.notes }]
                  : []),
              ]}
            />
          </SectionCard>

          <SectionCard title="Data Pemohon">
            <KeyValueList
              columns={1}
              items={[
                { label: 'Nama Pemohon', value: app.applicant.full_name },
                {
                  label: 'NIM / Identitas',
                  value: app.applicant.identity_number || '—',
                  monospace: Boolean(app.applicant.identity_number),
                },
                {
                  label: 'Kategori',
                  value: APPLICANT_CATEGORY_LABELS[app.applicant.category],
                },
                {
                  label: 'Organisasi / Unit',
                  value: app.applicant.organization_name || '—',
                },
                { label: 'Email', value: app.applicant.email },
                { label: 'Nomor Kontak', value: app.applicant.phone_number || '—' },
              ]}
            />
          </SectionCard>

          <SectionCard title="Tindakan Lainnya">
            <div className="flex flex-col gap-2.5">
              {canCancelDirect || canRequestCancel ? (
                <Button
                  variant="danger"
                  fullWidth
                  leadingIcon={<Ban className="h-4 w-4" />}
                  onClick={handleCancelClick}
                >
                  {canRequestCancel
                    ? 'Ajukan Pembatalan Booking'
                    : 'Batalkan Pengajuan'}
                </Button>
              ) : null}

              <Button
                variant="secondary"
                fullWidth
                leadingIcon={<HelpCircle className="h-4 w-4" />}
                onClick={() => openOverlay('access-help', { mode: 'guest' })}
              >
                Bantuan Akses Privat
              </Button>

              <Link
                href="/lacak"
                className="btn btn-ghost min-h-[44px] w-full justify-center"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Lacak Pengajuan Lain</span>
              </Link>
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
