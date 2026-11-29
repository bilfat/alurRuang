'use client';

// PRD Ref: P16; Design Ref: §4.1, §10
// Pemberitahuan Privasi & Ketentuan (/privasi) in Read mode: live policy version from
// api.public.getPublicConfig(), visibility matrix, minimal public tracking rules,
// private access code security, document authorization, and honest prototype disclaimer.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ChevronDown,
  FileText,
  KeyRound,
  List,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { api } from '@/lib/api';
import { AccordionContent } from '@/components/motion/content-transition';
import {
  AlertBanner,
  Breadcrumb,
  Button,
  Skeleton,
  ToneBadge,
} from '@/components/ui';

const PRIVACY_SECTIONS = [
  { id: 'ringkasan', label: 'Versi Kebijakan & Ruang Lingkup' },
  { id: 'data-dikumpulkan', label: 'Data yang Dikumpulkan' },
  { id: 'matriks-visibilitas', label: 'Matriks Visibilitas Data' },
  { id: 'pelacakan-minimal', label: 'Pelacakan Publik Minimal' },
  { id: 'keamanan-kode', label: 'Keamanan Kode Akses Privat' },
  { id: 'akses-dokumen', label: 'Akses Dokumen Terotorisasi' },
  { id: 'penafian-simulasi', label: 'Penafian Lingkungan Simulasi' },
] as const;

