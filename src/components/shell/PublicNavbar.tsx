'use client';

// Sticky glassmorphic public portal navigation bar (desktop full menu >=1200px,
// compact CTA + 44px hamburger -> right drawer M30 below 1200px).
// PRD Ref: P01–P16, M30; Design Ref: §1.2, §5, §7.1

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, PanelsTopLeft } from 'lucide-react';
import { useStudentSession } from '@/components/auth/StudentSimMenu';
import { useOverlay } from '@/components/overlays/OverlayContext';

export interface PublicNavItem {
  label: string;
  href: string;
  match: (pathname: string) => boolean;
}

export const PUBLIC_NAV_ITEMS: PublicNavItem[] = [
  {
    label: 'Beranda',
    href: '/',
    match: (p) => p === '/',
  },
  {
    label: 'Fasilitas',
    href: '/fasilitas',
    match: (p) => p === '/fasilitas' || p.startsWith('/fasilitas/'),
  },
  {
    label: 'Kalender',
    href: '/kalender',
    match: (p) => p === '/kalender' || p.startsWith('/kalender/'),
  },
  {
    label: 'Lacak Pengajuan',
    href: '/lacak',
    match: (p) =>
      p === '/lacak' ||
      p.startsWith('/lacak/') ||
      (p.startsWith('/pengajuan/') &&
        p !== '/pengajuan/baru' &&
        p !== '/pengajuan/berhasil'),
  },
  {
    label: 'Panduan',
    href: '/panduan',
    match: (p) => p === '/panduan' || p.startsWith('/panduan/'),
  },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const { openOverlay } = useOverlay();
  const { session: studentSession, busy: studentBusy, logout: logoutStudent } =
    useStudentSession();
  const [scrolled, setScrolled] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 4);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isWizardActive =
    pathname === '/pengajuan/baru' || pathname === '/pengajuan/berhasil';

  return (
    <header
      className={[
        'glass-nav sticky top-0 z-[var(--z-nav)] transition-shadow',
        scrolled ? 'shadow-[var(--shadow-1)]' : '',
      ].join(' ')}
    >
      <div className="mx-auto flex h-[var(--navbar-height)] max-w-[var(--public-max)] items-center justify-between gap-4 px-4 md:px-6 min-[1200px]:px-8">
        {/* Brand logo */}
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-[var(--radius-md)] py-1 no-underline"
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

        {/* Desktop navigation (>= 1200px) */}
        <nav
          aria-label="Navigasi utama portal publik"
          className="hidden items-center gap-2 min-[1200px]:flex"
        >
          {PUBLIC_NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            const displayLabel =
              item.href === '/lacak' && studentSession
                ? 'Riwayat Pengajuan'
                : item.label;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={[
                  'inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] px-3.5 py-2 text-[14px] leading-[20px] transition-colors no-underline',
                  active
                    ? 'bg-[var(--brand-50)] font-semibold text-[var(--brand-800)]'
                    : 'font-medium text-[var(--slate-700)] hover:bg-[var(--slate-100)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                {displayLabel}
              </Link>
            );
          })}
        </nav>

        {/* Desktop actions (>= 1200px) */}
        <div className="hidden items-center gap-2 min-[1200px]:flex">
          {studentSession ? (
            <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--info-border)]/35 bg-[var(--info-bg)] px-2.5 py-1.5 text-[13px] text-[var(--info-fg)]">
              <Link
                href="/lacak"
                className="max-w-[150px] truncate font-semibold text-[var(--info-fg)] no-underline hover:underline"
              >
                {studentSession.full_name}
              </Link>
              <button
                type="button"
                disabled={studentBusy}
                onClick={() => void logoutStudent()}
                className="cursor-pointer rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[12px] font-semibold text-[var(--danger-fg)] transition-colors hover:bg-[var(--danger-bg)] disabled:opacity-50"
              >
                Keluar
              </button>
            </div>
          ) : (
            <Link
              href="/admin/login"
              className="btn btn-ghost min-h-[40px] px-3.5 py-2 text-[14px] text-[var(--slate-700)]"
            >
              Masuk
            </Link>
          )}
          <Link
            href="/pengajuan/baru"
            aria-current={isWizardActive ? 'page' : undefined}
            className="btn btn-primary min-h-[44px] px-4 py-2.5 text-[14px]"
          >
            Ajukan Peminjaman
          </Link>
        </div>

        {/* Compact mobile/tablet actions (< 1200px) */}
        <div className="flex items-center gap-2 min-[1200px]:hidden">
          <Link
            href="/pengajuan/baru"
            aria-current={isWizardActive ? 'page' : undefined}
            className="btn btn-primary min-h-[44px] px-3.5 py-2 text-[14px]"
          >
            Ajukan
          </Link>
          <button
            type="button"
            aria-label="Buka menu navigasi"
            onClick={() =>
              openOverlay('mobile-nav', {
                variant: 'public',
                pathname,
              })
            }
            className="inline-flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--slate-700)] transition-colors hover:bg-[var(--slate-100)]"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
