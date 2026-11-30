'use client';

// PRD Ref: P01, T57; Design Ref: §1.2, §4.1, §5, §6.3, §15
// Beranda (Public Landing Page — Persuade Mode): light gradient hero with live glass-preview
// availability panel, working quick search, 2-stage vs 1-stage pathways, live featured rooms,
// workflow comparison + conflict recovery, and concise FAQ preview.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Building2,
  Calendar,
  CalendarCheck,
  ChevronDown,
  Clock,
  FileCheck,
  RefreshCw,
  School,
  Search,
  ShieldCheck,
  TriangleAlert,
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
  formatCapacity,
  formatWibDate,
} from '@/lib/ui/date-time';
import {
  AccordionContent,
  MOTION_EASE_ENTER,
} from '@/components/motion/content-transition';
import { FacilityCard } from '@/components/facilities/FacilityCard';
import {
  AlertBanner,
  Button,
  EmptyState,
  Skeleton,
  StatusBadge,
  ToneBadge,
} from '@/components/ui';
import type { FacilityType } from '@/types/domain';

interface HomeFaqItem {
  id: string;
  question: string;
  answer: string;
}

const HOME_FAQ_PREVIEW: HomeFaqItem[] = [
  {
    id: 'faq-tanpa-akun',
    question: 'Apakah pemohon perlu membuat akun untuk meminjam ruangan?',
    answer:
      'Tidak perlu. Mahasiswa, UKM, Ormawa, maupun unit internal dapat langsung mengajukan peminjaman. Setelah mengirim formulir, Anda memperoleh Nomor Referensi dan Kode Akses Privat untuk melacak status, merevisi, atau melanjutkan pengajuan.',
  },
  {
    id: 'faq-beda-acc',
    question: 'Apa perbedaan Surat Disetujui (ACC) dengan Booking Terkonfirmasi?',
    answer:
      'Pada Fasilitas Umum, Surat Disetujui (ACC) dari Ditmawa menandakan administrasi surat lengkap, tetapi ruangan belum terkunci. Ruangan baru resmi terpesan setelah Anda mengirim pengajuan ke pengelola gedung (LOGAS/ASUS) dan berstatus Booking Terkonfirmasi.',
  },
  {
    id: 'faq-bentrok',
    question: 'Bagaimana jika ada pengajuan lain pada jadwal yang sama?',
    answer:
      'Pengajuan yang masih menunggu persetujuan tidak mengunci ruangan, sehingga sistem menampilkan jumlah pengajuan bersaing secara anonim. Bila jadwal awal terisi atau bentrok, pengelola dapat menawarkan alternatif waktu/ruangan atau Anda dapat memilih jadwal pengganti tanpa membuat ulang dari awal.',
  },
  {
    id: 'faq-lacak',
    question: 'Bagaimana cara memantau progres pengajuan yang sudah dikirim?',
    answer:
      'Buka halaman Lacak Pengajuan. Anda dapat melihat ringkasan status publik minimal atau memasukkan Nomor Referensi dan Kode Akses Privat untuk mengakses detail lengkap, dokumen, tawaran alternatif, serta bukti konfirmasi.',
  },
];

function getTodayWibYmd(): string {
  return extractWibDateAndTime(new Date().toISOString())?.date ?? '2026-12-01';
}

