'use client';

// PRD Ref: P15; Design Ref: §4.1, §6.3, §9, §10
// Panduan & FAQ (/panduan) in Read mode: calm 720px reading column, desktop sticky TOC,
// collapsible mobile TOC, explicit status comparison (Info Blue ACC vs Success Green Confirmed),
// and keyboard-accessible AccordionContent FAQs.

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Building2,
  ChevronDown,
  Clock,
  KeyRound,
  List,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { api } from '@/lib/api';
import { AccordionContent } from '@/components/motion/content-transition';
import { AlertBanner, Breadcrumb, StatusBadge } from '@/components/ui';

const GUIDE_SECTIONS = [
  { id: 'alur-umum', label: 'Alur Fasilitas Umum (2 Tahap)' },
  { id: 'alur-fakultas', label: 'Alur Fasilitas Fakultas (1 Tahap)' },
  { id: 'lacak-tanpa-akun', label: 'Pelacakan Tanpa Akun' },
  { id: 'arti-status', label: 'Arti Status Pengajuan' },
  { id: 'ajukan-gedung', label: 'Mengajukan ke Gedung (Tahap 2)' },
  { id: 'konflik-pemulihan', label: 'Konflik & Pemulihan Jadwal' },
  { id: 'revisi-pembatalan', label: 'Revisi & Pembatalan' },
  { id: 'bantuan-kode', label: 'Kode Akses Privat Hilang' },
  { id: 'faq', label: 'Pertanyaan Umum (FAQ)' },
] as const;

interface GuideFaq {
  id: string;
  question: string;
  answer: string;
}

const GUIDE_FAQS: GuideFaq[] = [
  {
    id: 'faq-durasi',
    question: 'Apakah saya bisa mengajukan jadwal bersebelahan dengan kegiatan lain?',
    answer:
      'AlurRuang menggunakan interval waktu setengah-terbuka [mulai, selesai) dalam zona waktu WIB. Jika ruangan memiliki jeda (buffer) 0 menit, kegiatan pukul 08.00–10.00 WIB dan 10.00–12.00 WIB tidak dianggap bentrok. Bila ruangan memiliki jeda (misalnya 30 menit), sistem otomatis memperhitungkan jarak tersebut.',
  },
  {
    id: 'faq-ubah-jadwal',
    question: 'Apa yang terjadi jika saya mengubah ruangan atau tanggal setelah surat ACC?',
    answer:
      'Perubahan material seperti berpindah gedung, mengubah tanggal, atau beralih antara fasilitas umum dan fakultas dapat memengaruhi validitas persetujuan surat dan kelengkapan dokumen. Sebelum Anda mengonfirmasi pemulihan atau alternatif, sistem selalu menampilkan pratinjau dampaknya terlebih dahulu.',
  },
  {
    id: 'faq-pembatalan-confirmed',
    question: 'Bisakah saya langsung membatalkan booking yang sudah terkonfirmasi?',
    answer:
      'Untuk pengajuan yang belum terkonfirmasi, pembatalan dapat dilakukan langsung dari detail pengajuan. Namun untuk booking yang sudah terkonfirmasi, pemohon mengirim permintaan pembatalan ke pengelola fasilitas. Selama menunggu keputusan, booking tetap berstatus terkonfirmasi dan slot tetap terkunci.',
  },
  {
    id: 'faq-privasi-kalender',
    question: 'Apakah nama saya atau nama kegiatan muncul di kalender publik?',
    answer:
      'Tidak. Kalender publik hanya menampilkan status ketersediaan (Tersedia, Ada pengajuan beserta jumlah anonim, Terpesan, atau Tidak tersedia). Identitas pemohon, NIM/NIP, email, nama acara, dan dokumen hanya dapat diakses pemohon terverifikasi dan petugas berwenang.',
  },
  {
    id: 'faq-format-dokumen',
    question: 'Format berkas apa yang diterima untuk surat permohonan?',
    answer:
      'Dokumen surat dan lampiran pengajuan umumnya menggunakan format PDF dengan batas ukuran sesuai ketentuan aktif sistem (tercantum pada halaman detail fasilitas dan langkah unggah dokumen).',
  },
];