export default function PrivacyPage() {
  const router = useRouter();
  const [mobileTocOpen, setMobileTocOpen] = React.useState(false);
  const [configLoading, setConfigLoading] = React.useState(true);
  const [privacyVersion, setPrivacyVersion] = React.useState<string>('2026.1');
  const [consentVersion, setConsentVersion] = React.useState<string>('2026.1');
  const [publicSummaryEnabled, setPublicSummaryEnabled] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    api.public
      .getPublicConfig()
      .then((cfg) => {
        if (cancelled) return;
        setPrivacyVersion(cfg.privacy_notice_version);
        setConsentVersion(cfg.consent_policy_version);
        setPublicSummaryEnabled(cfg.enable_public_tracking_summary);
      })
      .catch(() => {
        // Keep safe defaults if config temporarily unavailable
      })
      .finally(() => {
        if (!cancelled) setConfigLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSafeBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/');
    }
  };

  return (
    <div className="bg-[var(--canvas)]">
      {/* Read-Mode Masthead */}
      <div className="border-b border-[var(--border-subtle)] bg-[var(--surface)]">
        <div className="mx-auto max-w-[var(--public-max)] px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Breadcrumb
              items={[
                { label: 'Beranda', href: '/' },
                { label: 'Privasi & Ketentuan' },
              ]}
            />
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={handleSafeBack}
            >
              Kembali
            </Button>
          </div>

          <div className="max-w-[var(--prose-max)] space-y-3">
            <h1 className="page-title text-[var(--text-primary)]">
              Pemberitahuan Privasi & Ketentuan Layanan
            </h1>
            <p className="lead-copy">
              Penjelasan transparan mengenai data yang dikumpulkan saat
              mengajukan peminjaman fasilitas, siapa yang berhak melihatnya,
              serta perlindungan keamanan akses di AlurRuang.
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {configLoading ? (
                <Skeleton className="h-6 w-48 rounded-full" />
              ) : (
                <>
                  <ToneBadge
                    tone="info"
                    icon="Info"
                    label={`Versi Pemberitahuan Privasi: ${privacyVersion}`}
                  />
                  <ToneBadge
                    tone="neutral"
                    icon="FileCheck"
                    label={`Versi Persetujuan: ${consentVersion}`}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto max-w-[var(--public-max)] px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8">
        {/* Mobile collapsible TOC */}
        <div className="mb-6 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] lg:hidden">
          <button
            type="button"
            aria-expanded={mobileTocOpen}
            aria-controls="mobile-privacy-toc"
            onClick={() => setMobileTocOpen((o) => !o)}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-[14px] font-semibold text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-2">
              <List className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Daftar Bagian</span>
            </span>
            <ChevronDown
              className={[
                'h-4 w-4 text-[var(--text-secondary)] transition-transform duration-150',
                mobileTocOpen ? 'rotate-180' : '',
              ].join(' ')}
              aria-hidden="true"
            />
          </button>
          <AccordionContent open={mobileTocOpen} id="mobile-privacy-toc">
            <nav
              aria-label="Daftar bagian pemberitahuan privasi"
              className="border-t border-[var(--border-subtle)] px-4 py-3"
            >
              <ol className="m-0 list-none space-y-1.5 p-0 text-[14px]">
                {PRIVACY_SECTIONS.map((sec) => (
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
            aria-label="Daftar bagian pemberitahuan privasi"
            className="hidden lg:sticky lg:top-[calc(var(--navbar-height)+1.5rem)] lg:col-span-3 lg:block"
          >
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                <ShieldCheck
                  className="h-4 w-4 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span>Navigasi Dokumen</span>
              </p>
              <ol className="mt-3 m-0 list-none space-y-1 p-0 text-[13px]">
                {PRIVACY_SECTIONS.map((sec) => (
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

          {/* 720px Prose Column */}
          <article className="min-w-0 max-w-[var(--prose-max)] space-y-10 lg:col-span-9">
            <section id="ringkasan" className="space-y-3">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Versi Kebijakan & Ruang Lingkup
              </h2>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Pemberitahuan ini (versi{' '}
                <strong className="text-[var(--text-primary)]">
                  {privacyVersion}
                </strong>
                , persetujuan versi{' '}
                <strong className="text-[var(--text-primary)]">
                  {consentVersion}
                </strong>
                ) menjelaskan bagaimana AlurRuang memproses data pemohon,
                jadwal kegiatan, dan dokumen permohonan peminjaman fasilitas
                kampus. Saat mengajukan permohonan, Anda diminta menyetujui
                ketentuan pemrosesan data sesuai versi aktif ini.
              </p>
            </section>

            <section id="data-dikumpulkan" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Data yang Dikumpulkan
              </h2>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Data berikut hanya diminta apabila relevan dengan proses
                pemeriksaan surat dan konfirmasi operasional ruangan:
              </p>
              <ul className="m-0 list-disc space-y-2 pl-5 text-[15px] leading-[24px] text-[var(--text-primary)]">
                <li>
                  <strong>Identitas & Kontak Pemohon:</strong> nama lengkap,
                  kategori pemohon (UKM, Ormawa, Mahasiswa, atau Unit Internal),
                  nama organisasi, nomor identitas (NIM/NIP bila diisi), alamat
                  email, dan nomor telepon opsional.
                </li>
                <li>
                  <strong>Detail Kegiatan & Jadwal:</strong> nama kegiatan,
                  kategori, deskripsi singkat, perkiraan jumlah peserta,
                  kebutuhan perlengkapan, preferensi fleksibilitas, serta
                  tanggal dan jam WIB.
                </li>
                <li>
                  <strong>Dokumen Lampiran:</strong> berkas surat permohonan
                  (PDF) dan dokumen pendukung sesuai persyaratan ruangan.
                </li>
                <li>
                  <strong>Jejak Audit Operasional:</strong> catatan waktu
                  keputusan, revisi, dan perubahan status oleh petugas berwenang
                  dengan penyamaran data sensitif.
                </li>
              </ul>
            </section>

            <section id="matriks-visibilitas" className="space-y-4 border-t border-[var(--border-subtle)] pt-8">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Matriks Visibilitas Data
              </h2>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                AlurRuang menerapkan pembatasan akses berbasis peran dan
                cakupan unit secara ketat:
              </p>

              <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]">
                <table className="w-full border-collapse text-left text-[14px]">
                  <caption className="sr-only">
                    Matriks visibilitas data berdasarkan peran pengguna di AlurRuang
                  </caption>
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)]">
                      <th scope="col" className="px-4 py-3 font-semibold text-[var(--text-secondary)]">
                        Pihak
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold text-[var(--text-secondary)]">
                        Data yang Dapat Dilihat
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold text-[var(--text-secondary)]">
                        Data yang Disembunyikan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    <tr>
                      <td className="px-4 py-3 align-top font-semibold text-[var(--text-primary)]">
                        Pengunjung Publik (Katalog & Kalender)
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Spesifikasi ruangan, jam operasional WIB, status slot
                        (Tersedia, Terpesan, Tidak tersedia), serta jumlah
                        anonim pengajuan bersaing.
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Seluruh nama pemohon, NIM/NIP, email, nama kegiatan,
                        catatan, dan dokumen lampiran.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top font-semibold text-[var(--text-primary)]">
                        Pemohon Terverifikasi (Kode Akses Privat)
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Detail lengkap pengajuan miliknya sendiri, versi
                        dokumen, alasan publik keputusan petugas, tawaran
                        alternatif, dan bukti booking.
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Pengajuan milik orang lain serta catatan internal
                        petugas.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top font-semibold text-[var(--text-primary)]">
                        Admin Ditmawa
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Pengajuan fasilitas umum yang memerlukan pemeriksaan
                        surat beserta dokumennya.
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Pengajuan fasilitas fakultas dan pengaturan tata kelola
                        sistem.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top font-semibold text-[var(--text-primary)]">
                        Admin Gedung (LOGAS/ASUS)
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Pengajuan fasilitas umum pada gedung yang ditugaskan
                        setelah masuk Tahap 2, serta jumlah agregat anonim
                        pengajuan tahap surat.
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Detail pemohon/surat yang belum diajukan ke gedung,
                        gedung di luar penugasan, dan fasilitas fakultas.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top font-semibold text-[var(--text-primary)]">
                        Admin Fakultas
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Pengajuan, ruangan, dan jadwal khusus fakultas yang
                        ditugaskan kepadanya.
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Data fasilitas umum dan fakultas lain di luar penugasan.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 align-top font-semibold text-[var(--text-primary)]">
                        Super Admin
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Pengelolaan unit, penugasan akun petugas, konfigurasi
                        global, dan log audit teredaksi.
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        Tidak melakukan persetujuan operasional pengajuan dan
                        tidak membuka dokumen privat pemohon.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section id="pelacakan-minimal" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <h2 className="heading-2 text-[var(--text-primary)]">
                Pelacakan Publik Minimal
              </h2>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Status fitur pencarian publik ringkas saat ini:{' '}
                <strong className="text-[var(--text-primary)]">
                  {publicSummaryEnabled ? 'Aktif dengan batasan privasi' : 'Dinonaktifkan (wajib Kode Akses Privat)'}
                </strong>
                . Pencarian berbasis nama pemohon dan nama kegiatan dibatasi
                laju permintaannya (<em>rate-limited</em>) dan hanya menampilkan
                ringkasan status bila ada tepat satu kecocokan. Jika terdapat
                lebih dari satu pengajuan dengan kombinasi yang sama, sistem
                tidak pernah menampilkan daftar dan mewajibkan verifikasi Kode
                Akses Privat.
              </p>
            </section>

            <section id="keamanan-kode" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                <h2 className="heading-2 text-[var(--text-primary)]">
                  Keamanan Kode Akses Privat
                </h2>
              </div>
              <ul className="m-0 list-disc space-y-2 pl-5 text-[15px] leading-[24px] text-[var(--text-primary)]">
                <li>
                  Kode Akses Privat hanya ditampilkan satu kali saat pengajuan
                  berhasil dibuat dan disimpan dalam bentuk nilai hash, bukan
                  teks terbuka.
                </li>
                <li>
                  Sesi pemohon terverifikasi disimpan sementara pada sesi tab
                  peramban (<em>session storage</em>) khusus untuk satu
                  pengajuan dan berakhir otomatis saat sesi ditutup atau keluar.
                </li>
                <li>
                  Jangan mencantumkan Kode Akses Privat di dalam tautan yang
                  dibagikan secara publik.
                </li>
              </ul>
            </section>

            <section id="akses-dokumen" className="space-y-3 border-t border-[var(--border-subtle)] pt-8">
              <div className="flex items-center gap-2.5">
                <FileText className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
                <h2 className="heading-2 text-[var(--text-primary)]">
                  Akses Dokumen Terotorisasi
                </h2>
              </div>
              <p className="text-[16px] leading-[26px] text-[var(--text-secondary)]">
                Seluruh dokumen lampiran pemohon (surat permohonan, proposal,
                atau bukti tambahan) tidak pernah dipublikasikan melalui tautan
                terbuka permanen. Pratinjau dan unduhan dokumen hanya diberikan
                melalui izin sementara setelah sesi pemohon atau sesi petugas
                terverifikasi sesuai cakupan pengajuan.
              </p>
            </section>

            <section id="penafian-simulasi" className="space-y-4 border-t border-[var(--border-subtle)] pt-8">
              <div className="flex items-center gap-2.5">
                <Lock className="h-5 w-5 text-[var(--text-secondary)]" aria-hidden="true" />
                <h2 className="heading-2 text-[var(--text-primary)]">
                  Penafian Lingkungan Simulasi / Prototipe
                </h2>
              </div>

              <AlertBanner
                tone="warning"
                title="Prototipe — Mode Simulasi Lokal"
                description="AlurRuang versi ini berjalan sebagai prototipe simulasi frontend pada peramban lokal Anda. Seluruh gedung, ruangan, jadwal, dan akun petugas merupakan data sintetis untuk keperluan demonstrasi dan pengujian alur kerja, bukan sistem peminjaman resmi suatu institusi."
              />

              <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
                Jangan mengunggah dokumen pribadi sensitif, data kependudukan,
                atau rahasia resmi ke lingkungan simulasi ini. Data simulasi
                tersimpan secara lokal pada penyimpanan peramban perangkat Anda
                dan dapat dibersihkan kapan saja melalui pengaturan peramban.
              </p>
            </section>

            {/* Footer navigation */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-6">
              <Button
                variant="secondary"
                leadingIcon={<ArrowLeft className="h-4 w-4" />}
                onClick={handleSafeBack}
              >
                Kembali ke Halaman Sebelumnya
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/panduan"
                  className="btn btn-ghost min-h-[44px] px-3 py-2 text-[14px]"
                >
                  Panduan & FAQ
                </Link>
                <Link
                  href="/"
                  className="btn btn-primary min-h-[44px] px-4 py-2 text-[14px]"
                >
                  Ke Beranda
                </Link>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