export default function HomePage() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();

  // Quick search form state
  const [searchType, setSearchType] = React.useState<'' | FacilityType>('');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchDate, setSearchDate] = React.useState('');

  // Live data state (never fake metrics or hardcoded counts)
  const [facilities, setFacilities] = React.useState<PublicFacilityItem[]>([]);
  const [todayEntries, setTodayEntries] = React.useState<PublicAvailabilityEntry[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // FAQ accordion state
  const [openFaqId, setOpenFaqId] = React.useState<string | null>(
    HOME_FAQ_PREVIEW[0]?.id ?? null,
  );

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const [todayYmd, setTodayYmd] = React.useState('');

  React.useEffect(() => {
    setTodayYmd(getTodayWibYmd());
  }, []);

  React.useEffect(() => {
    if (!todayYmd) return;
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    Promise.all([
      api.public.listFacilities({ page: 1, page_size: 12 }),
      api.public.getAvailability({
        date_from: `${todayYmd}T00:00:00+07:00`,
        date_to: `${todayYmd}T23:59:59+07:00`,
      }),
    ])
      .then(([facRes, availRes]) => {
        if (cancelled) return;
        setFacilities(facRes.items);
        setTodayEntries(availRes.entries);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(
          isApiError(err)
            ? err.message
            : 'Sebagian data fasilitas tidak dapat dimuat saat ini.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [todayYmd, refreshTick]);

  const handleQuickSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (searchType) params.set('type', searchType);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (searchDate) params.set('date', searchDate);
    const qs = params.toString();
    router.push(qs ? `/fasilitas?${qs}` : '/fasilitas');
  };

  const previewRooms = facilities.slice(0, 4);
  const featuredRooms = facilities.slice(0, 6);

  const summarizeRoomToday = (roomId: string) => {
    const roomEntries = todayEntries.filter((e) => e.room_id === roomId);
    const confirmed = roomEntries.filter((e) => e.state === 'CONFIRMED').length;
    const blocked = roomEntries.filter((e) => e.state === 'BLOCKED').length;
    const pending = roomEntries
      .filter((e) => e.state === 'PENDING')
      .reduce((sum, e) => sum + Math.max(1, e.pending_count), 0);

    if (confirmed > 0) {
      return {
        tone: 'success' as const,
        icon: 'CalendarCheck' as const,
        label: `${confirmed} sesi terpesan`,
      };
    }
    if (blocked > 0) {
      return {
        tone: 'unavailable' as const,
        icon: 'Ban' as const,
        label: 'Ada jadwal blokir',
      };
    }
    if (pending > 0) {
      return {
        tone: 'warning' as const,
        icon: 'TriangleAlert' as const,
        label: `Ada pengajuan (${pending})`,
      };
    }
    return {
      tone: 'info' as const,
      icon: 'Check' as const,
      label: 'Tersedia hari ini',
    };
  };

  return (
    <div className="space-y-0">
      {/* Hero Section (Light gradient, 7/5 desktop split, zero kicker above H1) */}
      <section
        style={{ background: 'var(--gradient-hero)' }}
        className="border-b border-[var(--border-subtle)]"
      >
        <div className="mx-auto max-w-[var(--public-max)] px-4 py-10 md:px-6 md:py-16 min-[1200px]:px-8 min-[1200px]:py-20">
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Left column (7 cols) */}
            <div className="min-w-0 space-y-6 lg:col-span-7">
              <div className="space-y-4">
                <h1 className="display-title text-[var(--text-primary)]">
                  Pinjam fasilitas kampus dalam satu alur.
                </h1>
                <p className="lead-copy max-w-[58ch]">
                  Periksa ketersediaan aula, ruang seminar, dan fasilitas
                  fakultas secara transparan dalam waktu WIB, kirim permohonan
                  tanpa akun, dan pantau progres hingga booking terkonfirmasi.
                </p>
              </div>

              {/* Primary & secondary CTAs */}
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/pengajuan/baru"
                  className="btn btn-primary min-h-[48px] px-5 py-3 text-[15px]"
                >
                  <span>Ajukan (UKM / Organisasi)</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/pengajuan/baru?jalur=mandiri"
                  className="btn btn-secondary min-h-[48px] px-5 py-3 text-[15px]"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Mahasiswa Mandiri (Konsultasi ASUS)</span>
                </Link>
                <Link
                  href="/kalender"
                  className="btn btn-ghost min-h-[48px] px-4 py-3 text-[15px]"
                >
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                  <span>Cek Ketersediaan</span>
                </Link>
              </div>

              {/* Working Quick Search Bar */}
              <form
                onSubmit={handleQuickSearchSubmit}
                aria-label="Pencarian cepat fasilitas kampus"
                className="rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-1)]"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="flex flex-col gap-1 sm:col-span-3">
                    <label
                      htmlFor="home-search-type"
                      className="text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Jenis Fasilitas
                    </label>
                    <select
                      id="home-search-type"
                      value={searchType}
                      onChange={(e) =>
                        setSearchType(e.target.value as '' | FacilityType)
                      }
                      className="field min-h-[44px] py-2 text-[16px] md:text-[14px]"
                    >
                      <option value="">Semua</option>
                      <option value="PUBLIC">Fasilitas Umum</option>
                      <option value="FACULTY">Fasilitas Fakultas</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1 sm:col-span-4">
                    <label
                      htmlFor="home-search-keyword"
                      className="text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Kata Kunci
                    </label>
                    <input
                      id="home-search-keyword"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Aula, GSG, proyektor…"
                      className="field min-h-[44px] py-2 text-[16px] md:text-[14px]"
                    />
                  </div>

                  <div className="flex flex-col gap-1 sm:col-span-3">
                    <label
                      htmlFor="home-search-date"
                      className="text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Tanggal (Opsional)
                    </label>
                    <input
                      id="home-search-date"
                      type="date"
                      min={todayYmd || undefined}
                      value={searchDate}
                      onChange={(e) => setSearchDate(e.target.value)}
                      className="field tabular min-h-[44px] py-2 text-[16px] md:text-[14px]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Button
                      type="submit"
                      variant="primary"
                      fullWidth
                      leadingIcon={<Search className="h-4 w-4" />}
                    >
                      Cari
                    </Button>
                  </div>
                </div>
              </form>
            </div>

            {/* Right column (5 cols): Campus context + Live glass-preview availability panel */}
            <aside
              aria-label="Pratinjau ketersediaan fasilitas hari ini"
              className="glass-preview min-w-0 overflow-hidden rounded-[var(--radius-xl)] lg:col-span-5"
            >
              <div className="relative aspect-[16/7] w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--slate-100)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/tel-u-hero.jpg"
                  alt="Kawasan Kampus Telkom University (referensi katalog LOGAS/TERRAS)"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[var(--slate-900)]/75 via-[var(--slate-900)]/20 to-transparent" />
                <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-2 text-[var(--white)]">
                  <div>
                    <p className="m-0 text-[13px] font-semibold">
                      Ketersediaan Hari Ini
                    </p>
                    <p className="tabular m-0 text-[11px] opacity-90">
                      {todayYmd
                        ? `${formatWibDate(`${todayYmd}T12:00:00+07:00`)} · WIB`
                        : 'WIB (Asia/Jakarta)'}
                    </p>
                  </div>
                  <Link
                    href="/kalender"
                    className="inline-flex min-h-[36px] items-center rounded-[var(--radius-sm)] bg-[var(--white)]/95 px-2.5 py-1 text-[12px] font-semibold text-[var(--brand-800)] no-underline hover:bg-[var(--white)]"
                  >
                    Buka kalender
                  </Link>
                </div>
              </div>

              <div className="p-5">
              <div className="hidden" aria-hidden="true">
                <h2 className="heading-4 text-[var(--text-primary)]">
                  Ketersediaan Hari Ini
                </h2>
              </div>

              <div className="space-y-2.5">
                {loading ? (
                  <div className="space-y-2.5" aria-busy="true">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-16 w-full rounded-[var(--radius-md)]" />
                    ))}
                  </div>
                ) : errorMessage ? (
                  <AlertBanner
                    tone="warning"
                    title="Pratinjau sementara tidak tersedia"
                    description={errorMessage}
                    action={
                      <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}
                        onClick={() => setRefreshTick((t) => t + 1)}
                      >
                        Muat ulang
                      </Button>
                    }
                  />
                ) : previewRooms.length === 0 ? (
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-6 text-center">
                    <Building2
                      className="mx-auto mb-2 h-6 w-6 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                      Belum ada fasilitas dipublikasikan
                    </p>
                    <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                      Katalog ruangan aktif akan tampil otomatis di sini segera
                      setelah dibuka oleh pengelola.
                    </p>
                  </div>
                ) : (
                  <ul className="m-0 list-none space-y-2.5 p-0">
                    {previewRooms.map((room) => {
                      const summary = summarizeRoomToday(room.id);
                      return (
                        <li
                          key={room.id}
                          className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3 transition-colors hover:border-[var(--border-control)]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <Link
                                href={`/fasilitas/${room.slug}`}
                                className="block truncate text-[14px] font-semibold text-[var(--text-primary)] no-underline hover:text-[var(--primary)] hover:underline"
                              >
                                {room.name}
                              </Link>
                              <p className="tabular mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                                {room.building.name} ·{' '}
                                {formatCapacity(room.capacity)}
                              </p>
                            </div>
                            <ToneBadge
                              tone={summary.tone}
                              icon={summary.icon}
                              label={summary.label}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <p className="mt-4 flex items-start gap-2 border-t border-[var(--border-subtle)] pt-3 text-[12px] leading-[18px] text-[var(--text-secondary)]">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span>
                  Tampilan publik menampilkan status ketersediaan dan jumlah
                  pengajuan bersaing secara anonim.
                </span>
              </p>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* Non-blocking error banner if live fetch failed */}
      {errorMessage ? (
        <div className="mx-auto max-w-[var(--public-max)] px-4 pt-6 md:px-6 min-[1200px]:px-8">
          <AlertBanner
            tone="warning"
            title="Gangguan memuat data katalog langsung"
            description={`${errorMessage} Anda tetap dapat menggunakan seluruh menu navigasi di atas.`}
            action={
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<RefreshCw className="h-4 w-4" />}
                onClick={() => setRefreshTick((t) => t + 1)}
              >
                Coba Lagi
              </Button>
            }
          />
        </div>
      ) : null}

      {/* Two Facility Pathways: Umum vs Fakultas */}
      <section className="mx-auto max-w-[var(--public-max)] px-4 py-12 md:px-6 md:py-16 min-[1200px]:px-8">
        <div className="max-w-[65ch] space-y-2">
          <h2 className="heading-2 text-[var(--text-primary)]">
            Pilih Jalur Fasilitas Sesuai Kebutuhan Kegiatan
          </h2>
          <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
            Setiap ruangan memiliki alur persetujuan yang jelas sejak awal agar
            Anda mengetahui tahapan dan dokumen yang perlu disiapkan.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Fasilitas Umum */}
          <div className="flex flex-col justify-between gap-5 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-[var(--shadow-1)]">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-50)] text-[var(--brand-700)]">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <ToneBadge tone="info" icon="FileCheck" label="Alur 2 Tahap" />
              </div>
              <h3 className="heading-3 text-[var(--text-primary)]">
                Fasilitas Umum Kampus
              </h3>
              <p className="max-w-[65ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
                Gedung Serba Guna, Auditorium, Sport Center, dan ruang kegiatan
                lintas organisasi. Surat permohonan disahkan oleh{' '}
                <strong className="text-[var(--text-primary)]">
                  DKKA/Ditmawa
                </strong>{' '}
                (Tahap 1), lalu diteruskan ke pengelola fasilitas{' '}
                <strong className="text-[var(--text-primary)]">
                  ASUS/LOGAS
                </strong>{' '}
                untuk konfirmasi alokasi ruangan (Tahap 2).
              </p>
            </div>
            <div>
              <Link
                href="/fasilitas?type=PUBLIC"
                className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
              >
                <span>Jelajahi Fasilitas Umum</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Fasilitas Fakultas */}
          <div className="flex flex-col justify-between gap-5 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-[var(--shadow-1)]">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--blue-50)] text-[var(--blue-700)]">
                  <School className="h-5 w-5" aria-hidden="true" />
                </span>
                <ToneBadge tone="offer" icon="CalendarCheck" label="Alur 1 Tahap" />
              </div>
              <h3 className="heading-3 text-[var(--text-primary)]">
                Fasilitas Fakultas
              </h3>
              <p className="max-w-[65ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
                Ruang seminar, laboratorium, dan aula milik fakultas terkait.
                Pemeriksaan surat permohonan dan konfirmasi jadwal dilakukan
                secara{' '}
                <strong className="text-[var(--text-primary)]">
                  atomik dalam satu tahap
                </strong>{' '}
                oleh admin fakultas pemilik ruangan.
              </p>
            </div>
            <div>
              <Link
                href="/fasilitas?type=FACULTY"
                className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
              >
                <span>Jelajahi Fasilitas Fakultas</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Active Facilities Grid */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--surface)]">
        <div className="mx-auto max-w-[var(--public-max)] px-4 py-12 md:px-6 md:py-16 min-[1200px]:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-[60ch] space-y-2">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Fasilitas Aktif yang Dapat Dipinjam
              </h2>
              <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
                Daftar ruangan langsung dari katalog aktif beserta kapasitas,
                perlengkapan, dan pratinjau cepat aturan peminjaman.
              </p>
            </div>
            <Link
              href="/fasilitas"
              className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
            >
              <span>Lihat Semua Fasilitas</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-7">
            {loading ? (
              <div
                aria-busy="true"
                className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
              >
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]"
                  >
                    <Skeleton className="aspect-[16/9] w-full rounded-none" />
                    <div className="space-y-3 p-5">
                      <Skeleton className="h-5 w-3/4" />
                      <Skeleton className="h-4 w-1/2" />
                      <Skeleton className="h-10 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : featuredRooms.length === 0 ? (
              <EmptyState
                icon={<Building2 className="h-7 w-7" />}
                title="Belum ada fasilitas dipublikasikan"
                description="Saat ini belum ada ruangan aktif yang membuka peminjaman. Anda tetap dapat membaca panduan alur atau memantau pengajuan yang sudah ada."
                action={
                  <Link
                    href="/panduan"
                    className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
                  >
                    Baca Panduan Peminjaman
                  </Link>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {featuredRooms.map((facility, idx) =>
                  reduceMotion || idx >= 5 ? (
                    <FacilityCard
                      key={facility.id}
                      facility={facility}
                      headingAs="h3"
                    />
                  ) : (
                    <motion.div
                      key={facility.id}
                      initial={{ opacity: 0.92, y: 10 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.15 }}
                      transition={{
                        duration: 0.24,
                        delay: idx * 0.04,
                        ease: MOTION_EASE_ENTER,
                      }}
                    >
                      <FacilityCard
                        facility={facility}
                        headingAs="h3"
                        className="h-full"
                      />
                    </motion.div>
                  ),
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* How It Works Comparison & Conflict Recovery */}
      <section className="mx-auto max-w-[var(--public-max)] px-4 py-12 md:px-6 md:py-16 min-[1200px]:px-8">
        <div className="max-w-[65ch] space-y-2">
          <h2 className="heading-2 text-[var(--text-primary)]">
            Cara Kerja & Penanganan Bentrok Jadwal
          </h2>
          <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
            AlurRuang memisahkan secara tegas status persetujuan surat dan
            konfirmasi ruangan sehingga tidak ada salah paham mengenai jadwal
            yang sudah terkunci.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* 2-stage flow */}
          <div className="rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6 lg:col-span-7">
            <h3 className="heading-4 text-[var(--text-primary)]">
              Alur Fasilitas Umum (2 Tahap)
            </h3>
            <ol className="mt-4 m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
              <li className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
                <p className="text-[13px] font-semibold text-[var(--brand-800)]">
                  1. Kirim Permohonan & Surat
                </p>
                <p className="mt-1 text-[13px] leading-[20px] text-[var(--text-secondary)]">
                  Isi data kegiatan, jadwal WIB, unggah surat PDF, dan simpan
                  Kode Akses Privat Anda.
                </p>
              </li>
              <li className="rounded-[var(--radius-md)] border border-[var(--info-border)]/30 bg-[var(--info-bg)] p-3.5">
                <p className="text-[13px] font-semibold text-[var(--info-fg)]">
                  2. ACC Surat oleh DKKA/Ditmawa
                </p>
                <p className="mt-1 text-[13px] leading-[20px] text-[var(--text-primary)]">
                  Surat disahkan DKKA/Ditmawa. Alokasi ruangan belum dikonfirmasi
                  oleh ASUS.
                </p>
              </li>
              <li className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
                <p className="text-[13px] font-semibold text-[var(--brand-800)]">
                  3. Ajukan ke Pengelola Gedung
                </p>
                <p className="mt-1 text-[13px] leading-[20px] text-[var(--text-secondary)]">
                  Buka detail pengajuan Anda dan tekan tombol lanjut ke pengelola
                  fasilitas (ASUS/LOGAS).
                </p>
              </li>
              <li className="rounded-[var(--radius-md)] border border-[var(--success-border)]/30 bg-[var(--success-bg)] p-3.5">
                <p className="text-[13px] font-semibold text-[var(--success-fg)]">
                  4. Booking Terkonfirmasi
                </p>
                <p className="mt-1 text-[13px] leading-[20px] text-[var(--text-primary)]">
                  Setelah disetujui ASUS/LOGAS, jadwal resmi terkunci (Hijau)
                  dan bukti ringkasan tersedia.
                </p>
              </li>
            </ol>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-4">
              <StatusBadge kind="letter" value="APPROVED" />
              <span className="text-[13px] font-semibold text-[var(--text-secondary)]">
                ≠
              </span>
              <StatusBadge kind="booking" value="CONFIRMED" />
            </div>
          </div>

          {/* 1-stage flow + Conflict Recovery */}
          <div className="flex flex-col gap-5 lg:col-span-5">
            <div className="rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6">
              <h3 className="heading-4 text-[var(--text-primary)]">
                Alur Fasilitas Fakultas (1 Tahap)
              </h3>
              <ol className="mt-3 m-0 list-none space-y-2.5 p-0 text-[13px] leading-[20px] text-[var(--text-secondary)]">
                <li className="flex items-start gap-2.5">
                  <FileCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-[var(--text-primary)]">
                      Kirim pengajuan sekali:
                    </strong>{' '}
                    formulir langsung masuk ke unit fakultas pemilik ruangan.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CalendarCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success-fg)]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-[var(--text-primary)]">
                      Persetujuan atomik:
                    </strong>{' '}
                    admin fakultas memverifikasi surat dan mengonfirmasi slot
                    dalam satu keputusan.
                  </span>
                </li>
              </ol>
            </div>

            <div className="rounded-[var(--radius-xl)] border border-[var(--warning-border)]/35 bg-[var(--warning-bg)] p-6">
              <div className="flex items-center gap-2 text-[var(--warning-fg)]">
                <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h3 className="heading-4 text-[var(--warning-fg)]">
                  Konflik & Pemulihan Jadwal
                </h3>
              </div>
              <p className="mt-2 max-w-[65ch] text-[13px] leading-[21px] text-[var(--text-primary)]">
                Bila beberapa kegiatan mengincar slot yang sama atau slot asal
                lebih dulu terisi, pengajuan tidak otomatis hilang. Pengelola
                dapat mengirim <strong>tawaran alternatif</strong> jadwal atau
                ruangan yang sesuai, atau Anda dapat mengajukan pemulihan
                jadwal baru dengan ringkasan dampak dokumen yang transparan.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Concise FAQ Preview & Quick Portal Links */}
      <section className="border-t border-[var(--border-subtle)] bg-[var(--surface)]">
        <div className="mx-auto max-w-[var(--public-max)] px-4 py-12 md:px-6 md:py-16 min-[1200px]:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Pertanyaan yang Sering Diajukan
              </h2>
              <p className="max-w-[65ch] text-[15px] leading-[24px] text-[var(--text-secondary)]">
                Pelajari aturan status, keamanan kode akses privat, serta cara
                melacak permohonan yang sudah dikirim.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <Link
                  href="/panduan"
                  className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
                >
                  Panduan Lengkap
                </Link>
                <Link
                  href="/lacak"
                  className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
                >
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  <span>Lacak Pengajuan</span>
                </Link>
                <Link
                  href="/privasi"
                  className="btn btn-ghost min-h-[44px] px-3 py-2 text-[14px]"
                >
                  Privasi & Ketentuan
                </Link>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] lg:col-span-7">
              {HOME_FAQ_PREVIEW.map((item) => {
                const isOpen = openFaqId === item.id;
                const panelId = `home-${item.id}-panel`;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      className="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left text-[15px] leading-[22px] font-semibold text-[var(--text-primary)] hover:bg-[var(--slate-50)]"
                    >
                      <span>{item.question}</span>
                      <ChevronDown
                        className={[
                          'h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150',
                          isOpen ? 'rotate-180' : '',
                        ].join(' ')}
                        aria-hidden="true"
                      />
                    </button>
                    <AccordionContent open={isOpen} id={panelId}>
                      <div className="max-w-[68ch] px-5 pb-4 text-[14px] leading-[22px] text-[var(--text-secondary)]">
                        {item.answer}
                      </div>
                    </AccordionContent>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