export default function GuidePage() {
  const [mobileTocOpen, setMobileTocOpen] = React.useState(false);
  const [openFaqId, setOpenFaqId] = React.useState<string | null>(
    GUIDE_FAQS[0]?.id ?? null,
  );
  const [contactLabel, setContactLabel] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    api.public
      .getPublicConfig()
      .then((cfg) => {
        if (active) setContactLabel(cfg.official_contact_label);
      })
      .catch(() => {
        // Fallback safe
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="bg-[var(--canvas)]">
      {/* Editorial Read-Mode Masthead */}
      <div className="border-b border-[var(--border-subtle)] bg-[var(--surface)]">
        <div className="mx-auto max-w-[var(--public-max)] px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
          <Breadcrumb
            items={[
              { label: 'Beranda', href: '/' },
              { label: 'Panduan & FAQ' },
            ]}
            className="mb-4"
          />
          <div className="max-w-[var(--prose-max)] space-y-2.5">
            <h1 className="page-title text-[var(--text-primary)]">
              Panduan Peminjaman Fasilitas & FAQ
            </h1>
            <p className="lead-copy">
              Penjelasan lengkap mengenai alur persetujuan fasilitas umum dan
              fakultas, arti setiap status, penanganan konflik jadwal, serta
              keamanan akses tanpa akun di AlurRuang.
            </p>
          </div>
        </div>
      </div>

      {/* Body with sticky desktop TOC & calm 720px reading column */}
      <div className="mx-auto max-w-[var(--public-max)] px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
        {/* Mobile collapsible TOC (<1024px) */}
        <div className="mb-6 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] lg:hidden">
          <button
            type="button"
            aria-expanded={mobileTocOpen}
            aria-controls="mobile-guide-toc"
            onClick={() => setMobileTocOpen((o) => !o)}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-[14px] font-semibold text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-2">
              <List className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Daftar Isi Panduan</span>
            </span>
            <ChevronDown
              className={[
                'h-4 w-4 text-[var(--text-secondary)] transition-transform duration-150',
                mobileTocOpen ? 'rotate-180' : '',
              ].join(' ')}
              aria-hidden="true"
            />
          </button>
          <AccordionContent open={mobileTocOpen} id="mobile-guide-toc">
            <nav
              aria-label="Daftar isi panduan"
              className="border-t border-[var(--border-subtle)] px-4 py-3"
            >
              <ol className="m-0 list-none space-y-1.5 p-0 text-[14px]">
                {GUIDE_SECTIONS.map((sec) => (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      onClick={() => setMobileTocOpen(false)}
                      className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-2 py-2 text-[var(--text-secondary)] no-underline hover:bg-[var(--slate-100)] hover:text-[var(--primary)]"
                    >
                      {sec.label}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </AccordionContent>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Desktop Sticky TOC */}
          <aside
            aria-label="Daftar isi panduan"
            className="hidden lg:sticky lg:top-[calc(var(--navbar-height)+1.5rem)] lg:col-span-3 lg:block"
          >
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                <BookOpen
                  className="h-4 w-4 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span>Daftar Isi</span>
              </p>
              <ol className="mt-3 m-0 list-none space-y-1 p-0 text-[13px]">
                {GUIDE_SECTIONS.map((sec) => (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      className="block rounded-[var(--radius-sm)] px-2.5 py-1.5 leading-[19px] text-[var(--text-secondary)] no-underline transition-colors hover:bg-[var(--brand-50)] hover:text-[var(--brand-800)]"
                    >
                      {sec.label}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </aside>

          {/* Main 720px reading column */}
          <article className="min-w-0 max-w-[var(--prose-max)] space-y-10 lg:col-span-9">
            {/* Section 1: 2-stage public flow */}
            <section id="alur-umum" className="space-y-3">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Alur Peminjaman Fasilitas Umum (2 Tahap)
              </h2>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Fasilitas umum seperti Gedung Serba Guna dan Auditorium dikelola
                dalam dua tahap terpisah agar kelengkapan administrasi kegiatan
                dan kesiapan operasional gedung sama-sama terjamin.
              </p>
              <ol className="m-0 list-decimal space-y-2.5 pl-5 text-[15px] leading-[24px] text-[var(--text-primary)]">
                <li>
                  <strong>Pengajuan Surat Awal:</strong> Pilih ruangan dan slot
                  waktu WIB, isi informasi kegiatan, lalu unggah surat
                  permohonan (PDF). Pengajuan masuk ke antrean pemeriksaan{' '}
                  <strong>Ditmawa</strong>.
                </li>
                <li>
                  <strong>Pemeriksaan & ACC Ditmawa (Tahap 1):</strong> Ditmawa
                  memeriksa surat. Jika disetujui, status surat menjadi{' '}
                  <strong>Surat Disetujui</strong>. Pada tahap ini ruangan belum
                  resmi terkunci.
                </li>
                <li>
                  <strong>Ajukan ke Pengelola Gedung (Tahap 2):</strong> Pemohon
                  membuka detail pengajuan dengan Kode Akses Privat lalu menekan{' '}
                  <em>Ajukan ke Gedung</em> agar permohonan diteruskan ke{' '}
                  <strong>LOGAS/ASUS</strong>.
                </li>
                <li>
                  <strong>Konfirmasi Gedung:</strong> Setelah LOGAS/ASUS
                  memverifikasi jadwal dan menyetujui, status berubah menjadi{' '}
                  <strong>Booking Terkonfirmasi</strong> dan jadwal resmi
                  terkunci di kalender.
                </li>
              </ol>
            </section>

            {/* Section 2: 1-stage faculty flow */}
            <section id="alur-fakultas" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Alur Peminjaman Fasilitas Fakultas (1 Tahap)
              </h2>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Ruangan milik fakultas (seperti ruang seminar fakultas atau
                laboratorium) diproses melalui satu tahap terpadu oleh admin
                fakultas pemilik ruangan. Begitu pengajuan disetujui, status
                surat dan status peminjaman langsung berubah secara atomik
                menjadi <strong>Booking Terkonfirmasi</strong> tanpa perlu
                langkah lanjutan ke gedung.
              </p>
            </section>

            {/* Section 3: Tracking without account */}
            <section id="lacak-tanpa-akun" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Melacak Pengajuan Tanpa Akun
              </h2>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                AlurRuang dirancang agar pemohon tidak perlu mendaftar akun.
                Setiap kali Anda menyelesaikan formulir pengajuan, sistem
                menerbitkan dua kredensial:
              </p>
              <ul className="m-0 list-disc space-y-2 pl-5 text-[15px] leading-[24px] text-[var(--text-primary)]">
                <li>
                  <strong>Nomor Referensi</strong> (contoh:{' '}
                  <code className="mono-ref">AR-2026-0001</code>) untuk
                  identifikasi pengajuan.
                </li>
                <li>
                  <strong>Kode Akses Privat</strong> (ditampilkan sekali saat
                  berhasil mengajukan) untuk membuka detail lengkap, mengunduh
                  dokumen, mengirim revisi, melanjutkan ke gedung, menerima
                  tawaran alternatif, atau mengajukan pembatalan.
                </li>
              </ul>
              <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
                Pada halaman <Link href="/lacak" className="font-semibold text-[var(--link)] hover:text-[var(--link-hover)]">Lacak Pengajuan</Link>, tersedia pencarian ringkas berbasis nama pemohon dan nama kegiatan yang hanya menampilkan status minimal. Jika ditemukan lebih dari satu kecocokan, sistem melindungi privasi dengan mewajibkan verifikasi Kode Akses Privat.
              </p>
            </section>

            {/* Section 4: Status meanings */}
            <section id="arti-status" className="space-y-4 border-t border-[var(--border-subtle)] pt-8">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Arti Status Pengajuan
              </h2>

              <AlertBanner
                tone="info"
                title="Perhatian: Surat Disetujui (ACC) berbeda dengan Booking Terkonfirmasi"
                description="Status ACC surat berwarna biru informasi dan belum mengunci slot ruangan. Hanya status Booking Terkonfirmasi berwarna hijau yang menandakan ruangan resmi dipesan untuk kegiatan Anda."
              />

              <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]">
                <table className="w-full border-collapse text-left text-[14px]">
                  <caption className="sr-only">
                    Daftar arti status surat, peminjaman, dan konflik di AlurRuang
                  </caption>
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)]">
                      <th scope="col" className="px-4 py-3 font-semibold text-[var(--text-secondary)]">
                        Badge Status
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold text-[var(--text-secondary)]">
                        Makna & Langkah Berikutnya
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge kind="letter" value="PENDING_REVIEW" />
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Surat sedang diperiksa oleh Ditmawa (umum) atau admin fakultas. Slot belum terkunci.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge kind="letter" value="APPROVED" />
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        <strong className="text-[var(--text-primary)]">Biru Informasi:</strong>{' '}
                        Administrasi surat disetujui. Pada fasilitas umum, Anda masih wajib menekan tombol <em>Ajukan ke Gedung</em>.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge kind="booking" value="PENDING" />
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Permohonan jadwal sudah masuk ke pengelola fasilitas dan menunggu konfirmasi ketersediaan.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge kind="booking" value="CONFIRMED" />
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        <strong className="text-[var(--text-primary)]">Hijau Terkonfirmasi:</strong>{' '}
                        Ruangan resmi dipesan dan terkunci di kalender. Bukti ringkasan dapat dicetak atau disimpan.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge kind="letter" value="REVISION_REQUIRED" />
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Petugas meminta perbaikan data atau dokumen tertentu. Buka detail pengajuan untuk mengirim revisi.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge kind="conflict" value="POTENTIAL" />
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Ada pengajuan aktif lain pada rentang waktu yang beririsan. Pengelola akan meninjau prioritas dan alternatif.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge kind="conflict" value="SLOT_UNAVAILABLE" />
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Slot asal sudah terisi oleh jadwal tetap. Gunakan tawaran alternatif atau fitur pemulihan jadwal.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge kind="booking" value="CANCELLED" />
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Pengajuan atau booking dibatalkan dan slot yang sebelumnya terkunci dilepaskan kembali.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 5: Submit to building */}
            <section id="ajukan-gedung" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Mengajukan ke Pengelola Gedung (Tahap 2)
              </h2>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Untuk fasilitas umum, setelah surat Anda disetujui Ditmawa,
                buka halaman detail pengajuan menggunakan Kode Akses Privat.
                Pastikan slot waktu masih tersedia dan unggah dokumen tambahan
                tahap gedung bila disyaratkan oleh kebijakan ruangan, lalu
                konfirmasi pengiriman ke pengelola gedung (LOGAS/ASUS).
              </p>
            </section>

            {/* Section 6: Conflict & recovery */}
            <section id="konflik-pemulihan" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <div className="flex items-center gap-2.5">
                <TriangleAlert className="h-5 w-5 text-[var(--warning-fg)]" aria-hidden="true" />
                <h2 className="heading-2 text-[var(--text-primary)]">
                  Konflik Jadwal, Tawaran Alternatif & Pemulihan
                </h2>
              </div>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Jika beberapa kegiatan mengajukan waktu yang sama, atau jadwal
                awal lebih dulu dikonfirmasi untuk kegiatan lain, pengajuan Anda
                tidak otomatis ditolak:
              </p>
              <ul className="m-0 list-disc space-y-2 pl-5 text-[15px] leading-[24px] text-[var(--text-primary)]">
                <li>
                  <strong>Tawaran Alternatif:</strong> Pengelola gedung atau
                  fakultas dapat mengirimkan satu atau lebih pilihan waktu atau
                  ruangan pengganti beserta batas waktu berlaku (WIB).
                </li>
                <li>
                  <strong>Pemulihan Mandiri:</strong> Anda juga dapat memilih
                  jadwal atau ruangan alternatif secara mandiri dari halaman
                  detail pengajuan.
                </li>
                <li>
                  <strong>Transparansi Dampak:</strong> Sebelum Anda menyetujui
                  perubahan, sistem menampilkan apakah surat dan dokumen lama
                  tetap berlaku atau perlu tinjauan ulang.
                </li>
              </ul>
            </section>

            {/* Section 7: Revision & cancellation */}
            <section id="revisi-pembatalan" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <div className="flex items-center gap-2.5">
                <RefreshCw className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                <h2 className="heading-2 text-[var(--text-primary)]">
                  Revisi & Pembatalan Pengajuan
                </h2>
              </div>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Saat petugas menandai pengajuan sebagai <em>Perlu Revisi</em>,
                kolom atau berkas yang perlu diperbaiki akan disorot dengan
                alasan yang jelas. Setiap dokumen pengganti disimpan sebagai
                versi baru sehingga riwayat pengajuan tetap tercatat rapi.
              </p>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Untuk pembatalan, pengajuan yang belum terkonfirmasi dapat
                langsung dibatalkan pemohon. Untuk booking yang sudah
                terkonfirmasi, pemohon mengajukan permintaan pembatalan agar
                petugas memverifikasi pelepasan slot secara tertib.
              </p>
            </section>

            {/* Section 8: Lost access code */}
            <section id="bantuan-kode" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                <h2 className="heading-2 text-[var(--text-primary)]">
                  Bantuan Jika Kode Akses Privat Hilang
                </h2>
              </div>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Demi keamanan, Kode Akses Privat tidak disimpan dalam bentuk teks
                terbuka dan hanya ditampilkan satu kali saat pengajuan dibuat.
                Jika kode hilang:
              </p>
              <ol className="m-0 list-decimal space-y-2 pl-5 text-[15px] leading-[24px] text-[var(--text-primary)]">
                <li>
                  Siapkan Nomor Referensi pengajuan (atau nama pemohon, nama
                  kegiatan, dan bukti identitas organisasi/mahasiswa).
                </li>
                <li>
                  Hubungi petugas unit yang menangani tahap pengajuan Anda saat
                  ini: <strong>DKKA/Ditmawa</strong> (fasilitas umum sebelum tahap
                  gedung), <strong>ASUS/LOGAS</strong> (fasilitas umum setelah
                  masuk tahap gedung), atau <strong>Admin Fakultas</strong>{' '}
                  (fasilitas fakultas). Untuk mahasiswa mandiri tanpa organisasi,
                  hubungi unit pengelola fasilitas/ASUS guna memverifikasi ketentuan
                  pemohon mandiri.
                </li>
                <li>
                  Setelah verifikasi identitas, petugas dapat menerbitkan Kode
                  Akses Privat baru. Kode lama otomatis tidak berlaku lagi.
                </li>
              </ol>
              {contactLabel ? (
                <AlertBanner
                  tone="info"
                  title="Layanan Bantuan Terkonfigurasi"
                  description={`${contactLabel}. Bila tidak memiliki kontak unit spesifik, hubungi pengelola fasilitas terkait.`}
                />
              ) : null}
            </section>

            {/* Section 9: FAQ */}
            <section id="faq" className="space-y-4 border-t border-[var(--border-subtle)] pt-8">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Pertanyaan Umum (FAQ)
              </h2>
              <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)]">
                {GUIDE_FAQS.map((item) => {
                  const isOpen = openFaqId === item.id;
                  const panelId = `guide-${item.id}-panel`;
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
                        <div className="px-5 pb-4 text-[14px] leading-[23px] text-[var(--text-secondary)]">
                          {item.answer}
                        </div>
                      </AccordionContent>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Closing CTA Strip */}
            <section className="rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6">
              <h2 className="heading-3 text-[var(--text-primary)]">
                Siap Melanjutkan?
              </h2>
              <p className="mt-1.5 text-[14px] leading-[22px] text-[var(--text-secondary)]">
                Pilih ruangan yang tersedia, mulai formulir peminjaman, atau
                pantau status pengajuan yang sudah Anda kirim.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <Link
                  href="/pengajuan/baru"
                  className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px]"
                >
                  <span>Ajukan Peminjaman</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/fasilitas"
                  className="btn btn-secondary min-h-[44px] px-4 py-2 text-[14px]"
                >
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  <span>Lihat Katalog Fasilitas</span>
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
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Privasi & Ketentuan</span>
                </Link>
              </div>
            </section>
          </article>
        </div>
      </div>
    </div>
  );
}
