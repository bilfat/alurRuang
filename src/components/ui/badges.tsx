'use client';

// Status, conflict, and role badges with mandatory semantic icon + full Indonesian text.
// Design Ref: §2.2, §2.4, §8.2, §9

import * as React from 'react';
import {
  AlertCircle,
  Archive,
  Ban,
  Building2,
  CalendarCheck,
  CalendarPlus,
  CalendarX2,
  Check,
  Circle,
  Clock,
  FileCheck,
  FilePenLine,
  HelpCircle,
  Info,
  School,
  ShieldCheck,
  TriangleAlert,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ConflictState,
  RoleCode,
  StatusTone,
} from '@/types/domain';
import {
  getStatusPresentation,
  type StatusIconName,
  type StatusKind,
} from '@/lib/ui/status-map';
import { getRolePresentation } from '@/lib/ui/permissions';

const ICON_COMPONENTS: Record<
  StatusIconName,
  React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
> = {
  Clock,
  FilePenLine,
  FileCheck,
  XCircle,
  Circle,
  CalendarCheck,
  Ban,
  Check,
  TriangleAlert,
  CalendarX2,
  Info,
  Archive,
  CalendarPlus,
  X,
  AlertCircle,
  HelpCircle,
};

export interface StatusBadgeProps {
  kind: StatusKind;
  value: string | null | undefined;
  prefixLabel?: string;
  hideWhenNone?: boolean;
  className?: string;
}

export function StatusBadge({
  kind,
  value,
  prefixLabel,
  hideWhenNone = false,
  className = '',
}: StatusBadgeProps) {
  if (hideWhenNone && value === 'NONE') {
    return null;
  }

  const presentation = getStatusPresentation(kind, value);
  const Icon = ICON_COMPONENTS[presentation.icon] ?? HelpCircle;

  return (
    <span
      className={['status-badge', className].filter(Boolean).join(' ')}
      data-tone={presentation.tone}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
      <span>
        {prefixLabel ? `${prefixLabel}: ${presentation.label}` : presentation.label}
      </span>
    </span>
  );
}

export interface ToneBadgeProps {
  tone: StatusTone;
  icon?: StatusIconName;
  label: string;
  className?: string;
}

export function ToneBadge({
  tone,
  icon = 'Info',
  label,
  className = '',
}: ToneBadgeProps) {
  const Icon = ICON_COMPONENTS[icon] ?? Info;
  return (
    <span
      className={['status-badge', className].filter(Boolean).join(' ')}
      data-tone={tone}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
      <span>{label}</span>
    </span>
  );
}

export interface ConflictBadgeProps {
  state: ConflictState;
  pendingCount?: number;
  showWhenNone?: boolean;
  className?: string;
}

export function ConflictBadge({
  state,
  pendingCount,
  showWhenNone = false,
  className = '',
}: ConflictBadgeProps) {
  if (state === 'NONE' && !showWhenNone) return null;

  const presentation = getStatusPresentation('conflict', state);
  const Icon = ICON_COMPONENTS[presentation.icon] ?? TriangleAlert;
  const suffix =
    state === 'POTENTIAL' && typeof pendingCount === 'number' && pendingCount > 0
      ? ` (${pendingCount})`
      : '';

  return (
    <span
      className={['status-badge', className].filter(Boolean).join(' ')}
      data-tone={presentation.tone}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
      <span className="tabular">
        {presentation.label}
        {suffix}
      </span>
    </span>
  );
}

export interface RoleBadgeProps {
  role: RoleCode;
  compact?: boolean;
  className?: string;
}

const ROLE_ICONS: Record<
  RoleCode,
  React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
> = {
  PUBLIC: UserRound,
  DITMAWA: FileCheck,
  LOGAS: Building2,
  FACULTY: School,
  SUPER_ADMIN: ShieldCheck,
};

export function RoleBadge({
  role,
  compact = false,
  className = '',
}: RoleBadgeProps) {
  const pres = getRolePresentation(role);
  const Icon = ROLE_ICONS[role];

  return (
    <span
      className={['status-badge', className].filter(Boolean).join(' ')}
      data-tone={pres.tone}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
      <span>{compact ? pres.shortLabel : pres.label}</span>
    </span>
  );
}
