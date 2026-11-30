'use client';

// PRD Ref: M30; Design Ref: §7.1, §7.2, §13
// Mobile navigation drawer: right slide-in for public portal (<1200px),
// left slide-in for admin dashboard (<1024px).

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, PanelsTopLeft, UserRound } from 'lucide-react';
import type { AdminOverviewStats } from '@/lib/api';
import type { AdminAccount, Building } from '@/types/domain';
import { RoleBadge, Skeleton } from '@/components/ui';
import {
  OverlayBody,
  OverlayHeader,
} from '@/components/overlays/OverlayHost';
import type { OverlayInjectedProps } from '@/components/overlays/registry';
import {
  getAdminNavGroups,
  isAdminRouteActive,
} from './AdminSidebar';
import type {
  ScopedFacultyOption,
  SuperSidebarCounts,
} from './AdminSessionContext';
import { PUBLIC_NAV_ITEMS } from './PublicNavbar';
import { ScopeSelector } from './ScopeSelector';
import {
  StudentSimMenu,
  useStudentSession,
} from '@/components/auth/StudentSimMenu';

export interface MobileAdminDrawerData {
  account: AdminAccount;
  counts: AdminOverviewStats | null;
  superCounts: SuperSidebarCounts | null;
  countsLoading: boolean;
  assignedBuildings: Building[];
  assignedFaculties: ScopedFacultyOption[];
  activeBuildingId: string | null;
  activeFacultyId: string | null;
  onSelectBuilding: (buildingId: string | null) => void;
  onSelectFaculty: (facultyId: string | null) => void;
  isDirty: boolean;
  guardNavigation: (fn: () => void) => void;
}

export interface MobileNavDrawerComponentProps {
  variant: 'public' | 'admin';
  pathname?: string;
  adminData?: MobileAdminDrawerData;
}

