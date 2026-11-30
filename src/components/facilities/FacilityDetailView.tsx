'use client';

// Shared facility detail view used on /fasilitas/[slug] (P03) and inside FacilityQuickViewModal.
// PRD Ref: P03, M01, M02; Design Ref: §4.1, §8.2, §9, §10

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Ban,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Info,
  MapPin,
  Maximize2,
  School,
  ShieldCheck,
  TriangleAlert,
  Users,
} from 'lucide-react';
import {
  api,
  isApiError,
  type PublicAvailabilityEntry,
  type PublicFacilityItem,
} from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatBytes,
  formatCapacity,
  formatWibInterval,
  intervalsOverlap,
  isPastEndTime,
  toWibIso,
} from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '@/components/overlays/OverlayHost';
import type {
  FacilityQuickViewModalProps,
  OverlayInjectedProps,
} from '@/components/overlays/registry';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Card,
  DateTimePicker,
  ErrorState,
  KeyValueList,
  SectionCard,
  Skeleton,
  ToneBadge,
} from '@/components/ui';
import type { ApplicantCategory, OpeningHourWindow } from '@/types/domain';
import {
  buildFacilitySchematicDataUri,
  GeometricFacilityPlaceholder,
} from './GeometricFacilityPlaceholder';

const DAY_ORDER: Array<{ dow: OpeningHourWindow['day_of_week']; label: string }> = [
  { dow: 1, label: 'Senin' },
  { dow: 2, label: 'Selasa' },
  { dow: 3, label: 'Rabu' },
  { dow: 4, label: 'Kamis' },
  { dow: 5, label: 'Jumat' },
  { dow: 6, label: 'Sabtu' },
  { dow: 0, label: 'Minggu' },
];

const APPLICANT_CATEGORY_LABELS: Record<ApplicantCategory, string> = {
  UKM: 'Unit Kegiatan Mahasiswa (UKM)',
  ORMAWA: 'Organisasi Kemahasiswaan (Ormawa)',
  MAHASISWA_MANDIRI: 'Mahasiswa Mandiri (Konsultasi ASUS)',
  MAHASISWA: 'Mahasiswa (Berafiliasi)',
  UNIT_INTERNAL: 'Unit Internal Kampus',
};

function getTodayWibDate(): string {
  const parts = extractWibDateAndTime(new Date().toISOString());
  return parts?.date ?? '2026-12-01';
}

function getWibDayOfWeek(dateYmd: string): OpeningHourWindow['day_of_week'] {
  const d = new Date(`${dateYmd}T12:00:00+07:00`);
  return d.getUTCDay() as OpeningHourWindow['day_of_week'];
}

export interface EvaluatedSlot {
  status:
    | 'IDLE'
    | 'INVALID_RANGE'
    | 'LOADING'
    | 'ERROR'
    | 'PAST'
    | 'CLOSED'
    | 'CONFIRMED'
    | 'BLOCKED'
    | 'PENDING'
    | 'AVAILABLE';
  reason?: string;
  pendingCount: number;
  startIso?: string;
  endIso?: string;
}

export interface FacilityDetailViewProps {
  slug: string;
  embeddedInModal?: boolean;
  initialDate?: string;
  initialStartTime?: string;
  initialEndTime?: string;
  onCloseModal?: () => void;
  onNotFound?: () => void;
  onFacilityLoaded?: (facility: PublicFacilityItem) => void;
}

