'use client';

// PRD Ref: P12, M06, M29, B08; Design Ref: §9, §12.1
// Alternatives list view showing original slot + conflict context, operator offers
// (OPEN selectable with absolute WIB expiry, EXPIRED/DECLINED/INVALIDATED disabled),
// validated self-service alternative search, and honest no-alternative state.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarPlus,
  Clock,
  HelpCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  api,
  fetchAllPages,
  isApiError,
  type PublicFacilityItem,
} from '@/lib/api';
import {
  extractWibDateAndTime,
  formatCapacity,
  formatWibDateTime,
  formatWibInterval,
  intervalsOverlap,
  toWibIso,
} from '@/lib/ui/date-time';
import type { AlternativeOffer, Application } from '@/types/domain';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Card,
  ConflictBadge,
  DateTimePicker,
  EmptyState,
  SectionCard,
  Skeleton,
  StatusBadge,
  ToneBadge,
} from '@/components/ui';
import { getFacilityTypeLabel } from './applicant-helpers';

export interface AlternativesListViewProps {
  application: Application;
  onRefresh: () => Promise<void>;
}

interface SelfServiceCandidate {
  room: PublicFacilityItem;
  startIso: string;
  endIso: string;
  pendingCount: number;
}

export function AlternativesListView({
  application: app,
  onRefresh,
}: AlternativesListViewProps) {
  const router = useRouter();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [offers, setOffers] = React.useState<AlternativeOffer[]>([]);
  const [loadingOffers, setLoadingOffers] = React.useState(true);
  const [offersError, setOffersError] = React.useState<string | null>(null);

  // Self-service alternative search state
  const origStart = extractWibDateAndTime(app.start_iso);
  const origEnd = extractWibDateAndTime(app.end_iso);
  const [searchDate, setSearchDate] = React.useState(origStart?.date ?? '');
  const [searchStart, setSearchStart] = React.useState(origStart?.time ?? '09:00');
  const [searchEnd, setSearchEnd] = React.useState(origEnd?.time ?? '11:00');
  const [searchingSelf, setSearchingSelf] = React.useState(false);
  const [selfSearched, setSelfSearched] = React.useState(false);
  const [selfCandidates, setSelfCandidates] = React.useState<
    SelfServiceCandidate[]
  >([]);
  const [selfError, setSelfError] = React.useState<string | null>(null);

  const canSelfRecover =
    app.request_lifecycle === 'ACTIVE' && app.booking_status !== 'CONFIRMED';

  const loadOffers = React.useCallback(async () => {
    setLoadingOffers(true);
    setOffersError(null);
    try {
      const list = await api.guest.listOffers();
      setOffers(list);
    } catch (err: unknown) {
      setOffersError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal memuat daftar penawaran alternatif.',
      );
    } finally {
      setLoadingOffers(false);
    }
  }, []);

  React.useEffect(() => {
    void loadOffers();
  }, [loadOffers, app.version]);

  const handleDeclineOffer = (offer: AlternativeOffer) => {
    const firstOpt = offer.options[0];
    const summary = firstOpt
      ? `${firstOpt.room_name} · ${formatWibInterval(firstOpt.start_iso, firstOpt.end_iso)}`
      : `Penawaran dari ${offer.created_by_label}`;

    openOverlay('decline-offer', {
      offerSummary: summary,
      expiresAt: offer.expires_at,
      onStaleConflict: async () => {
        await loadOffers();
        await onRefresh();
      },
      onConfirmDecline: async (reason) => {
        await api.guest.declineOffer({
          offer_id: offer.id,
          expected_version: offer.version,
          reason: reason || undefined,
        });
        await Promise.all([loadOffers(), onRefresh()]);
        toast({
          tone: 'info',
          title: 'Penawaran alternatif ditolak',
          message:
            'Pengajuan utama Anda tetap aktif. Anda dapat mencari jadwal lain secara mandiri.',
        });
      },
    });
  };

  const handleSearchSelfService = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!searchDate || !searchStart || !searchEnd || searchStart >= searchEnd) {
      setSelfError('Pilih tanggal dan rentang jam WIB yang valid.');
      return;
    }

    const targetStartIso = toWibIso(searchDate, searchStart);
    const targetEndIso = toWibIso(searchDate, searchEnd);
    const startMs = Date.parse(targetStartIso);
    const endMs = Date.parse(targetEndIso);

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
      setSelfError('Rentang waktu WIB yang dipilih tidak valid.');
      return;
    }

    if (startMs <= Date.now()) {
      setSelfError('Waktu mulai alternatif tidak boleh berada di masa lalu.');
      return;
    }

    const durationHours = (endMs - startMs) / (60 * 60 * 1000);
    const dow = new Date(`${searchDate}T12:00:00+07:00`).getUTCDay();

    setSelfError(null);
    setSearchingSelf(true);
    try {
      const [allFacilities, availRes] = await Promise.all([
        fetchAllPages((page, page_size) =>
          api.public.listFacilities({
            min_capacity: app.participant_count,
            amenities: app.required_amenities,
            page,
            page_size,
          }),
        ),
        api.public.getAvailability({
          date_from: toWibIso(searchDate, '00:00'),
          date_to: toWibIso(searchDate, '23:59'),
        }),
      ]);

      const candidates: SelfServiceCandidate[] = [];
      for (const room of allFacilities) {
        if (!room.policy.allowed_applicant_categories.includes(app.applicant.category)) {
          continue;
        }
        if (
          room.facility_type === 'FACULTY' &&
          !room.policy.allow_cross_faculty &&
          app.applicant.origin_unit_id !== room.owner_unit_id
        ) {
          continue;
        }
        // Validate max duration and opening hours per room policy
        if (durationHours > room.policy.max_duration_hours) {
          continue;
        }
        const openingWindow = room.policy.opening_hours.find(
          (w) => w.day_of_week === dow,
        );
        if (
          !openingWindow ||
          !openingWindow.is_open ||
          searchStart < openingWindow.open_time ||
          searchEnd > openingWindow.close_time
        ) {
          continue;
        }
        // Skip identical room + identical slot
        if (
          room.id === app.room_id &&
          targetStartIso === app.start_iso &&
          targetEndIso === app.end_iso
        ) {
          continue;
        }

        const roomEntries = availRes.entries.filter((e) => e.room_id === room.id);
        const hasFixed = roomEntries.some(
          (e) =>
            (e.state === 'CONFIRMED' || e.state === 'BLOCKED') &&
            intervalsOverlap(
              targetStartIso,
              targetEndIso,
              e.start_iso,
              e.end_iso,
              room.policy.buffer_minutes,
            ),
        );
        if (hasFixed) continue;

        const pendingCount = roomEntries
          .filter(
            (e) =>
              e.state === 'PENDING' &&
              intervalsOverlap(
                targetStartIso,
                targetEndIso,
                e.start_iso,
                e.end_iso,
                room.policy.buffer_minutes,
              ),
          )
          .reduce((sum, e) => sum + e.pending_count, 0);

        candidates.push({
          room,
          startIso: targetStartIso,
          endIso: targetEndIso,
          pendingCount,
        });
      }

      setSelfCandidates(candidates);
      setSelfSearched(true);
    } catch (err: unknown) {
      setSelfError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal mencari ruangan alternatif.',
      );
    } finally {
      setSearchingSelf(false);
    }
  };

  const openOffers = offers.filter((o) => o.status === 'OPEN');
  const closedOffers = offers.filter((o) => o.status !== 'OPEN');

  return (
    <div className="mx-auto max-w-[var(--public-max)] space-y-6 px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
      <Breadcrumb
        items={[
          { label: 'Beranda', href: '/' },
          { label: app.reference, href: `/pengajuan/${app.id}` },
          { label: 'Alternatif Jadwal & Ruangan' },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="letter" value={app.letter_status} prefixLabel="Surat" />
            <StatusBadge kind="booking" value={app.booking_status} prefixLabel="Booking" />
            <ConflictBadge state={app.conflict_state} />
          </div>
          <h1 className="page-title text-[var(--text-primary)]">
            Alternatif Ruangan & Jadwal
          </h1>
          <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Tinjau penawaran alternatif dari pengelola atau cari jadwal pengganti yang memenuhi kebutuhan kegiatan Anda. Memilih alternatif tidak langsung mengonfirmasi booking.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadOffers()}
          >
            Muat Ulang
          </Button>
          <Link
            href={`/pengajuan/${app.id}`}
            className="btn btn-secondary min-h-[44px]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Detail</span>
          </Link>
        </div>
      </div>

      {/* Original slot context */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-semibold text-[var(--text-secondary)]">
            Jadwal Asal Pengajuan ({app.reference})
          </p>
          <ConflictBadge state={app.conflict_state} showWhenNone />
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14px] text-[var(--text-primary)]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Building2 className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>
              {app.room_name} · {app.building_name}
            </span>
          </span>
          <span className="tabular inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>{formatWibInterval(app.start_iso, app.end_iso)}</span>
          </span>
          <span className="tabular text-[var(--text-secondary)]">
            Kebutuhan: {formatCapacity(app.participant_count)}
            {app.required_amenities.length > 0
              ? ` · ${app.required_amenities.join(', ')}`
              : ''}
          </span>
        </div>
      </Card>

      {/* Operator Offers */}
      <SectionCard
        title="Penawaran Alternatif dari Pengelola"
        description="Penawaran bersifat sementara dan tidak mengunci ruangan hingga Anda memilih dan pengelola mengonfirmasi."
      >
        {loadingOffers ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-32 w-full rounded-[var(--radius-lg)]" />
            <Skeleton className="h-32 w-full rounded-[var(--radius-lg)]" />
          </div>
        ) : offersError ? (
          <AlertBanner
            tone="danger"
            title="Penawaran belum dapat dimuat"
            description={offersError}
            action={
              <Button variant="secondary" size="sm" onClick={() => void loadOffers()}>
                Coba Lagi
              </Button>
            }
          />
        ) : offers.length === 0 ? (
          <EmptyState
            icon={<CalendarPlus className="h-7 w-7" />}
            title="Belum ada alternatif yang memenuhi kebutuhan"
            description="Pengelola belum mengirimkan penawaran alternatif untuk pengajuan ini. Anda dapat mencari alternatif secara mandiri di bawah atau menghubungi petugas."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {canSelfRecover ? (
                  <Link
                    href={`/pengajuan/${app.id}/pemulihan#fleksibilitas`}
                    className="btn btn-primary min-h-[44px]"
                  >
                    Ubah Preferensi Fleksibilitas
                  </Link>
                ) : null}
                <Button
                  variant="secondary"
                  leadingIcon={<HelpCircle className="h-4 w-4" />}
                  onClick={() => openOverlay('access-help', { mode: 'guest' })}
                >
                  Hubungi Bantuan
                </Button>
              </div>
            }
          />
        ) : (
          <div className="space-y-5">
            {openOffers.length > 0 ? (
              <div className="space-y-4">
                {openOffers.map((offer) => (
                  <div
                    key={offer.id}
                    className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--offer-border)]/35 bg-[var(--surface)] p-4 md:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge kind="offer" value={offer.status} />
                          <span className="tabular inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-secondary)]">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              Berlaku hingga {formatWibDateTime(offer.expires_at)}
                            </span>
                          </span>
                        </div>
                        <p className="text-[13px] text-[var(--text-secondary)]">
                          Ditawarkan oleh {offer.created_by_label}
                        </p>
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        leadingIcon={<X className="h-4 w-4" />}
                        onClick={() => handleDeclineOffer(offer)}
                      >
                        Tolak Tawaran
                      </Button>
                    </div>

                    {offer.note_public ? (
                      <p className="rounded-[var(--radius-md)] bg-[var(--slate-50)] px-3.5 py-2.5 text-[13px] text-[var(--text-primary)]">
                        {offer.note_public}
                      </p>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {offer.options.map((opt) => (
                        <div
                          key={opt.id}
                          className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)]/60 p-4"
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                                {opt.room_name}
                              </p>
                              <ToneBadge
                                tone={
                                  opt.facility_type === 'PUBLIC' ? 'info' : 'offer'
                                }
                                icon="Info"
                                label={getFacilityTypeLabel(opt.facility_type)}
                              />
                            </div>
                            <p className="text-[13px] text-[var(--text-secondary)]">
                              {opt.building_name} · {opt.owner_unit_name}
                            </p>
                            <p className="tabular text-[13px] font-semibold text-[var(--text-primary)]">
                              {formatWibInterval(opt.start_iso, opt.end_iso)}
                            </p>
                            {opt.summary_note ? (
                              <p className="text-[12px] text-[var(--text-secondary)]">
                                {opt.summary_note}
                              </p>
                            ) : null}
                          </div>

                          <Button
                            variant="primary"
                            size="sm"
                            fullWidth
                            trailingIcon={<ArrowRight className="h-4 w-4" />}
                            onClick={() =>
                              router.push(
                                `/pengajuan/${app.id}/pemulihan?offer=${encodeURIComponent(offer.id)}&option=${encodeURIComponent(opt.id)}`,
                              )
                            }
                          >
                            Pilih Alternatif
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <AlertBanner
                tone="neutral"
                title="Belum ada alternatif aktif saat ini"
                description="Seluruh penawaran sebelumnya telah berakhir, dipilih, atau tidak lagi berlaku."
              />
            )}

            {closedOffers.length > 0 ? (
              <div className="space-y-2.5 pt-2">
                <h3 className="text-[13px] font-semibold text-[var(--text-secondary)]">
                  Riwayat Penawaran Sebelumnya
                </h3>
                <div className="space-y-2">
                  {closedOffers.map((offer) => (
                    <div
                      key={offer.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-3 opacity-80"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge kind="offer" value={offer.status} />
                          <span className="tabular text-[12px] text-[var(--text-secondary)]">
                            Kedaluwarsa: {formatWibDateTime(offer.expires_at)}
                          </span>
                        </div>
                        <p className="text-[13px] text-[var(--text-secondary)]">
                          {offer.options
                            .map(
                              (o) =>
                                `${o.room_name} (${formatWibInterval(o.start_iso, o.end_iso)})`,
                            )
                            .join(' · ')}
                        </p>
                      </div>
                      <Button variant="secondary" size="sm" disabled>
                        Tidak Dapat Dipilih
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </SectionCard>

      {/* Validated Self-Service Alternative Search */}
      {canSelfRecover ? (
        <SectionCard
          title="Cari Alternatif Mandiri"
          description="Periksa ruangan lain yang memenuhi kapasitas, perlengkapan wajib, serta bebas jadwal tetap pada waktu pilihan Anda."
        >
          <form onSubmit={handleSearchSelfService} className="space-y-4">
            <DateTimePicker
              label="Rentang Tanggal & Jam Alternatif"
              dateValue={searchDate}
              startTimeValue={searchStart}
              endTimeValue={searchEnd}
              onDateChange={setSearchDate}
              onStartTimeChange={setSearchStart}
              onEndTimeChange={setSearchEnd}
              error={selfError ?? undefined}
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                variant="secondary"
                pending={searchingSelf}
                pendingLabel="Mencari ruangan tersedia…"
                leadingIcon={<Search className="h-4 w-4" />}
              >
                Cari Alternatif Tersedia
              </Button>
              <Link
                href={`/pengajuan/${app.id}/pemulihan`}
                className="btn btn-ghost min-h-[44px]"
              >
                <span>Pilih Ruangan Langsung di Pemulihan</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </form>

          {selfSearched ? (
            <div className="mt-5 space-y-3" aria-live="polite">
              {selfCandidates.length === 0 ? (
                <EmptyState
                  icon={<Search className="h-7 w-7" />}
                  title="Belum ada alternatif yang memenuhi kebutuhan"
                  description="Tidak ditemukan ruangan aktif yang bebas bentrok tetap serta memenuhi kapasitas dan perlengkapan pada jam tersebut. Coba geser waktu atau tanggal lain."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Link
                        href={`/pengajuan/${app.id}/pemulihan#fleksibilitas`}
                        className="btn btn-primary min-h-[44px]"
                      >
                        Ubah Preferensi Fleksibilitas
                      </Link>
                      <Button
                        variant="secondary"
                        leadingIcon={<HelpCircle className="h-4 w-4" />}
                        onClick={() => openOverlay('access-help', { mode: 'guest' })}
                      >
                        Bantuan Akses & Penjadwalan
                      </Button>
                    </div>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {selfCandidates.map((cand) => (
                    <div
                      key={cand.room.id}
                      className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                            {cand.room.name}
                          </p>
                          <ToneBadge
                            tone={
                              cand.room.facility_type === 'PUBLIC'
                                ? 'info'
                                : 'offer'
                            }
                            icon="Info"
                            label={getFacilityTypeLabel(cand.room.facility_type)}
                          />
                        </div>
                        <p className="text-[13px] text-[var(--text-secondary)]">
                          {cand.room.building.name} · Kapasitas{' '}
                          {formatCapacity(cand.room.capacity)}
                        </p>
                        <p className="tabular text-[13px] font-medium text-[var(--text-primary)]">
                          {formatWibInterval(cand.startIso, cand.endIso)}
                        </p>
                        {cand.pendingCount > 0 ? (
                          <p className="text-[12px] font-medium text-[var(--warning-fg)]">
                            Catatan: ada {cand.pendingCount} pengajuan bersaing pada slot ini.
                          </p>
                        ) : null}
                      </div>

                      <Button
                        variant="primary"
                        size="sm"
                        fullWidth
                        trailingIcon={<ArrowRight className="h-4 w-4" />}
                        onClick={() =>
                          router.push(
                            `/pengajuan/${app.id}/pemulihan?room=${encodeURIComponent(cand.room.id)}&start=${encodeURIComponent(cand.startIso)}&end=${encodeURIComponent(cand.endIso)}`,
                          )
                        }
                      >
                        Pilih Alternatif
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </SectionCard>
      ) : null}
    </div>
  );
}
