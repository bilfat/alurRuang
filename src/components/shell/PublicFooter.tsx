// Solid public footer with honest simulation notice and zero fabricated contacts/partners.
// PRD Ref: P01–P16; Design Ref: §1.2, §7.1

import Link from 'next/link';
import { PanelsTopLeft } from 'lucide-react';

export function PublicFooter() {
  return (
    <footer className="mt-auto border-t border-[var(--border-subtle)] bg-[var(--slate-100)] text-[var(--text-primary)]">
      <div className="mx-auto max-w-[var(--public-max)] px-4 py-10 md:px-6 md:py-12 min-[1200px]:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {/* Brand & honest simulation disclosure */}
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 no-underline"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--brand-700)] text-[var(--white)]"
                aria-hidden="true"
              >
                <PanelsTopLeft className="h-[18px] w-[18px]" />
              </span>
              <span className="font-heading text-[20px] leading-none font-bold tracking-[-0.035em] text-[var(--brand-700)]">
                AlurRuang
              </span>
            </Link>
            <p className="max-w-[38ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
              Portal terpadu untuk memeriksa ketersediaan ruangan, mengajukan
              surat peminjaman, melacak progres, dan mengelola jadwal fasilitas
              kampus.
            </p>
            <p className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1 text-[12px] font-semibold text-[var(--text-secondary)]">
              Prototipe — Mode Simulasi
            </p>
          </div>

          {/* Public portal links */}
          <div className="space-y-3">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Layanan Pemohon
            </h2>
            <ul className="m-0 list-none space-y-2 p-0 text-[14px]">
              <li>
                <Link
                  href="/fasilitas"
                  className="text-[var(--text-secondary)] no-underline hover:text-[var(--primary)] hover:underline"
                >
                  Katalog Fasilitas
                </Link>
              </li>
              <li>
                <Link
                  href="/kalender"
                  className="text-[var(--text-secondary)] no-underline hover:text-[var(--primary)] hover:underline"
                >
                  Kalender Ketersediaan
                </Link>
              </li>
              <li>
                <Link
                  href="/lacak"
                  className="text-[var(--text-secondary)] no-underline hover:text-[var(--primary)] hover:underline"
                >
                  Lacak Pengajuan
                </Link>
              </li>
              <li>
                <Link
                  href="/pengajuan/baru"
                  className="text-[var(--text-secondary)] no-underline hover:text-[var(--primary)] hover:underline"
                >
                  Ajukan Peminjaman
                </Link>
              </li>
            </ul>
          </div>

          {/* Governance & support links */}
          <div className="space-y-3">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Informasi & Petugas
            </h2>
            <ul className="m-0 list-none space-y-2 p-0 text-[14px]">
              <li>
                <Link
                  href="/panduan"
                  className="text-[var(--text-secondary)] no-underline hover:text-[var(--primary)] hover:underline"
                >
                  Panduan & FAQ
                </Link>
              </li>
              <li>
                <Link
                  href="/privasi"
                  className="text-[var(--text-secondary)] no-underline hover:text-[var(--primary)] hover:underline"
                >
                  Pemberitahuan Privasi
                </Link>
              </li>
              <li>
                <Link
                  href="/admin/login"
                  className="text-[var(--text-secondary)] no-underline hover:text-[var(--primary)] hover:underline"
                >
                  Login Petugas
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 border-t border-[var(--border-subtle)] pt-5 text-[13px] leading-[20px] text-[var(--text-secondary)]">
          <p>
            Seluruh jadwal, ruangan, dan status dalam lingkungan ini merupakan
            data simulasi lokal (zona waktu WIB / Asia/Jakarta) dan bukan
            layanan peminjaman resmi institusi.
          </p>
        </div>
      </div>
    </footer>
  );
}
