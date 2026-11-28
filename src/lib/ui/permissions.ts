// Role metadata, route prefixes, and UI permission/scope guards.
// PRD Ref: §2.1, §2.2, §2.3, §6.2; Design Ref: §2.4, §7.3
// Note: Server/service layer remains authoritative for every scope and permission check.

import type {
  AdminAccount,
  AllowedAction,
  RoleCode,
  StatusTone,
} from '@/types/domain';

export interface RolePresentation {
  code: RoleCode;
  label: string;
  shortLabel: string;
  tone: StatusTone;
  homePath: string;
}

const ROLE_PRESENTATION_MAP: Record<RoleCode, RolePresentation> = {
  PUBLIC: {
    code: 'PUBLIC',
    label: 'Pemohon',
    shortLabel: 'Pemohon',
    tone: 'neutral',
    homePath: '/',
  },
  DITMAWA: {
    code: 'DITMAWA',
    label: 'Admin Ditmawa',
    shortLabel: 'Ditmawa',
    tone: 'info',
    homePath: '/admin/ditmawa',
  },
  LOGAS: {
    code: 'LOGAS',
    label: 'Admin LOGAS/ASUS',
    shortLabel: 'LOGAS/ASUS',
    tone: 'warning',
    homePath: '/admin/logas',
  },
  FACULTY: {
    code: 'FACULTY',
    label: 'Admin Kemahasiswaan Fakultas',
    shortLabel: 'Fakultas',
    tone: 'offer',
    homePath: '/admin/fakultas',
  },
  SUPER_ADMIN: {
    code: 'SUPER_ADMIN',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    tone: 'neutral',
    homePath: '/admin/super',
  },
};

export function getRolePresentation(role: RoleCode): RolePresentation {
  return ROLE_PRESENTATION_MAP[role];
}

export function getRoleLabel(role: RoleCode): string {
  return ROLE_PRESENTATION_MAP[role].label;
}

export function getRoleHomePath(role: RoleCode): string {
  return ROLE_PRESENTATION_MAP[role].homePath;
}

export function hasAllowedAction(
  allowedActions: readonly AllowedAction[] | undefined,
  action: AllowedAction,
): boolean {
  return Array.isArray(allowedActions) && allowedActions.includes(action);
}

function matchesPathPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function canAccessRoutePrefix(role: RoleCode, pathname: string): boolean {
  if (
    matchesPathPrefix(pathname, '/admin/login') ||
    matchesPathPrefix(pathname, '/admin/aktivasi')
  ) {
    return true;
  }
  if (matchesPathPrefix(pathname, '/admin/ditmawa')) return role === 'DITMAWA';
  if (matchesPathPrefix(pathname, '/admin/logas')) return role === 'LOGAS';
  if (matchesPathPrefix(pathname, '/admin/fakultas')) return role === 'FACULTY';
  if (matchesPathPrefix(pathname, '/admin/super')) return role === 'SUPER_ADMIN';
  if (pathname === '/admin' || matchesPathPrefix(pathname, '/admin/profil')) {
    return role !== 'PUBLIC';
  }
  if (matchesPathPrefix(pathname, '/admin')) {
    // Unknown /admin/* paths fail closed for PUBLIC (and unmapped admin namespaces)
    return false;
  }
  return true;
}

export function canAccessBuilding(
  account: Pick<AdminAccount, 'role' | 'is_active' | 'assignment'> | null,
  buildingId: string,
  ownerUnitId?: string,
): boolean {
  if (!account || !account.is_active) return false;
  if (account.role === 'LOGAS') {
    return account.assignment.building_ids.includes(buildingId);
  }
  if (account.role === 'FACULTY') {
    if (account.assignment.building_ids.includes(buildingId)) return true;
    return ownerUnitId
      ? account.assignment.unit_ids.includes(ownerUnitId)
      : false;
  }
  return false;
}

export function canAccessFacultyUnit(
  account: Pick<AdminAccount, 'role' | 'is_active' | 'assignment'> | null,
  unitId: string,
): boolean {
  if (!account || !account.is_active) return false;
  if (account.role !== 'FACULTY') return false;
  return account.assignment.unit_ids.includes(unitId);
}

export function canCreatePublicBuilding(
  account: Pick<AdminAccount, 'role' | 'is_active' | 'assignment'> | null,
): boolean {
  if (!account || !account.is_active) return false;
  return (
    account.role === 'LOGAS' && account.assignment.can_create_public_buildings
  );
}

export function isOperationalApproverRole(role: RoleCode): boolean {
  return role === 'DITMAWA' || role === 'LOGAS' || role === 'FACULTY';
}
