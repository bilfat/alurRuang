'use client';

// Role-scoped active building (LOGAS) or faculty (FACULTY) selector.
// PRD Ref: L01–L12, F01–F12; Design Ref: §7.2, §13.1
// Strictly NO role switcher.

import * as React from 'react';
import * as RadixDropdown from '@radix-ui/react-dropdown-menu';
import { Building2, Check, ChevronDown, School } from 'lucide-react';
import type { AdminAccount, Building } from '@/types/domain';
import type { ScopedFacultyOption } from './AdminSessionContext';

export interface ScopeSelectorProps {
  account: AdminAccount;
  assignedBuildings: Building[];
  assignedFaculties: ScopedFacultyOption[];
  activeBuildingId: string | null;
  onSelectBuilding: (buildingId: string | null) => void;
  activeFacultyId: string | null;
  onSelectFaculty: (facultyId: string | null) => void;
  fullWidth?: boolean;
}

export function ScopeSelector({
  account,
  assignedBuildings,
  assignedFaculties,
  activeBuildingId,
  onSelectBuilding,
  activeFacultyId,
  onSelectFaculty,
  fullWidth = false,
}: ScopeSelectorProps) {
  if (account.role === 'LOGAS') {
    if (assignedBuildings.length === 0) {
      return (
        <div
          className={[
            'inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3 text-[13px] font-medium text-[var(--text-secondary)]',
            fullWidth ? 'w-full' : 'max-w-[240px]',
          ].join(' ')}
        >
          <Building2 className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
          <span className="truncate">
            {account.assignment.can_create_public_buildings
              ? 'Belum ada gedung (siap dibuat)'
              : 'Belum ada penugasan gedung'}
          </span>
        </div>
      );
    }

    const activeBuilding = assignedBuildings.find(
      (b) => b.id === activeBuildingId,
    );
    const label = activeBuilding
      ? activeBuilding.name
      : `Semua gedung (${assignedBuildings.length})`;

    return (
      <RadixDropdown.Root>
        <RadixDropdown.Trigger asChild>
          <button
            type="button"
            aria-label="Pilih cakupan gedung"
            className={[
              'inline-flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-control)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--surface-hover)] md:min-h-[40px]',
              fullWidth ? 'w-full' : 'max-w-[240px]',
            ].join(' ')}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Building2
                className="h-4 w-4 shrink-0 text-[var(--primary)]"
                aria-hidden="true"
              />
              <span className="truncate">{label}</span>
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
          </button>
        </RadixDropdown.Trigger>

        <RadixDropdown.Portal>
          <RadixDropdown.Content
            align="end"
            sideOffset={6}
            className="z-[var(--z-dropdown)] max-h-[320px] min-w-[240px] max-w-[320px] overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-2)]"
          >
            <RadixDropdown.Label className="px-2.5 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
              Cakupan gedung tugas
            </RadixDropdown.Label>
            <RadixDropdown.Item
              onSelect={() => onSelectBuilding(null)}
              className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-[13px] text-[var(--text-primary)] outline-none data-[highlighted]:bg-[var(--surface-hover)]"
            >
              <span className="truncate font-medium">
                Semua gedung ditugaskan ({assignedBuildings.length})
              </span>
              {activeBuildingId === null ? (
                <Check
                  className="h-4 w-4 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
              ) : null}
            </RadixDropdown.Item>
            <RadixDropdown.Separator className="my-1 h-px bg-[var(--border-subtle)]" />
            {assignedBuildings.map((bld) => {
              const selected = activeBuildingId === bld.id;
              return (
                <RadixDropdown.Item
                  key={bld.id}
                  onSelect={() => onSelectBuilding(bld.id)}
                  className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-[13px] text-[var(--text-primary)] outline-none data-[highlighted]:bg-[var(--surface-hover)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{bld.name}</p>
                    <p className="truncate text-[12px] text-[var(--text-secondary)]">
                      {bld.code}
                      {bld.is_active ? '' : ' · Nonaktif'}
                    </p>
                  </div>
                  {selected ? (
                    <Check
                      className="h-4 w-4 shrink-0 text-[var(--primary)]"
                      aria-hidden="true"
                    />
                  ) : null}
                </RadixDropdown.Item>
              );
            })}
          </RadixDropdown.Content>
        </RadixDropdown.Portal>
      </RadixDropdown.Root>
    );
  }

  if (account.role === 'FACULTY') {
    if (assignedFaculties.length === 0) {
      return null;
    }

    const activeFaculty = assignedFaculties.find(
      (f) => f.id === activeFacultyId,
    );

    if (assignedFaculties.length === 1) {
      const single = assignedFaculties[0]!;
      return (
        <div
          className={[
            'inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3 text-[13px] font-semibold text-[var(--text-primary)]',
            fullWidth ? 'w-full' : 'max-w-[260px]',
          ].join(' ')}
        >
          <School
            className="h-4 w-4 shrink-0 text-[var(--offer-fg)]"
            aria-hidden="true"
          />
          <span className="truncate">{single.name}</span>
        </div>
      );
    }

    const label = activeFaculty
      ? activeFaculty.name
      : `Semua fakultas (${assignedFaculties.length})`;

    return (
      <RadixDropdown.Root>
        <RadixDropdown.Trigger asChild>
          <button
            type="button"
            aria-label="Pilih cakupan fakultas"
            className={[
              'inline-flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-control)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--surface-hover)] md:min-h-[40px]',
              fullWidth ? 'w-full' : 'max-w-[260px]',
            ].join(' ')}
          >
            <span className="flex min-w-0 items-center gap-2">
              <School
                className="h-4 w-4 shrink-0 text-[var(--offer-fg)]"
                aria-hidden="true"
              />
              <span className="truncate">{label}</span>
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
          </button>
        </RadixDropdown.Trigger>

        <RadixDropdown.Portal>
          <RadixDropdown.Content
            align="end"
            sideOffset={6}
            className="z-[var(--z-dropdown)] max-h-[320px] min-w-[240px] max-w-[320px] overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-2)]"
          >
            <RadixDropdown.Label className="px-2.5 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
              Cakupan fakultas tugas
            </RadixDropdown.Label>
            <RadixDropdown.Item
              onSelect={() => onSelectFaculty(null)}
              className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-[13px] text-[var(--text-primary)] outline-none data-[highlighted]:bg-[var(--surface-hover)]"
            >
              <span className="truncate font-medium">
                Semua fakultas ditugaskan ({assignedFaculties.length})
              </span>
              {activeFacultyId === null ? (
                <Check
                  className="h-4 w-4 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
              ) : null}
            </RadixDropdown.Item>
            <RadixDropdown.Separator className="my-1 h-px bg-[var(--border-subtle)]" />
            {assignedFaculties.map((fac) => {
              const selected = activeFacultyId === fac.id;
              return (
                <RadixDropdown.Item
                  key={fac.id}
                  onSelect={() => onSelectFaculty(fac.id)}
                  className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-[13px] text-[var(--text-primary)] outline-none data-[highlighted]:bg-[var(--surface-hover)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{fac.name}</p>
                    <p className="truncate text-[12px] text-[var(--text-secondary)]">
                      {fac.code}
                    </p>
                  </div>
                  {selected ? (
                    <Check
                      className="h-4 w-4 shrink-0 text-[var(--primary)]"
                      aria-hidden="true"
                    />
                  ) : null}
                </RadixDropdown.Item>
              );
            })}
          </RadixDropdown.Content>
        </RadixDropdown.Portal>
      </RadixDropdown.Root>
    );
  }

  return null;
}
