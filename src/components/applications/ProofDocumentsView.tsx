'use client';

// PRD Ref: P14, M01; Design Ref: §9, §12.1, §16.2
// Private proofs & documents hub with 4 tabs (Dokumen Pengajuan, Surat ACC,
// Ringkasan Booking, Versi Sebelumnya), authorized M01 preview/download,
// historical watermarks, and honest "Belum tersedia" when unissued.

import * as React from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowLeft,
  CalendarCheck,
  FileCheck,
  FileText,
  History,
  Printer,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import {
  formatCapacity,
  formatWibDateTime,
  formatWibInterval,
  isPastEndTime,
} from '@/lib/ui/date-time';
import type { Application, ApplicationDocument } from '@/types/domain';
import { PanelPresence } from '@/components/motion/content-transition';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Card,
  DocumentCard,
  EmptyState,
  KeyValueList,
  StatusBadge,
  Tabs,
  ToneBadge,
} from '@/components/ui';
import {
  getApprovalRouteLabel,
  getFacilityTypeLabel,
} from './applicant-helpers';

export interface ProofDocumentsViewProps {
  application: Application;
}

export function ProofDocumentsView({
  application: app,
}: ProofDocumentsViewProps) {
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = React.useState('dokumen');
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);

  const allDocs = app.documents ?? [];
  const activeSubmissionDocs = allDocs.filter(
    (d) => d.is_active && d.kind !== 'bukti_acc_ditmawa',
  );
  const activeAccDocs = allDocs.filter(
    (d) => d.is_active && d.kind === 'bukti_acc_ditmawa',
  );
  const historicalDocs = allDocs.filter((d) => !d.is_active);
  const pastRevisions = [...(app.revisions ?? [])]
    .filter((r) => r.revision_number < app.active_revision_number)
    .sort((a, b) => b.revision_number - a.revision_number);

  const pastEnd = isPastEndTime(app.end_iso);
  const isLetterApprovedActive =
    app.letter_status === 'APPROVED' && app.request_lifecycle !== 'CLOSED';
  const isHistoricalClosed = app.request_lifecycle === 'CLOSED';

  const handlePreview = (doc: ApplicationDocument) => {
    openOverlay('document-viewer', {
      mode: 'private-document',
      documentId: doc.id,
      title: doc.label,
      documentType: doc.kind,
      version: doc.version,
      filename: doc.filename,
    });
  };

  const handleDownload = async (doc: ApplicationDocument) => {
    setDownloadingId(doc.id);
    try {
      const grant = await api.documents.requestAccess(doc.id);
      const anchor = document.createElement('a');
      anchor.href = grant.blob_url;
      anchor.download = grant.filename;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => {
        if (grant.blob_url.startsWith('blob:')) {
          URL.revokeObjectURL(grant.blob_url);
        }
      }, 5000);
    } catch (err: unknown) {
      toast({
        tone: 'danger',
        title: 'Unduhan belum berhasil',
        message:
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Gagal mendapatkan akses unduhan terotorisasi.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const letterDecision = (app.decisions ?? []).find(
    (d) =>
      (d.stage === 'LETTER' && d.result === 'APPROVED') ||
      (d.stage === 'FACULTY_ATOMIC' && d.result === 'CONFIRMED'),
  );

  const bookingDecision = (app.decisions ?? []).find(
    (d) =>
      (d.stage === 'BOOKING' && d.result === 'CONFIRMED') ||
      (d.stage === 'FACULTY_ATOMIC' && d.result === 'CONFIRMED'),
  );

  return (
    <div className="mx-auto max-w-[var(--public-max)] space-y-6 px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
      <Breadcrumb
        items={[
          { label: 'Beranda', href: '/' },
          { label: app.reference, href: `/pengajuan/${app.id}` },
          { label: 'Bukti & Dokumen Privat' },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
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
            {isHistoricalClosed ? (
              <ToneBadge
                tone="neutral"
                icon="Archive"
                label="Arsip Historis"
              />
            ) : null}
          </div>
          <h1 className="page-title text-[var(--text-primary)]">
            Bukti & Dokumen Privat
          </h1>
          <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
            {app.reference} · {app.event_name}. Seluruh pratinjau dan unduhan
            memakai tautan terotorisasi jangka pendek.
          </p>
        </div>

        <Link
          href={`/pengajuan/${app.id}`}
          className="btn btn-secondary no-print min-h-[44px]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Detail</span>
        </Link>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        ariaLabel="Kategori bukti dan dokumen"
        items={[
          {
            value: 'dokumen',
            label: 'Dokumen Pengajuan',
            count: activeSubmissionDocs.length,
          },
          {
            value: 'acc',
            label: 'Surat ACC',
            count:
              app.letter_status === 'APPROVED'
                ? Math.max(1, activeAccDocs.length)
                : 0,
          },
          {
            value: 'booking',
            label: 'Ringkasan Booking',
            count: app.booking_status === 'CONFIRMED' ? 1 : 0,
          },
          {
            value: 'versi',
            label: 'Versi Sebelumnya',
            count: historicalDocs.length + pastRevisions.length,
          },
        ]}
      />

      <PanelPresence panelKey={activeTab}>
        {/* TAB 1: DOKUMEN PENGAJUAN */}
        {activeTab === 'dokumen' ? (
          <div className="space-y-3">
            {activeSubmissionDocs.length > 0 ? (
              activeSubmissionDocs.map((doc) => (
                <DocumentCard
                  key={doc.id}
                  document={doc}
                  historical={isHistoricalClosed}
                  downloadPending={downloadingId === doc.id}
                  onPreview={handlePreview}
                  onDownload={(d) => void handleDownload(d)}
                />
              ))
            ) : (
              <EmptyState
                icon={<FileText className="h-7 w-7" />}
                title="Belum tersedia"
                description="Tidak ada dokumen pengajuan aktif yang terlampir pada versi saat ini."
              />
            )}
          </div>
        ) : null}

        {/* TAB 2: SURAT ACC */}
        {activeTab === 'acc' ? (
          <div className="space-y-4">
            {app.letter_status === 'APPROVED' ? (
              <>
                {app.booking_status !== 'CONFIRMED' ? (
                  <AlertBanner
                    tone="info"
                    title="Surat disetujui — belum merupakan bukti booking"
                    description="Catatan ini membuktikan persetujuan surat administrasi saja. Konfirmasi peminjaman ruangan baru berlaku setelah pengelola fasilitas mengonfirmasi jadwal."
                  />
                ) : null}

                {isHistoricalClosed ? (
                  <AlertBanner
                    tone="neutral"
                    title="Catatan Historis — Pengajuan Ditutup"
                    description="Persetujuan surat berikut tercatat sebagai riwayat pada pengajuan yang telah ditutup/dibatalkan."
                  />
                ) : null}

                <Card padding="lg" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <FileCheck
                        className="h-5 w-5 text-[var(--info-fg)]"
                        aria-hidden="true"
                      />
                      <h2 className="heading-4 text-[var(--text-primary)]">
                        Catatan Persetujuan Surat
                      </h2>
                    </div>
                    <ToneBadge
                      tone={isLetterApprovedActive ? 'info' : 'neutral'}
                      icon={isLetterApprovedActive ? 'FileCheck' : 'Archive'}
                      label={
                        isLetterApprovedActive
                          ? 'Surat disetujui'
                          : 'Riwayat historis'
                      }
                    />
                  </div>

                  <KeyValueList
                    columns={2}
                    items={[
                      {
                        label: 'Nomor Referensi',
                        value: app.reference,
                        monospace: true,
                      },
                      {
                        label: 'Revisi Disetujui',
                        value: `Versi ${app.active_revision_number}`,
                      },
                      {
                        label: 'Jalur Persetujuan',
                        value: getApprovalRouteLabel(app.approval_route),
                      },
                      {
                        label: 'Waktu Persetujuan (WIB)',
                        value: letterDecision
                          ? formatWibDateTime(letterDecision.timestamp)
                          : formatWibDateTime(app.updated_at),
                      },
                      {
                        label: 'Disetujui Oleh',
                        value: letterDecision?.actor_label ?? app.owner_unit_name,
                      },
                      {
                        label: 'Catatan Publik',
                        value:
                          letterDecision?.reason_public ||
                          'Kelengkapan surat dinyatakan memenuhi syarat.',
                      },
                    ]}
                  />

                  <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
                    <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                      Ringkasan pratinjau sistem AlurRuang.
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<Printer className="h-4 w-4" />}
                      onClick={() => window.print()}
                    >
                      Cetak Ringkasan
                    </Button>
                  </div>
                </Card>

                {activeAccDocs.length > 0 ? (
                  <div className="space-y-3">
                    {activeAccDocs.map((doc) => (
                      <DocumentCard
                        key={doc.id}
                        document={doc}
                        historical={isHistoricalClosed}
                        downloadPending={downloadingId === doc.id}
                        onPreview={handlePreview}
                        onDownload={(d) => void handleDownload(d)}
                      />
                    ))}
                  </div>
                ) : null}
              </>
            ) : (
              <EmptyState
                icon={<FileCheck className="h-7 w-7" />}
                title="Belum tersedia"
                description="Surat persetujuan belum diterbitkan pada versi aktif pengajuan ini."
              />
            )}
          </div>
        ) : null}

        {/* TAB 3: RINGKASAN BOOKING */}
        {activeTab === 'booking' ? (
          <div className="space-y-4">
            {app.booking_status === 'CONFIRMED' ? (
              <>
                {app.cancellation_status === 'REQUESTED' ? (
                  <AlertBanner
                    tone="warning"
                    title="Permintaan pembatalan sedang menunggu keputusan"
                    description="Booking masih berstatus terkonfirmasi sampai pengelola fasilitas menyetujui pembatalan."
                  />
                ) : null}

                <Card padding="lg" elevated className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                    <div className="flex items-center gap-2.5">
                      <CalendarCheck
                        className="h-5 w-5 text-[var(--success-fg)]"
                        aria-hidden="true"
                      />
                      <h2 className="heading-4 text-[var(--text-primary)]">
                        Ringkasan Booking Terkonfirmasi
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge kind="booking" value="CONFIRMED" />
                      {pastEnd ? (
                        <ToneBadge
                          tone="neutral"
                          icon="Archive"
                          label="Waktu peminjaman berakhir"
                        />
                      ) : null}
                    </div>
                  </div>

                  <KeyValueList
                    columns={2}
                    items={[
                      {
                        label: 'Nomor Referensi',
                        value: app.reference,
                        monospace: true,
                      },
                      { label: 'Nama Kegiatan', value: app.event_name },
                      {
                        label: 'Gedung & Ruangan',
                        value: `${app.room_name} · ${app.building_name}`,
                      },
                      {
                        label: 'Jadwal Peminjaman (WIB)',
                        value: formatWibInterval(app.start_iso, app.end_iso),
                      },
                      {
                        label: 'Unit Pengelola',
                        value: `${app.owner_unit_name} (${getFacilityTypeLabel(app.facility_type)})`,
                      },
                      {
                        label: 'Jumlah Peserta',
                        value: formatCapacity(app.participant_count),
                      },
                      {
                        label: 'Pemohon',
                        value: `${app.applicant.full_name}${app.applicant.organization_name ? ` · ${app.applicant.organization_name}` : ''}`,
                      },
                      {
                        label: 'Dikonfirmasi Pada (WIB)',
                        value: app.confirmed_at
                          ? formatWibDateTime(app.confirmed_at)
                          : bookingDecision
                            ? formatWibDateTime(bookingDecision.timestamp)
                            : '—',
                      },
                    ]}
                  />

                  <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
                    <p className="m-0 text-[12px] text-[var(--text-secondary)]">
                      Ringkasan konfirmasi booking sistem AlurRuang.
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<Printer className="h-4 w-4" />}
                      onClick={() => window.print()}
                    >
                      Cetak Ringkasan
                    </Button>
                  </div>
                </Card>
              </>
            ) : app.booking_status === 'CANCELLED' ? (
              <Card padding="lg" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Archive
                      className="h-5 w-5 text-[var(--neutral-fg)]"
                      aria-hidden="true"
                    />
                    <h2 className="heading-4 text-[var(--text-primary)]">
                      Arsip Historis — Booking Dibatalkan
                    </h2>
                  </div>
                  <StatusBadge kind="booking" value="CANCELLED" />
                </div>
                <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                  Pengajuan ini telah dibatalkan dan tidak lagi berlaku sebagai
                  izin penggunaan ruangan.
                </p>
              </Card>
            ) : (
              <EmptyState
                icon={<CalendarCheck className="h-7 w-7" />}
                title="Belum tersedia"
                description={
                  app.letter_status === 'APPROVED'
                    ? 'Surat telah disetujui, namun ringkasan booking baru tersedia setelah pengelola fasilitas mengonfirmasi jadwal ruangan.'
                    : 'Ringkasan booking hanya diterbitkan setelah pengajuan mendapat konfirmasi resmi dari pengelola fasilitas.'
                }
              />
            )}
          </div>
        ) : null}

        {/* TAB 4: VERSI SEBELUMNYA */}
        {activeTab === 'versi' ? (
          <div className="space-y-5">
            {historicalDocs.length === 0 && pastRevisions.length === 0 ? (
              <EmptyState
                icon={<History className="h-7 w-7" />}
                title="Belum tersedia"
                description="Belum ada dokumen atau revisi versi sebelumnya untuk pengajuan ini."
              />
            ) : (
              <>
                {historicalDocs.length > 0 ? (
                  <div className="space-y-3">
                    <h2 className="heading-4 text-[var(--text-primary)]">
                      Dokumen Versi Sebelumnya (Historis)
                    </h2>
                    {historicalDocs.map((doc) => (
                      <DocumentCard
                        key={doc.id}
                        document={doc}
                        historical
                        downloadPending={downloadingId === doc.id}
                        onPreview={handlePreview}
                        onDownload={(d) => void handleDownload(d)}
                      />
                    ))}
                  </div>
                ) : null}

                {pastRevisions.length > 0 ? (
                  <div className="space-y-3">
                    <h2 className="heading-4 text-[var(--text-primary)]">
                      Riwayat Revisi Data
                    </h2>
                    <div className="space-y-3">
                      {pastRevisions.map((rev) => (
                        <Card key={rev.id} padding="md" className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                              Revisi Versi {rev.revision_number} · {rev.event_name}
                            </p>
                            <ToneBadge
                              tone="neutral"
                              icon="Archive"
                              label={`Tercatat ${formatWibDateTime(rev.created_at)}`}
                            />
                          </div>
                          <p className="tabular text-[13px] text-[var(--text-secondary)]">
                            {rev.room_name} ({rev.building_name}) ·{' '}
                            {formatWibInterval(rev.start_iso, rev.end_iso)} ·{' '}
                            {formatCapacity(rev.participant_count)}
                          </p>
                          {rev.change_summary ? (
                            <p className="text-[13px] text-[var(--text-primary)]">
                              {rev.change_summary}
                            </p>
                          ) : null}
                        </Card>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </PanelPresence>
    </div>
  );
}
