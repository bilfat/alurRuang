'use client';

// Admin navigation sidebar with role-scoped menu items, Lucide icons,
// server-computed actionable badges, and collapsible 248px/72px desktop state.
// PRD Ref: A03, D01–D06, L01–L12, F01–F12, S01–S07, M07; Design Ref: §7.2, §7.3

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Building2,
  CalendarDays,
  CalendarX2,
  DoorOpen,
  FileText,
  History,
  Inbox,
  LayoutDashboard,
  LogOut,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PanelsTopLeft,
  School,
  ScrollText,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import type { AdminOverviewStats } from '@/lib/api';
import type { RoleCode } from '@/types/domain';
import { RoleBadge, Skeleton, Tooltip } from '@/components/ui';
import { useOverlay } from '@/components/overlays/OverlayContext';
import {
  useAdminSession,
  type SuperSidebarCounts,
} from './AdminSessionContext';

const SIDEBAR_STORAGE_KEY = 'alurruang:ui:sidebar-collapsed';

export interface AdminNavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  exact?: boolean;
  hasBadge?: boolean;
  badgeCount?: number;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

export function getAdminNavGroups(
  role: Exclude<RoleCode, 'PUBLIC'>,
  counts: AdminOverviewStats | null,
  superCounts: SuperSidebarCounts | null,
): AdminNavGroup[] {
  if (role === 'DITMAWA') {
    return [
      {
        label: 'Workspace',
        items: [
          {
            label: 'Overview',
            href: '/admin/ditmawa',
            icon: LayoutDashboard,
            exact: true,
          },
          {
            label: 'Pengajuan Surat',
            href: '/admin/ditmawa/pengajuan',
            icon: FileText,
            hasBadge: true,
            badgeCount: counts?.pending_review_count,
          },
        ],
      },
      {
        label: 'Referensi',
        items: [
          {
            label: 'Kalender Umum',
            href: '/admin/ditmawa/kalender',
            icon: CalendarDays,
          },
          {
            label: 'Direktori Fasilitas',
            href: '/admin/ditmawa/fasilitas',
            icon: Building2,
          },
          {
            label: 'Riwayat Keputusan',
            href: '/admin/ditmawa/riwayat',
            icon: History,
          },
        ],
      },
    ];
  }

  if (role === 'LOGAS') {
    const actionableBooking =
      counts !== null
        ? counts.pending_review_count + counts.cancellation_requests_count
        : undefined;
    return [
      {
        label: 'Workspace',
        items: [
          {
            label: 'Overview',
            href: '/admin/logas',
            icon: LayoutDashboard,
            exact: true,
          },
          {
            label: 'Pengajuan per Gedung',
            href: '/admin/logas/pengajuan',
            icon: Inbox,
            hasBadge: true,
            badgeCount: actionableBooking,
          },
        ],
      },
      {
        label: 'Fasilitas',
        items: [
          {
            label: 'Gedung',
            href: '/admin/logas/gedung',
            icon: Building2,
          },
          {
            label: 'Ruangan',
            href: '/admin/logas/ruangan',
            icon: DoorOpen,
          },
          {
            label: 'Kalender Booking',
            href: '/admin/logas/kalender',
            icon: CalendarDays,
          },
        ],
      },
      {
        label: 'Penanganan',
        items: [
          {
            label: 'Konflik Jadwal',
            href: '/admin/logas/konflik',
            icon: CalendarX2,
            hasBadge: true,
            badgeCount: counts?.active_conflicts_count,
          },
          {
            label: 'Riwayat Peminjaman',
            href: '/admin/logas/riwayat',
            icon: History,
          },
        ],
      },
    ];
  }

  if (role === 'FACULTY') {
    const actionableFaculty =
      counts !== null
        ? counts.pending_review_count + counts.cancellation_requests_count
        : undefined;
    return [
      {
        label: 'Workspace',
        items: [
          {
            label: 'Overview',
            href: '/admin/fakultas',
            icon: LayoutDashboard,
            exact: true,
          },
          {
            label: 'Pengajuan Fakultas',
            href: '/admin/fakultas/pengajuan',
            icon: Inbox,
            hasBadge: true,
            badgeCount: actionableFaculty,
          },
        ],
      },
      {
        label: 'Fasilitas',
        items: [
          {
            label: 'Gedung Fakultas',
            href: '/admin/fakultas/gedung',
            icon: School,
          },
          {
            label: 'Ruangan',
            href: '/admin/fakultas/ruangan',
            icon: DoorOpen,
          },
          {
            label: 'Kalender Ruangan',
            href: '/admin/fakultas/kalender',
            icon: CalendarDays,
          },
        ],
      },
      {
        label: 'Penanganan',
        items: [
          {
            label: 'Konflik Jadwal',
            href: '/admin/fakultas/konflik',
            icon: CalendarX2,
            hasBadge: true,
            badgeCount: counts?.active_conflicts_count,
          },
          {
            label: 'Riwayat Peminjaman',
            href: '/admin/fakultas/riwayat',
            icon: History,
          },
        ],
      },
    ];
  }

  return [
    {
      label: 'Sistem',
      items: [
        {
          label: 'Overview Sistem',
          href: '/admin/super',
          icon: LayoutDashboard,
          exact: true,
        },
        {
          label: 'Akun Petugas',
          href: '/admin/super/akun',
          icon: Users,
          hasBadge: true,
          badgeCount: superCounts?.invited_accounts_count,
        },
        {
          label: 'Unit & Fakultas',
          href: '/admin/super/unit',
          icon: Network,
        },
        {
          label: 'Hak Akses & Assignment',
          href: '/admin/super/assignment',
          icon: ShieldCheck,
          hasBadge: true,
          badgeCount: superCounts?.orphan_buildings_count,
        },
        {
          label: 'Konfigurasi',
          href: '/admin/super/konfigurasi',
          icon: Settings,
        },
        {
          label: 'Audit Log',
          href: '/admin/super/audit',
          icon: ScrollText,
        },
        {
          label: 'Direktori Global',
          href: '/admin/super/fasilitas',
          icon: Building2,
        },
      ],
    },
  ];
}