export function FacilityDetailView({
  slug,
  embeddedInModal = false,
  initialDate = '',
  initialStartTime = '',
  initialEndTime = '',
  onCloseModal,
  onNotFound,
  onFacilityLoaded,
}: FacilityDetailViewProps) {
  const router = useRouter();
  const { openOverlay } = useOverlay();

  const [facility, setFacility] = React.useState<PublicFacilityItem | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [isNotFoundState, setIsNotFoundState] = React.useState(false);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Embedded WIB slot checker state
  const [dateValue, setDateValue] = React.useState(initialDate);
  const [startTime, setStartTime] = React.useState(initialStartTime);
  const [endTime, setEndTime] = React.useState(initialEndTime);
  const [dayEntries, setDayEntries] = React.useState<PublicAvailabilityEntry[]>([]);
  const [availLoading, setAvailLoading] = React.useState(false);
  const [availError, setAvailError] = React.useState<string | null>(null);
  const [todayWib, setTodayWib] = React.useState('');

  React.useEffect(() => {
    setTodayWib(getTodayWibDate());
  }, []);

  const onNotFoundRef = React.useRef(onNotFound);
  const onLoadedRef = React.useRef(onFacilityLoaded);
  React.useEffect(() => {
    onNotFoundRef.current = onNotFound;
    onLoadedRef.current = onFacilityLoaded;
  }, [onNotFound, onFacilityLoaded]);

  // Subscribe to live local engine mutations
  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  // Load facility detail
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);
    setIsNotFoundState(false);

    api.public
      .getFacilityBySlug(slug)
      .then((res) => {
        if (cancelled) return;
        setFacility(res.data);
        onLoadedRef.current?.(res.data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isApiError(err) && err.status === 404) {
          setIsNotFoundState(true);
          onNotFoundRef.current?.();
          return;
        }
        setErrorMessage(
          isApiError(err)
            ? err.message
            : 'Informasi fasilitas tidak dapat dimuat saat ini.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [slug, refreshTick]);

  // Load live public availability for the selected WIB date
  React.useEffect(() => {
    if (!facility || !dateValue) {
      setDayEntries([]);
      setAvailError(null);
      setAvailLoading(false);
      return;
    }

    let cancelled = false;
    setAvailLoading(true);
    setAvailError(null);

    api.public
      .getAvailability({
        room_id: facility.id,
        date_from: `${dateValue}T00:00:00+07:00`,
        date_to: `${dateValue}T23:59:59+07:00`,
      })
      .then((res) => {
        if (cancelled) return;
        setDayEntries(res.entries);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setAvailError(
          isApiError(err)
            ? err.message
            : 'Gagal memeriksa ketersediaan jadwal ruangan.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setAvailLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [facility, dateValue, refreshTick]);

  const evaluatedSlot: EvaluatedSlot = React.useMemo(() => {
    if (!facility || !dateValue || !startTime || !endTime) {
      return { status: 'IDLE', pendingCount: 0 };
    }
    if (startTime >= endTime) {
      return {
        status: 'INVALID_RANGE',
        reason: 'Jam selesai harus lebih akhir daripada jam mulai (WIB).',
        pendingCount: 0,
      };
    }
    if (availLoading) {
      return { status: 'LOADING', pendingCount: 0 };
    }
    if (availError) {
      return { status: 'ERROR', reason: availError, pendingCount: 0 };
    }

    const startIso = toWibIso(dateValue, startTime);
    const endIso = toWibIso(dateValue, endTime);

    if (isPastEndTime(startIso)) {
      return {
        status: 'PAST',
        reason: 'Waktu mulai sudah berlalu menurut waktu WIB.',
        pendingCount: 0,
        startIso,
        endIso,
      };
    }

    const dow = getWibDayOfWeek(dateValue);
    const window = facility.policy.opening_hours.find((w) => w.day_of_week === dow);
    if (!window || !window.is_open) {
      return {
        status: 'CLOSED',
        reason: 'Ruangan tutup pada hari yang dipilih.',
        pendingCount: 0,
        startIso,
        endIso,
      };
    }
    if (startTime < window.open_time || endTime > window.close_time) {
      return {
        status: 'CLOSED',
        reason: `Jadwal berada di luar jam operasional (${window.open_time.replace(':', '.')}–${window.close_time.replace(':', '.')} WIB).`,
        pendingCount: 0,
        startIso,
        endIso,
      };
    }

    const buffer = facility.policy.buffer_minutes;
    const overlapping = dayEntries.filter((entry) =>
      intervalsOverlap(startIso, endIso, entry.start_iso, entry.end_iso, buffer),
    );

    const blocked = overlapping.find((e) => e.state === 'BLOCKED');
    if (blocked) {
      return {
        status: 'BLOCKED',
        reason:
          blocked.label_public && blocked.label_public !== 'Tidak tersedia'
            ? `Slot diblokir pengelola (${blocked.label_public}).`
            : 'Slot sedang tidak tersedia atau diblokir operasional.',
        pendingCount: 0,
        startIso,
        endIso,
      };
    }

    const confirmed = overlapping.find((e) => e.state === 'CONFIRMED');
    if (confirmed) {
      return {
        status: 'CONFIRMED',
        reason: 'Slot sudah terpesan oleh jadwal terkonfirmasi.',
        pendingCount: 0,
        startIso,
        endIso,
      };
    }

    const pendingTotal = overlapping
      .filter((e) => e.state === 'PENDING')
      .reduce((sum, e) => sum + Math.max(1, e.pending_count), 0);

    if (pendingTotal > 0) {
      return {
        status: 'PENDING',
        reason: `Terdapat ${pendingTotal} pengajuan lain pada rentang waktu ini. Anda tetap dapat mengajukan, namun jadwal belum terkunci.`,
        pendingCount: pendingTotal,
        startIso,
        endIso,
      };
    }

    return {
      status: 'AVAILABLE',
      reason: 'Slot tersedia untuk diajukan (belum terkunci sebelum konfirmasi).',
      pendingCount: 0,
      startIso,
      endIso,
    };
  }, [facility, dateValue, startTime, endTime, availLoading, availError, dayEntries]);

  const handleOpenPhotoViewer = () => {
    if (!facility) return;
    const src =
      facility.photo_url ||
      buildFacilitySchematicDataUri(
        facility.name,
        facility.facility_type,
        facility.building.code,
      );
    openOverlay('document-viewer', {
      mode: 'public-photo',
      title: facility.name,
      subtitle: `${facility.building.name} · Kapasitas ${formatCapacity(facility.capacity)}`,
      src,
      alt: facility.photo_alt || `Pratinjau visual ${facility.name}`,
    });
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Memuat detail fasilitas">
        <Skeleton className="h-6 w-56" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-8">
            <Skeleton className="aspect-[16/9] w-full rounded-[var(--radius-lg)]" />
            <Skeleton className="h-40 w-full rounded-[var(--radius-lg)]" />
            <Skeleton className="h-56 w-full rounded-[var(--radius-lg)]" />
          </div>
          <div className="lg:col-span-4">
            <Skeleton className="h-72 w-full rounded-[var(--radius-lg)]" />
          </div>
        </div>
      </div>
    );
  }

  if (isNotFoundState) {
    return (
      <ErrorState
        title="Fasilitas tidak ditemukan"
        description="Ruangan yang Anda cari tidak tersedia, sudah dinonaktifkan, atau alamat tautan tidak sesuai."
        onRetry={() => router.push('/fasilitas')}
        retryLabel="Kembali ke Katalog Fasilitas"
      />
    );
  }

  if (errorMessage || !facility) {
    return (
      <ErrorState
        title="Detail fasilitas gagal dimuat"
        description={errorMessage ?? 'Terjadi gangguan saat memuat data ruangan.'}
        onRetry={() => setRefreshTick((t) => t + 1)}
      />
    );
  }

  const isPublicFacility = facility.facility_type === 'PUBLIC';
  const isRoomBookable = facility.is_active && facility.is_bookable;

  const applyParams = new URLSearchParams();
  applyParams.set('room', facility.id);
  if (dateValue && startTime && endTime && startTime < endTime) {
    applyParams.set('date', dateValue);
    applyParams.set('start', startTime);
    applyParams.set('end', endTime);
  }
  const applyHref = `/pengajuan/baru?${applyParams.toString()}`;
  const calendarHref = `/kalender?room=${encodeURIComponent(facility.id)}&building=${encodeURIComponent(facility.building_id)}${dateValue ? `&date=${encodeURIComponent(dateValue)}` : ''}`;

  const blockedReason = !isRoomBookable
    ? 'Ruangan ini sedang tidak aktif atau tidak membuka peminjaman baru.'
    : evaluatedSlot.status === 'CONFIRMED' ||
        evaluatedSlot.status === 'BLOCKED' ||
        evaluatedSlot.status === 'CLOSED' ||
        evaluatedSlot.status === 'PAST' ||
        evaluatedSlot.status === 'INVALID_RANGE' ||
        evaluatedSlot.status === 'ERROR'
      ? evaluatedSlot.reason
      : null;

  const applyDisabled =
    !isRoomBookable ||
    evaluatedSlot.status === 'LOADING' ||
    Boolean(blockedReason);

  const handleApply = () => {
    if (applyDisabled) return;

    if (
      evaluatedSlot.status === 'PENDING' &&
      evaluatedSlot.startIso &&
      evaluatedSlot.endIso
    ) {
      openOverlay('conflict-warning', {
        variant: 'POTENTIAL',
        roomName: facility.name,
        buildingName: facility.building.name,
        startIso: evaluatedSlot.startIso,
        endIso: evaluatedSlot.endIso,
        pendingCount: evaluatedSlot.pendingCount,
        onProceed: () => {
          onCloseModal?.();
          router.push(applyHref);
        },
        onChooseOther: () => {},
      });
      return;
    }

    onCloseModal?.();
    router.push(applyHref);
  };

  return (
    <div className="space-y-6">
      {!embeddedInModal ? (
        <Breadcrumb
          items={[
            { label: 'Beranda', href: '/' },
            { label: 'Fasilitas', href: '/fasilitas' },
            { label: facility.name },
          ]}
        />
      ) : null}

      <div
        className={[
          'grid grid-cols-1 gap-6',
          embeddedInModal ? '' : 'lg:grid-cols-12 lg:items-start',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {/* Main content column */}
        <div
          className={['min-w-0 space-y-6', embeddedInModal ? '' : 'lg:col-span-8']
            .filter(Boolean)
            .join(' ')}
        >
          {/* Media gallery / clickable schematic visual -> opens M01 */}
          <Card padding="none" className="overflow-hidden">
            <div className="group relative aspect-[16/9] w-full bg-[var(--slate-100)]">
              {facility.photo_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={facility.photo_url}
                  alt={facility.photo_alt || facility.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <GeometricFacilityPlaceholder
                  name={facility.name}
                  facilityType={facility.facility_type}
                  buildingCode={facility.building.code}
                  className="h-full w-full"
                />
              )}

              <button
                type="button"
                onClick={handleOpenPhotoViewer}
                aria-label={`Perbesar pratinjau visual ${facility.name}`}
                className="btn btn-secondary absolute right-3 bottom-3 min-h-[44px] bg-[var(--surface)]/95 px-3.5 py-2 text-[13px] shadow-[var(--shadow-1)]"
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                <span>Perbesar Pratinjau</span>
              </button>
            </div>

            <div className="space-y-4 p-4 md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <ToneBadge
                      tone={isPublicFacility ? 'info' : 'offer'}
                      icon={isPublicFacility ? 'Info' : 'Check'}
                      label={
                        isPublicFacility
                          ? 'Fasilitas Umum'
                          : 'Fasilitas Fakultas'
                      }
                    />
                    {facility.source_label === 'LOGAS_TERRAS_IMPORT' ? (
                      <ToneBadge
                        tone="neutral"
                        icon="Info"
                        label="Katalog LOGAS / TERRAS"
                      />
                    ) : null}
                    <span className="mono-ref rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-2 py-0.5 text-[var(--text-secondary)]">
                      {facility.code}
                    </span>
                  </div>

                  {embeddedInModal ? (
                    <h2 className="heading-2 text-[var(--text-primary)]">
                      {facility.name}
                    </h2>
                  ) : (
                    <h1 className="page-title text-[var(--text-primary)]">
                      {facility.name}
                    </h1>
                  )}
                </div>
              </div>

              <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
                {facility.description}
              </p>

              {/* Key facility metadata */}
              <KeyValueList
                items={[
                  {
                    label: 'Gedung',
                    value: `${facility.building.name} (${facility.building.code})`,
                  },
                  {
                    label: 'Unit Pengelola',
                    value:
                      facility.owner_unit_name ||
                      facility.building.owner_unit_name ||
                      '—',
                  },
                  {
                    label: 'Kapasitas Maksimal',
                    value: (
                      <span className="tabular font-semibold">
                        {formatCapacity(facility.capacity)}
                      </span>
                    ),
                  },
                  {
                    label: 'Lokasi & Akses',
                    value: [
                      facility.floor,
                      facility.location_detail,
                      facility.building.location,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  },
                ]}
              />

              {/* Amenities */}
              {facility.amenities.length > 0 ? (
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
                  <h3 className="text-[13px] font-semibold text-[var(--text-secondary)]">
                    Fasilitas & Perlengkapan Tersedia
                  </h3>
                  <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                    {facility.amenities.map((item) => (
                      <li
                        key={item}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3 py-1 text-[13px] font-medium text-[var(--text-primary)]"
                      >
                        <CheckCircle2
                          className="h-3.5 w-3.5 text-[var(--primary)]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </Card>

          {/* Explicit Approval Route Panel (full border + tint, zero one-sided border bar) */}
          <SectionCard
            title="Alur Persetujuan Peminjaman"
            description={
              isPublicFacility
                ? 'Fasilitas umum menggunakan alur dua tahap agar surat kegiatan dan jadwal gedung terverifikasi terpisah.'
                : 'Fasilitas fakultas menggunakan alur satu tahap yang diproses dan dikonfirmasi langsung oleh pengelola fakultas.'
            }
          >
            {isPublicFacility ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-[var(--radius-md)] border border-[var(--info-border)]/30 bg-[var(--info-bg)] p-4">
                    <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--info-fg)]">
                      <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Tahap 1 · Pengesahan Surat (DKKA/Ditmawa)</span>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-[20px] text-[var(--text-primary)]">
                      DKKA/Ditmawa memeriksa kelengkapan surat permohonan. Status{' '}
                      <strong>Surat Disetujui (ACC)</strong> belum menjamin atau
                      mengunci ruangan.
                    </p>
                  </div>

                  <div className="rounded-[var(--radius-md)] border border-[var(--success-border)]/30 bg-[var(--success-bg)] p-4">
                    <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--success-fg)]">
                      <CalendarCheck
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Tahap 2 · Konfirmasi Gedung (LOGAS/ASUS)</span>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-[20px] text-[var(--text-primary)]">
                      Setelah surat ACC, pemohon mengajukan ke pengelola gedung.
                      Slot terkunci hanya setelah{' '}
                      <strong>Booking Terkonfirmasi</strong>.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-[var(--radius-md)] border border-[var(--brand-200)] bg-[var(--brand-50)] p-4">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--brand-800)]">
                  <School className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Alur 1 Tahap · Persetujuan & Konfirmasi Atomik Fakultas</span>
                </div>
                <p className="mt-1.5 text-[13px] leading-[20px] text-[var(--text-primary)]">
                  Surat permohonan dan ketersediaan jadwal ditinjau sekaligus oleh{' '}
                  <strong>{facility.owner_unit_name || 'pengelola fakultas'}</strong>.
                  Saat disetujui, surat dan booking langsung berstatus{' '}
                  <strong>Terkonfirmasi</strong>.
                </p>
              </div>
            )}
          </SectionCard>

          {/* Embedded live slot availability checker */}
          <SectionCard
            title="Periksa Ketersediaan Slot (WIB)"
            description="Pilih tanggal dan rentang jam untuk mengecek ketersediaan langsung sebelum mengisi formulir pengajuan."
          >
            <div className="space-y-4">
              <DateTimePicker
                label="Tanggal & Jam Kegiatan"
                dateValue={dateValue}
                startTimeValue={startTime}
                endTimeValue={endTime}
                minDate={todayWib || undefined}
                onDateChange={setDateValue}
                onStartTimeChange={setStartTime}
                onEndTimeChange={setEndTime}
                helperText="Gunakan rentang jam setengah-terbuka (misal 08.00–10.00 WIB). Jadwal bersebelahan 10.00–12.00 tidak bentrok bila jeda ruangan 0 menit."
              />

              {/* Live evaluation feedback */}
              {evaluatedSlot.status === 'LOADING' ? (
                <Skeleton className="h-16 w-full" />
              ) : evaluatedSlot.status === 'AVAILABLE' ? (
                <AlertBanner
                  tone="success"
                  title="Slot tersedia untuk diajukan"
                  description={
                    evaluatedSlot.startIso && evaluatedSlot.endIso
                      ? `${formatWibInterval(evaluatedSlot.startIso, evaluatedSlot.endIso)} belum memiliki jadwal tetap maupun pengajuan bersaing.`
                      : 'Slot kosong pada jadwal yang dipilih.'
                  }
                />
              ) : evaluatedSlot.status === 'PENDING' ? (
                <AlertBanner
                  tone="warning"
                  title={`Ada ${evaluatedSlot.pendingCount} pengajuan lain pada jadwal ini`}
                  description={evaluatedSlot.reason}
                />
              ) : evaluatedSlot.status === 'CONFIRMED' ||
                evaluatedSlot.status === 'BLOCKED' ||
                evaluatedSlot.status === 'CLOSED' ||
                evaluatedSlot.status === 'PAST' ||
                evaluatedSlot.status === 'INVALID_RANGE' ||
                evaluatedSlot.status === 'ERROR' ? (
                <AlertBanner
                  tone="danger"
                  title="Slot tidak dapat diajukan"
                  description={evaluatedSlot.reason}
                />
              ) : null}

              {/* Anonymous day schedule summary when a date is chosen */}
              {dateValue && !availLoading && !availError ? (
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Ringkasan jadwal publik pada tanggal dipilih (anonim)
                  </p>
                  {dayEntries.length === 0 ? (
                    <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
                      Belum ada jadwal terpesan, blokir, ataupun pengajuan aktif pada
                      tanggal ini.
                    </p>
                  ) : (
                    <ul className="mt-2.5 m-0 list-none space-y-2 p-0">
                      {dayEntries.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-[13px]"
                        >
                          <span className="tabular font-medium text-[var(--text-primary)]">
                            {formatWibInterval(entry.start_iso, entry.end_iso)}
                          </span>
                          <ToneBadge
                            tone={
                              entry.state === 'CONFIRMED'
                                ? 'success'
                                : entry.state === 'BLOCKED'
                                  ? 'unavailable'
                                  : 'warning'
                            }
                            icon={
                              entry.state === 'CONFIRMED'
                                ? 'CalendarCheck'
                                : entry.state === 'BLOCKED'
                                  ? 'Ban'
                                  : 'TriangleAlert'
                            }
                            label={
                              entry.state === 'PENDING'
                                ? `Ada pengajuan (${entry.pending_count})`
                                : entry.label_public
                            }
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>
          </SectionCard>

          {/* Opening Hours Table */}
          <SectionCard
            title="Jam Operasional Mingguan (WIB)"
            description="Seluruh peminjaman wajib berlangsung di dalam jam operasional ruangan."
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[14px]">
                <caption className="sr-only">
                  Tabel jam operasional {facility.name} dalam zona waktu WIB
                </caption>
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)]">
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Hari
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Status
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 text-right text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Jam Buka (WIB)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {DAY_ORDER.map(({ dow, label }) => {
                    const win = facility.policy.opening_hours.find(
                      (w) => w.day_of_week === dow,
                    );
                    const isOpen = Boolean(win?.is_open);
                    return (
                      <tr key={dow}>
                        <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                          {label}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <ToneBadge
                            tone={isOpen ? 'success' : 'neutral'}
                            icon={isOpen ? 'Check' : 'Ban'}
                            label={isOpen ? 'Buka' : 'Tutup'}
                          />
                        </td>
                        <td className="tabular px-3.5 py-2.5 text-right text-[var(--text-primary)]">
                          {isOpen && win
                            ? `${win.open_time.replace(':', '.')}–${win.close_time.replace(':', '.')} WIB`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>

          {/* Borrowing Rules & Dynamic Required Documents */}
          <SectionCard
            title="Ketentuan Peminjaman & Dokumen Wajib"
            description="Persyaratan di bawah berlaku dinamis sesuai kebijakan aktif ruangan ini."
          >
            <div className="space-y-5">
              {facility.policy_summary ? (
                <p className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[14px] leading-[22px] text-[var(--text-primary)]">
                  {facility.policy_summary}
                </p>
              ) : null}

              <KeyValueList
                items={[
                  {
                    label: 'Batas Minimal Pengajuan',
                    value: (
                      <span className="tabular">
                        {facility.policy.min_lead_time_hours} jam sebelum acara
                      </span>
                    ),
                  },
                  {
                    label: 'Batas Maksimal Jarak Hari',
                    value: (
                      <span className="tabular">
                        Hingga {facility.policy.max_lead_time_days} hari ke depan
                      </span>
                    ),
                  },
                  {
                    label: 'Durasi Maksimal per Sesi',
                    value: (
                      <span className="tabular">
                        {facility.policy.max_duration_hours} jam
                      </span>
                    ),
                  },
                  {
                    label: 'Jeda Antar Kegiatan (Buffer)',
                    value: (
                      <span className="tabular">
                        {facility.policy.buffer_minutes === 0
                          ? '0 menit (slot bersebelahan diperbolehkan)'
                          : `${facility.policy.buffer_minutes} menit`}
                      </span>
                    ),
                  },
                  {
                    label: 'Kategori Pemohon Diizinkan',
                    value: facility.policy.allowed_applicant_categories
                      .map((c) => APPLICANT_CATEGORY_LABELS[c] ?? c)
                      .join(', '),
                    fullWidth: true,
                  },
                  {
                    label: 'Akses Lintas Fakultas',
                    value: facility.policy.allow_cross_faculty
                      ? 'Diizinkan sesuai ketentuan unit pengelola'
                      : 'Diprioritaskan untuk sivitas unit pengelola',
                    fullWidth: true,
                  },
                ]}
              />

              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Daftar Dokumen Persyaratan
                </h3>
                {facility.policy.required_documents.length === 0 ? (
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Tidak ada dokumen tambahan selain formulir data pengajuan.
                  </p>
                ) : (
                  <ul className="m-0 list-none space-y-2.5 p-0">
                    {facility.policy.required_documents.map((doc) => (
                      <li
                        key={`${doc.stage}-${doc.kind}`}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3.5"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <FileText
                              className="h-4 w-4 shrink-0 text-[var(--primary)]"
                              aria-hidden="true"
                            />
                            <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                              {doc.label}
                            </span>
                            <ToneBadge
                              tone={doc.required ? 'warning' : 'neutral'}
                              icon={doc.required ? 'AlertCircle' : 'Info'}
                              label={doc.required ? 'Wajib' : 'Opsional'}
                            />
                          </div>
                          {doc.description ? (
                            <p className="text-[13px] text-[var(--text-secondary)]">
                              {doc.description}
                            </p>
                          ) : null}
                          <p className="tabular text-[12px] text-[var(--text-secondary)]">
                            Tahap:{' '}
                            {doc.stage === 'INITIAL'
                              ? 'Pengajuan Awal'
                              : 'Saat Ajukan ke Gedung'}{' '}
                            · Format: PDF · Maks. {formatBytes(doc.max_size_bytes)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </SectionCard>
        </div>

        {/* Sticky action column (desktop right / mobile inline card when full page) */}
        {!embeddedInModal ? (
          <aside
            aria-label="Ringkasan tindakan peminjaman"
            className="min-w-0 lg:sticky lg:top-[calc(var(--navbar-height)+1.5rem)] lg:col-span-4"
          >
            <Card elevated className="space-y-4">
              <div className="space-y-1">
                <h2 className="heading-4 text-[var(--text-primary)]">
                  Mulai Pengajuan Ruangan
                </h2>
                <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                  Tanpa akun pemohon. Anda akan memperoleh nomor referensi dan
                  kode akses privat setelah mengirim formulir.
                </p>
              </div>

              <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    <span>Kapasitas</span>
                  </span>
                  <span className="tabular font-semibold text-[var(--text-primary)]">
                    {formatCapacity(facility.capacity)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    <span>Gedung</span>
                  </span>
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {facility.building.name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    <span>Alur</span>
                  </span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {isPublicFacility ? '2 Tahap (Umum)' : '1 Tahap (Fakultas)'}
                  </span>
                </div>
              </div>

              {evaluatedSlot.status === 'PENDING' ? (
                <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--warning-border)]/35 bg-[var(--warning-bg)] p-3 text-[13px] text-[var(--warning-fg)]">
                  <TriangleAlert
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Ada {evaluatedSlot.pendingCount} pengajuan bersaing pada slot
                    dipilih. Anda akan melihat peringatan singkat sebelum melanjutkan.
                  </span>
                </div>
              ) : null}

              {blockedReason ? (
                <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--danger-border)]/35 bg-[var(--danger-bg)] p-3 text-[13px] text-[var(--danger-fg)]">
                  <Ban className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{blockedReason}</span>
                </div>
              ) : null}

              <div className="space-y-2.5">
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={applyDisabled}
                  trailingIcon={<ArrowRight className="h-4 w-4" />}
                  onClick={handleApply}
                >
                  Ajukan Peminjaman
                </Button>

                <Link
                  href={calendarHref}
                  className="btn btn-secondary min-h-[44px] w-full justify-center text-[14px]"
                >
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                  <span>Lihat Kalender Lengkap</span>
                </Link>

                <Link
                  href={`/pengajuan/baru?room=${encodeURIComponent(facility.id)}&jalur=mandiri`}
                  className="btn btn-ghost min-h-[40px] w-full justify-center text-[13px] text-[var(--text-secondary)]"
                >
                  <span>Mahasiswa mandiri tanpa UKM? Konsultasi ASUS</span>
                </Link>
              </div>

              <p className="flex items-start gap-1.5 text-[12px] leading-[18px] text-[var(--text-secondary)]">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span>
                  Data pribadi pemohon hanya digunakan untuk verifikasi dan tidak
                  ditampilkan pada kalender publik.
                </span>
              </p>
            </Card>
          </aside>
        ) : (
          /* Embedded modal quick action bar */
          <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-1">
              {blockedReason ? (
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--danger-fg)]">
                  <Ban className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{blockedReason}</span>
                </p>
              ) : (
                <p className="flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                  <Info className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                  <span>
                    Siap mengajukan ruangan ini atau ingin memeriksa kalender penuh?
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={calendarHref}
                onClick={onCloseModal}
                className="btn btn-secondary min-h-[44px] px-3.5 py-2 text-[14px]"
              >
                <Calendar className="h-4 w-4" aria-hidden="true" />
                <span>Lihat Kalender</span>
              </Link>
              <Button
                variant="primary"
                disabled={applyDisabled}
                trailingIcon={<ArrowRight className="h-4 w-4" />}
                onClick={handleApply}
              >
                Ajukan Peminjaman
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile bottom sticky action bar on full detail page */}
      {!embeddedInModal ? (
        <div className="fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-[var(--border-subtle)] bg-[var(--surface)]/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[var(--shadow-2)] lg:hidden">
          <div className="mx-auto flex max-w-[var(--public-max)] items-center gap-2.5">
            <Link
              href={calendarHref}
              className="btn btn-secondary min-h-[44px] shrink-0 px-3.5 text-[14px]"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
              <span>Kalender</span>
            </Link>
            <Button
              variant="primary"
              fullWidth
              disabled={applyDisabled}
              trailingIcon={<ArrowRight className="h-4 w-4" />}
              onClick={handleApply}
            >
              Ajukan Peminjaman
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Quick-View modal renderer registered under 'facility-quick-view' in ClientBootstrap.
 * Lets catalog visitors inspect full room rules and live slot availability without losing filter state.
 */
export function FacilityQuickViewModal({
  slug,
  initialDate,
  initialStartTime,
  initialEndTime,
  close,
  pending,
}: FacilityQuickViewModalProps & OverlayInjectedProps) {
  const [loadedName, setLoadedName] = React.useState<string>('Pratinjau Fasilitas');

  return (
    <>
      <OverlayHeader
        title={loadedName}
        description="Pratinjau cepat spesifikasi, jam operasional, dan ketersediaan slot ruangan."
        icon={<Clock className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody>
        <FacilityDetailView
          slug={slug}
          embeddedInModal
          initialDate={initialDate}
          initialStartTime={initialStartTime}
          initialEndTime={initialEndTime}
          onCloseModal={close}
          onFacilityLoaded={(f) => setLoadedName(f.name)}
        />
      </OverlayBody>

      <OverlayFooter className="sm:justify-between">
        <Link
          href={`/fasilitas/${slug}`}
          onClick={close}
          className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          <span>Buka halaman penuh</span>
        </Link>
        <Button variant="ghost" onClick={close}>
          Tutup
        </Button>
      </OverlayFooter>
    </>
  );
}