export function MobileNavDrawer({
  variant,
  pathname: initialPathname,
  adminData,
  close,
  replace,
  pending,
}: MobileNavDrawerComponentProps & OverlayInjectedProps) {
  const livePathname = usePathname();
  const router = useRouter();
  const { session: studentSession } = useStudentSession();
  const currentPath = livePathname || initialPathname || '/';
  const mountedPathRef = React.useRef(currentPath);

  // Automatically close drawer when route changes
  React.useEffect(() => {
    if (livePathname && livePathname !== mountedPathRef.current) {
      close();
    }
  }, [livePathname, close]);

  if (variant === 'public') {
    return (
      <>
        <OverlayHeader
          title="Menu"
          icon={<PanelsTopLeft className="h-5 w-5 text-[var(--brand-700)]" />}
          onClose={close}
          closeDisabled={pending}
        />

        <OverlayBody className="flex flex-col justify-between gap-6">
          <nav aria-label="Menu navigasi publik" className="space-y-1.5">
            {PUBLIC_NAV_ITEMS.map((item) => {
              const active = item.match(currentPath);
              const displayLabel =
                item.href === '/lacak' && studentSession
                  ? 'Riwayat Pengajuan'
                  : item.label;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={close}
                  aria-current={active ? 'page' : undefined}
                  className={[
                    'flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3.5 py-2.5 text-[15px] transition-colors no-underline',
                    active
                      ? 'bg-[var(--brand-50)] font-semibold text-[var(--brand-800)]'
                      : 'font-medium text-[var(--slate-700)] hover:bg-[var(--slate-100)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  {displayLabel}
                </Link>
              );
            })}

            <div className="pt-3">
              <Link
                href="/pengajuan/baru"
                onClick={close}
                className="btn btn-primary min-h-[48px] w-full text-[14px]"
              >
                Ajukan Peminjaman
              </Link>
            </div>
          </nav>

          <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4 pb-[env(safe-area-inset-bottom)]">
            <StudentSimMenu loginLabel="Masuk Akun" onNavigate={close} />
          </div>
        </OverlayBody>
      </>
    );
  }

  // Admin variant
  if (!adminData) {
    return (
      <>
        <OverlayHeader title="Menu Petugas" onClose={close} />
        <OverlayBody>
          <p className="text-[14px] text-[var(--text-secondary)]">
            Memuat navigasi petugas…
          </p>
        </OverlayBody>
      </>
    );
  }

  const {
    account,
    counts,
    superCounts,
    countsLoading,
    assignedBuildings,
    assignedFaculties,
    activeBuildingId,
    activeFacultyId,
    onSelectBuilding,
    onSelectFaculty,
    isDirty,
    guardNavigation,
  } = adminData;

  const groups = getAdminNavGroups(account.role, counts, superCounts);

  const navigateAdmin = (href: string) => {
    close();
    if (currentPath === href) return;
    if (isDirty) {
      guardNavigation(() => {
        router.push(href);
      });
      return;
    }
    router.push(href);
  };

  return (
    <>
      <OverlayHeader
        title="AlurRuang"
        description={account.full_name}
        icon={<PanelsTopLeft className="h-5 w-5 text-[var(--brand-700)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="flex flex-col gap-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="space-y-3">
          <RoleBadge role={account.role} />
          <ScopeSelector
            account={account}
            assignedBuildings={assignedBuildings}
            assignedFaculties={assignedFaculties}
            activeBuildingId={activeBuildingId}
            onSelectBuilding={(id) => {
              close();
              onSelectBuilding(id);
            }}
            activeFacultyId={activeFacultyId}
            onSelectFaculty={(id) => {
              close();
              onSelectFaculty(id);
            }}
            fullWidth
          />
        </div>

        <nav aria-label="Menu navigasi petugas" className="space-y-5">
          {groups.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="px-3 pb-1 text-[12px] font-semibold tracking-[0.06em] text-[var(--text-muted)] uppercase">
                {group.label}
              </p>
              {group.items.map((item) => {
                const active = isAdminRouteActive(
                  currentPath,
                  item.href,
                  item.exact,
                );
                const Icon = item.icon;
                const hasBadgeSlot = Boolean(item.hasBadge);
                const isBadgePending =
                  hasBadgeSlot && (countsLoading || item.badgeCount === undefined);
                const showBadge =
                  typeof item.badgeCount === 'number' && item.badgeCount > 0;
                return (
                  <button
                    key={item.href}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigateAdmin(item.href)}
                    className={[
                      'flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-[var(--radius-md)] px-3 text-left transition-colors',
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
                            : 'text-[var(--slate-500)]',
                        ].join(' ')}
                        aria-hidden={true}
                      />
                      <span className="truncate text-[14px]">{item.label}</span>
                    </span>

                    {hasBadgeSlot ? (
                      isBadgePending ? (
                        <Skeleton className="h-5 w-6 rounded-full" />
                      ) : showBadge ? (
                        <span className="tabular inline-flex min-w-[22px] items-center justify-center rounded-full bg-[var(--slate-200)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--slate-800)]">
                          {item.badgeCount}
                        </span>
                      ) : null
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="mt-auto space-y-1 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            aria-current={
              isAdminRouteActive(currentPath, '/admin/profil')
                ? 'page'
                : undefined
            }
            onClick={() => navigateAdmin('/admin/profil')}
            className={[
              'flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-[var(--radius-md)] px-3 text-left text-[14px] transition-colors',
              isAdminRouteActive(currentPath, '/admin/profil')
                ? 'bg-[var(--brand-50)] font-semibold text-[var(--brand-800)]'
                : 'font-medium text-[var(--slate-700)] hover:bg-[var(--slate-100)]',
            ].join(' ')}
          >
            <UserRound className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Profil</span>
          </button>

          <button
            type="button"
            onClick={() => replace('logout', { isDirty })}
            className="flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-[var(--radius-md)] px-3 text-left text-[14px] font-medium text-[var(--danger-fg)] transition-colors hover:bg-[var(--danger-bg)]"
          >
            <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </OverlayBody>
    </>
  );
}