export function isAdminRouteActive(
  pathname: string,
  href: string,
  exact?: boolean,
): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { openOverlay } = useOverlay();
  const {
    account,
    counts,
    superCounts,
    countsLoading,
    isDirty,
    guardNavigation,
  } = useAdminSession();

  const [collapsed, setCollapsed] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === '1') setCollapsed(true);
    } catch {
      // Ignore restricted storage
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore restricted storage
      }
      return next;
    });
  };

  if (!account) return null;

  const groups = getAdminNavGroups(account.role, counts, superCounts);

  const handleLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    if (!isDirty || pathname === href) return;
    event.preventDefault();
    guardNavigation(() => {
      router.push(href);
    });
  };

  const renderNavRow = (item: AdminNavItem) => {
    const active = isAdminRouteActive(pathname, item.href, item.exact);
    const Icon = item.icon;
    const hasBadgeSlot = Boolean(item.hasBadge);
    const isBadgePending =
      hasBadgeSlot && (countsLoading || item.badgeCount === undefined);
    const showBadge = typeof item.badgeCount === 'number' && item.badgeCount > 0;

    const linkNode = (
      <Link
        key={item.href}
        href={item.href}
        onClick={(e) => handleLinkClick(e, item.href)}
        aria-current={active ? 'page' : undefined}
        aria-label={collapsed ? item.label : undefined}
        className={[
          'group flex min-h-[44px] items-center rounded-[var(--radius-md)] transition-colors no-underline',
          collapsed ? 'justify-center px-2' : 'justify-between gap-2.5 px-3',
          active
            ? 'bg-[var(--brand-50)] font-semibold text-[var(--brand-800)]'
            : 'font-medium text-[var(--slate-700)] hover:bg-[var(--slate-100)] hover:text-[var(--text-primary)]',
        ].join(' ')}
      >
        <span className="flex min-w-0 items-center gap-3">
          <Icon
            className={[
              'h-5 w-5 shrink-0',
              active
                ? 'text-[var(--brand-700)]'
                : 'text-[var(--slate-500)] group-hover:text-[var(--slate-700)]',
            ].join(' ')}
            aria-hidden={true}
          />
          {!collapsed ? (
            <span className="truncate text-[14px] leading-[20px]">
              {item.label}
            </span>
          ) : null}
        </span>

        {!collapsed && hasBadgeSlot ? (
          isBadgePending ? (
            <Skeleton className="h-5 w-6 rounded-full" />
          ) : showBadge ? (
            <span className="tabular inline-flex min-w-[22px] items-center justify-center rounded-full bg-[var(--slate-200)] px-1.5 py-0.5 text-[11px] leading-[14px] font-semibold text-[var(--slate-800)]">
              {item.badgeCount}
            </span>
          ) : null
        ) : null}
      </Link>
    );

    if (collapsed) {
      return (
        <Tooltip key={item.href} side="right" content={item.label}>
          {linkNode}
        </Tooltip>
      );
    }

    return linkNode;
  };

  return (
    <aside
      aria-label="Navigasi petugas"
      className={[
        'sticky top-0 hidden h-[100dvh] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface)] transition-[width] duration-200 lg:flex',
        collapsed
          ? 'w-[var(--sidebar-collapsed)]'
          : 'w-[var(--sidebar-width)]',
      ].join(' ')}
    >
      {/* Header */}
      <div
        className={[
          'flex min-h-[64px] shrink-0 items-center border-b border-[var(--border-subtle)] px-3',
          collapsed ? 'justify-center' : 'justify-between gap-2 px-4',
        ].join(' ')}
      >
        {!collapsed ? (
          <Link
            href="/admin"
            onClick={(e) => handleLinkClick(e, '/admin')}
            className="flex min-w-0 items-center gap-2.5 no-underline"
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--brand-700)] text-[var(--white)]"
              aria-hidden="true"
            >
              <PanelsTopLeft className="h-4 w-4" />
            </span>
            <span className="font-heading text-[18px] font-bold tracking-[-0.035em] text-[var(--brand-700)]">
              AlurRuang
            </span>
          </Link>
        ) : null}

        <Tooltip
          side="right"
          content={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
        >
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            aria-expanded={!collapsed}
            className="inline-flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </Tooltip>
      </div>

      {/* Role chip */}
      {!collapsed ? (
        <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-3">
          <RoleBadge role={account.role} />
        </div>
      ) : null}

      {/* Scrollable nav groups */}
      <nav
        aria-label="Menu utama petugas"
        className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
      >
        {groups.map((group) => (
          <div key={group.label} className="space-y-1">
            {!collapsed ? (
              <p className="px-3 pb-1 text-[12px] leading-[18px] font-semibold tracking-[0.06em] text-[var(--text-muted)] uppercase">
                {group.label}
              </p>
            ) : null}
            <div className="space-y-1">
              {group.items.map((item) => renderNavRow(item))}
            </div>
          </div>
        ))}
      </nav>

      {/* Account footer */}
      <div className="shrink-0 space-y-1 border-t border-[var(--border-subtle)] p-2.5">
        {renderNavRow({
          label: 'Profil',
          href: '/admin/profil',
          icon: UserRound,
        })}

        {collapsed ? (
          <Tooltip side="right" content="Keluar">
            <button
              type="button"
              aria-label="Keluar"
              onClick={() => openOverlay('logout', { isDirty })}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--slate-700)] transition-colors hover:bg-[var(--danger-bg)] hover:text-[var(--danger-fg)]"
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
            </button>
          </Tooltip>
        ) : (
          <button
            type="button"
            onClick={() => openOverlay('logout', { isDirty })}
            className="flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-[var(--radius-md)] px-3 text-[14px] font-medium text-[var(--slate-700)] transition-colors hover:bg-[var(--danger-bg)] hover:text-[var(--danger-fg)]"
          >
            <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        )}
      </div>
    </aside>
  );
}
