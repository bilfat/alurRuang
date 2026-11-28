'use client';

// Sticky 64px admin topbar with contextual breadcrumb, scope selector, and avatar menu.
// PRD Ref: A03, M07, M30; Design Ref: §5, §7.2
// Strictly NO fake global search or non-functional notification bell.

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import * as RadixDropdown from '@radix-ui/react-dropdown-menu';
import { ArrowLeft, LogOut, Menu, UserRound } from 'lucide-react';
import { Breadcrumb, RoleBadge, type BreadcrumbItem } from '@/components/ui';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useAdminSession } from './AdminSessionContext';
import { ScopeSelector } from './ScopeSelector';

const SEGMENT_LABELS: Record<string, string> = {
  ditmawa: 'Ditmawa',
  logas: 'LOGAS/ASUS',
  fakultas: 'Fakultas',
  super: 'Super Admin',
  pengajuan: 'Pengajuan',
  kalender: 'Kalender',
  fasilitas: 'Fasilitas',
  riwayat: 'Riwayat',
  gedung: 'Gedung',
  ruangan: 'Ruangan',
  aturan: 'Aturan Ruangan',
  konflik: 'Konflik Jadwal',
  akun: 'Akun Petugas',
  unit: 'Unit & Fakultas',
  assignment: 'Hak Akses & Assignment',
  konfigurasi: 'Konfigurasi',
  audit: 'Audit Log',
  profil: 'Profil Petugas',
  baru: 'Tambah Baru',
};

function buildBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] !== 'admin') return [];

  const rest = parts.slice(1);
  if (rest.length === 0) {
    return [{ label: 'Dashboard Petugas' }];
  }

  const items: BreadcrumbItem[] = [];
  let acc = '/admin';
  for (let i = 0; i < rest.length; i += 1) {
    const seg = rest[i]!;
    acc += `/${seg}`;
    const mapped = SEGMENT_LABELS[seg];
    const label = mapped ?? (seg.length > 16 ? `${seg.slice(0, 12)}…` : 'Detail');
    const isLast = i === rest.length - 1;
    items.push({
      label,
      href: isLast ? undefined : acc,
    });
  }

  // Collapse middle breadcrumbs if > 4 items per design.md §7.2
  if (items.length > 4) {
    return [
      items[0]!,
      { label: '…' },
      items[items.length - 2]!,
      items[items.length - 1]!,
    ];
  }
  return items;
}

function getInitials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'PT';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[words.length - 1]![0] ?? ''}`.toUpperCase();
}

export function AdminTopbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { openOverlay } = useOverlay();
  const {
    account,
    counts,
    superCounts,
    countsLoading,
    assignedBuildings,
    assignedFaculties,
    activeBuildingId,
    setActiveBuildingId,
    activeFacultyId,
    setActiveFacultyId,
    isDirty,
    guardNavigation,
  } = useAdminSession();

  if (!account) return null;

  const breadcrumbs = buildBreadcrumbs(pathname);
  const currentTitle =
    breadcrumbs[breadcrumbs.length - 1]?.label ?? 'Dashboard Petugas';
  const parentCrumb =
    breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2] : undefined;
  const initials = getInitials(account.full_name);

  const openMobileMenu = () => {
    openOverlay('mobile-nav', {
      variant: 'admin',
      pathname,
      adminData: {
        account,
        counts,
        superCounts,
        countsLoading,
        assignedBuildings,
        assignedFaculties,
        activeBuildingId,
        activeFacultyId,
        onSelectBuilding: setActiveBuildingId,
        onSelectFaculty: setActiveFacultyId,
        isDirty,
        guardNavigation,
      },
    });
  };

  return (
    <header className="glass-topbar sticky top-0 z-[var(--z-sticky)] flex h-[var(--topbar-height)] shrink-0 items-center justify-between gap-3 px-4 md:px-6">
      {/* Left: mobile drawer toggle + breadcrumb */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          onClick={openMobileMenu}
          aria-label="Buka menu navigasi petugas"
          className="-ml-1 inline-flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--slate-700)] transition-colors hover:bg-[var(--surface-hover)] lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Desktop breadcrumb */}
        <div className="hidden min-w-0 md:block">
          <Breadcrumb
            items={breadcrumbs}
            onNavigate={(href) => {
              guardNavigation(() => {
                router.push(href);
              });
            }}
          />
        </div>

        {/* Mobile compact back + current title */}
        <div className="flex min-w-0 items-center gap-1.5 md:hidden">
          {parentCrumb?.href ? (
            <button
              type="button"
              aria-label={`Kembali ke ${parentCrumb.label}`}
              onClick={() =>
                guardNavigation(() => {
                  router.push(parentCrumb.href!);
                })
              }
              className="inline-flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
            {currentTitle}
          </span>
        </div>
      </div>

      {/* Right: scope selector + account avatar dropdown */}
      <div className="flex shrink-0 items-center gap-2.5">
        <div className="hidden sm:block">
          <ScopeSelector
            account={account}
            assignedBuildings={assignedBuildings}
            assignedFaculties={assignedFaculties}
            activeBuildingId={activeBuildingId}
            onSelectBuilding={setActiveBuildingId}
            activeFacultyId={activeFacultyId}
            onSelectFaculty={setActiveFacultyId}
          />
        </div>

        <RadixDropdown.Root>
          <RadixDropdown.Trigger asChild>
            <button
              type="button"
              aria-label={`Menu akun ${account.full_name}`}
              className="inline-flex h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full px-1 transition-colors hover:bg-[var(--surface-hover)]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--brand-700)] text-[13px] font-bold text-[var(--white)]">
                {initials}
              </span>
            </button>
          </RadixDropdown.Trigger>

          <RadixDropdown.Portal>
            <RadixDropdown.Content
              align="end"
              sideOffset={6}
              className="z-[var(--z-dropdown)] w-[256px] rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-2)]"
            >
              <div className="space-y-1.5 px-2.5 py-2">
                <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                  {account.full_name}
                </p>
                <p className="truncate text-[12px] text-[var(--text-secondary)]">
                  {account.email}
                </p>
                <RoleBadge role={account.role} compact />
              </div>

              <RadixDropdown.Separator className="my-1 h-px bg-[var(--border-subtle)]" />

              <RadixDropdown.Item
                onSelect={() => {
                  guardNavigation(() => {
                    router.push('/admin/profil');
                  });
                }}
                className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-[14px] font-medium text-[var(--text-primary)] outline-none data-[highlighted]:bg-[var(--surface-hover)]"
              >
                <UserRound
                  className="h-4 w-4 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <span>Profil Petugas</span>
              </RadixDropdown.Item>

              <RadixDropdown.Item
                onSelect={() => openOverlay('logout', { isDirty })}
                className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-[14px] font-medium text-[var(--danger-fg)] outline-none data-[highlighted]:bg-[var(--danger-bg)]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Keluar</span>
              </RadixDropdown.Item>
            </RadixDropdown.Content>
          </RadixDropdown.Portal>
        </RadixDropdown.Root>
      </div>
    </header>
  );
}
