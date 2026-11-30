// Super Admin governance API endpoints (accounts, units, assignments, config, audit, global directory).
// PRD Ref: S01–S07, B01, B12, M17, M26, M31, M34–M37, §18.2; Design Ref: §5.2
// Strictly NO operational approvals, booking confirmations, or private document access.

import type {
  AdminAccount,
  AuditLogEntry,
  Building,
  DetailResponse,
  EventCategory,
  GlobalConfig,
  PaginatedResponse,
  RoleCode,
  Room,
  Unit,
} from '@/types/domain';
import { ApiClientError, generateId, simulateLatency } from './client';
import { appendAuditLog } from '@/lib/engine/audit';
import {
  createActivationTokenInDb,
  invalidateAdminSessions,
  requireActiveAdmin,
} from '@/lib/engine/auth';
import { getDbSnapshot, mutateDb, type AlurRuangDb } from '@/lib/engine/db';
import { assertExpectedVersion } from '@/lib/engine/state-machine';
import { assertServiceAvailable } from '@/lib/engine/test-hooks';

function assertLastAdminGuards(
  db: AlurRuangDb,
  targetAccount: AdminAccount,
  nextState: {
    is_active: boolean;
    role: Exclude<RoleCode, 'PUBLIC'>;
    unit_ids: string[];
  },
): void {
  // 1. Guard: never remove/deactivate/demote the last active Super Admin
  if (
    targetAccount.role === 'SUPER_ADMIN' &&
    targetAccount.is_active &&
    (!nextState.is_active || nextState.role !== 'SUPER_ADMIN')
  ) {
    const otherActiveSuper = db.adminAccounts.filter(
      (a) =>
        a.id !== targetAccount.id &&
        a.role === 'SUPER_ADMIN' &&
        a.is_active &&
        !a.activation_pending,
    );
    if (otherActiveSuper.length === 0) {
      throw new ApiClientError({
        status: 409,
        code: 'LAST_SUPER_ADMIN',
        message:
          'Tidak dapat menonaktifkan atau mengubah peran Super Admin aktif terakhir.',
      });
    }
  }

  // 2. Guard: never leave an active unit with zero active admins
  if (targetAccount.is_active) {
    for (const prevUnitId of targetAccount.assignment.unit_ids) {
      const unit = db.units.find((u) => u.id === prevUnitId);
      if (!unit || !unit.is_active) continue;

      const stillCoversUnit =
        nextState.is_active && nextState.unit_ids.includes(prevUnitId);
      if (stillCoversUnit) continue;

      const otherActiveAdminsForUnit = db.adminAccounts.filter(
        (a) =>
          a.id !== targetAccount.id &&
          a.is_active &&
          !a.activation_pending &&
          a.assignment.unit_ids.includes(prevUnitId),
      );
      if (otherActiveAdminsForUnit.length === 0) {
        throw new ApiClientError({
          status: 409,
          code: 'LAST_UNIT_ADMIN',
          message: `Tidak dapat mencabut atau menonaktifkan pengelola aktif terakhir pada unit "${unit.name}". Tugaskan petugas pengganti terlebih dahulu.`,
        });
      }
    }
  }
}

function validateRoleScopeCompatibility(
  db: AlurRuangDb,
  role: Exclude<RoleCode, 'PUBLIC'>,
  scope: {
    unit_ids: string[];
    building_ids: string[];
    can_create_public_buildings: boolean;
  },
): void {
  if (role !== 'LOGAS' && scope.can_create_public_buildings) {
    throw new ApiClientError({
      status: 422,
      code: 'INVALID_ROLE_SCOPE',
      message:
        'Izin membuat gedung umum hanya berlaku untuk peran Admin LOGAS/ASUS.',
    });
  }

  if (role === 'SUPER_ADMIN') {
    if (scope.unit_ids.length > 0 || scope.building_ids.length > 0) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_ROLE_SCOPE',
        message: 'Super Admin tidak menerima assignment operasional unit atau gedung.',
      });
    }
    return;
  }

  if (role === 'DITMAWA') {
    if (scope.building_ids.length > 0) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_ROLE_SCOPE',
        message: 'Admin Ditmawa tidak memiliki assignment gedung operasional.',
      });
    }
    for (const uid of scope.unit_ids) {
      const u = db.units.find((x) => x.id === uid);
      if (!u || u.type !== 'DITMAWA') {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_ROLE_SCOPE',
          message: 'Admin Ditmawa hanya dapat ditugaskan ke unit Ditmawa.',
        });
      }
    }
    return;
  }

  if (role === 'LOGAS') {
    for (const uid of scope.unit_ids) {
      const u = db.units.find((x) => x.id === uid);
      if (!u || u.type !== 'LOGAS') {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_ROLE_SCOPE',
          message: 'Admin LOGAS/ASUS hanya dapat ditugaskan ke unit LOGAS.',
        });
      }
    }
    for (const bid of scope.building_ids) {
      const b = db.buildings.find((x) => x.id === bid);
      if (!b || b.facility_type !== 'PUBLIC') {
        throw new ApiClientError({
          status: 422,
          code: 'INVALID_ROLE_SCOPE',
          message: 'Admin LOGAS/ASUS hanya dapat ditugaskan ke gedung fasilitas umum.',
        });
      }
    }
    return;
  }

  // FACULTY
  for (const uid of scope.unit_ids) {
    const u = db.units.find((x) => x.id === uid);
    if (!u || u.type !== 'FACULTY') {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_ROLE_SCOPE',
        message: 'Admin Fakultas hanya dapat ditugaskan ke unit bertipe Fakultas.',
      });
    }
  }
  for (const bid of scope.building_ids) {
    const b = db.buildings.find((x) => x.id === bid);
    if (
      !b ||
      b.facility_type !== 'FACULTY' ||
      !scope.unit_ids.includes(b.owner_unit_id)
    ) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_ROLE_SCOPE',
        message:
          'Gedung yang ditugaskan ke Admin Fakultas harus berada di bawah fakultas penugasannya.',
      });
    }
  }
}

export const superApi = {
  async getOverview() {
    await simulateLatency();
    assertServiceAvailable();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);

    const orphanBuildings = db.buildings.filter((b) => {
      if (!b.is_active) return false;
      return !db.adminAccounts.some(
        (a) =>
          a.is_active &&
          (a.assignment.building_ids.includes(b.id) ||
            (b.facility_type === 'FACULTY' &&
              a.assignment.unit_ids.includes(b.owner_unit_id))),
      );
    });

    return {
      active_units_count: db.units.filter((u) => u.is_active).length,
      active_accounts_count: db.adminAccounts.filter((a) => a.is_active).length,
      invited_accounts_count: db.adminAccounts.filter((a) => a.activation_pending)
        .length,
      active_buildings_count: db.buildings.filter((b) => b.is_active).length,
      active_rooms_count: db.rooms.filter((r) => r.is_active).length,
      orphan_buildings_count: orphanBuildings.length,
      recent_audit_logs: db.auditLogs.slice(0, 8),
    };
  },

  async listAccounts(params?: {
    search?: string;
    role?: Exclude<RoleCode, 'PUBLIC'>;
    status?: 'active' | 'invited' | 'inactive' | 'all';
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<AdminAccount>> {
    await simulateLatency();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);

    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params?.page_size ?? 20));
    const searchNorm = (params?.search ?? '').trim().toLowerCase();

    const filtered = db.adminAccounts.filter((a) => {
      if (params?.role && a.role !== params.role) return false;
      if (params?.status === 'active' && (!a.is_active || a.activation_pending)) {
        return false;
      }
      if (params?.status === 'invited' && !a.activation_pending) return false;
      if (params?.status === 'inactive' && (a.is_active || a.activation_pending)) {
        return false;
      }
      if (searchNorm) {
        const hay = `${a.full_name} ${a.email} ${a.role}`.toLowerCase();
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      page,
      page_size: pageSize,
      total,
    };
  },

  async createAccount(payload: {
    full_name: string;
    email: string;
    role: Exclude<RoleCode, 'PUBLIC'>;
    unit_ids: string[];
    building_ids: string[];
    can_create_public_buildings?: boolean;
  }): Promise<{
    account: AdminAccount;
    activation_token: string;
    activation_expires_at: string;
  }> {
    await simulateLatency();

    const fullName = payload.full_name.trim();
    const emailNorm = payload.email.trim().toLowerCase();
    if (fullName.length < 2 || !emailNorm.includes('@')) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Nama lengkap dan alamat email petugas wajib valid.',
      });
    }

    return mutateDb((db) => {
      const { account: actor } = requireActiveAdmin(db, ['SUPER_ADMIN']);

      if (db.adminAccounts.some((a) => a.email.toLowerCase() === emailNorm)) {
        throw new ApiClientError({
          status: 409,
          code: 'DUPLICATE_EMAIL',
          message: 'Alamat email petugas sudah terdaftar.',
          field_errors: { email: 'Email sudah digunakan oleh akun lain.' },
        });
      }

      const scope = {
        unit_ids: payload.unit_ids,
        building_ids: payload.building_ids,
        can_create_public_buildings:
          payload.can_create_public_buildings ?? false,
      };
      validateRoleScopeCompatibility(db, payload.role, scope);

      const now = new Date().toISOString();
      const accId = generateId('acc');
      const newAcc: AdminAccount = {
        id: accId,
        full_name: fullName,
        email: emailNorm,
        role: payload.role,
        is_active: false,
        activation_pending: true,
        assignment: {
          id: generateId('asg'),
          admin_account_id: accId,
          role: payload.role,
          unit_ids: scope.unit_ids,
          building_ids: scope.building_ids,
          can_create_public_buildings: scope.can_create_public_buildings,
          version: 1,
          updated_at: now,
        },
        version: 1,
        created_at: now,
        updated_at: now,
        last_login_at: null,
      };

      db.adminAccounts.push(newAcc);
      const { plainToken, record } = createActivationTokenInDb(db, newAcc.id);

      appendAuditLog(db, {
        actor_id: actor.id,
        actor_label: actor.full_name,
        actor_role: actor.role,
        action: 'ADMIN_ACCOUNT_CREATED',
        entity_type: 'ADMIN_ACCOUNT',
        entity_ref: newAcc.id,
        outcome: 'SUCCESS',
        redacted_diff: {
          role: { after: newAcc.role },
          activation_pending: { after: true },
        },
      });

      return {
        account: newAcc,
        activation_token: plainToken,
        activation_expires_at: record.expires_at,
      };
    });
  },

  async updateAccount(
    id: string,
    payload: {
      full_name?: string;
      role?: Exclude<RoleCode, 'PUBLIC'>;
      is_active?: boolean;
      unit_ids?: string[];
      building_ids?: string[];
      can_create_public_buildings?: boolean;
      expected_version: number;
    },
  ): Promise<DetailResponse<AdminAccount>> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account: actor } = requireActiveAdmin(db, ['SUPER_ADMIN']);
      const target = db.adminAccounts.find((a) => a.id === id);
      if (!target) {
        throw new ApiClientError({
          status: 404,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Akun petugas tidak ditemukan.',
        });
      }

      assertExpectedVersion(target.version, payload.expected_version, 'akun');

      const nextRole = payload.role ?? target.role;
      const nextActive = payload.is_active ?? target.is_active;
      const nextUnitIds = payload.unit_ids ?? target.assignment.unit_ids;
      const nextBuildingIds =
        payload.building_ids ?? target.assignment.building_ids;
      const nextCanCreate =
        payload.can_create_public_buildings ??
        target.assignment.can_create_public_buildings;

      validateRoleScopeCompatibility(db, nextRole, {
        unit_ids: nextUnitIds,
        building_ids: nextBuildingIds,
        can_create_public_buildings: nextCanCreate,
      });

      assertLastAdminGuards(db, target, {
        is_active: nextActive,
        role: nextRole,
        unit_ids: nextUnitIds,
      });

      const now = new Date().toISOString();
      const roleOrScopeChanged =
        nextRole !== target.role ||
        nextActive !== target.is_active ||
        JSON.stringify(nextUnitIds) !==
          JSON.stringify(target.assignment.unit_ids) ||
        JSON.stringify(nextBuildingIds) !==
          JSON.stringify(target.assignment.building_ids) ||
        nextCanCreate !== target.assignment.can_create_public_buildings;

      const prevRole = target.role;
      const prevActive = target.is_active;

      if (payload.full_name !== undefined) {
        target.full_name = payload.full_name.trim();
      }
      target.role = nextRole;
      target.is_active = nextActive;
      target.assignment.role = nextRole;
      target.assignment.unit_ids = nextUnitIds;
      target.assignment.building_ids = nextBuildingIds;
      target.assignment.can_create_public_buildings = nextCanCreate;
      if (roleOrScopeChanged) {
        target.assignment.version += 1;
        target.assignment.updated_at = now;
        invalidateAdminSessions(db, target.id);
      }
      target.version += 1;
      target.updated_at = now;

      appendAuditLog(db, {
        actor_id: actor.id,
        actor_label: actor.full_name,
        actor_role: actor.role,
        action: 'ADMIN_ACCOUNT_UPDATED',
        entity_type: 'ADMIN_ACCOUNT',
        entity_ref: target.id,
        outcome: 'SUCCESS',
        redacted_diff: {
          role: { before: prevRole, after: target.role },
          is_active: { before: prevActive, after: target.is_active },
        },
      });

      return {
        data: target,
        version: target.version,
        allowed_actions: [],
      };
    });
  },

  async deactivateAccount(
    id: string,
    payload: { expected_version: number; reason: string },
  ): Promise<DetailResponse<AdminAccount>> {
    await simulateLatency();
    if (payload.reason.trim().length < 5) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Alasan penonaktifan akun minimal 5 karakter.',
        field_errors: { reason: 'Alasan minimal 5 karakter.' },
      });
    }

    return mutateDb((db) => {
      const { account: actor } = requireActiveAdmin(db, ['SUPER_ADMIN']);
      const target = db.adminAccounts.find((a) => a.id === id);
      if (!target) {
        throw new ApiClientError({
          status: 404,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Akun petugas tidak ditemukan.',
        });
      }

      assertExpectedVersion(target.version, payload.expected_version, 'akun');
      assertLastAdminGuards(db, target, {
        is_active: false,
        role: target.role,
        unit_ids: [],
      });

      const now = new Date().toISOString();
      target.is_active = false;
      target.version += 1;
      target.updated_at = now;
      invalidateAdminSessions(db, target.id);

      appendAuditLog(db, {
        actor_id: actor.id,
        actor_label: actor.full_name,
        actor_role: actor.role,
        action: 'ADMIN_ACCOUNT_DEACTIVATED',
        entity_type: 'ADMIN_ACCOUNT',
        entity_ref: target.id,
        outcome: 'SUCCESS',
        reason: payload.reason.trim(),
        redacted_diff: { is_active: { before: true, after: false } },
      });

      return {
        data: target,
        version: target.version,
        allowed_actions: [],
      };
    });
  },

  async generateActivationToken(accountId: string): Promise<{
    account_id: string;
    activation_token: string;
    expires_at: string;
  }> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account: actor } = requireActiveAdmin(db, ['SUPER_ADMIN']);
      const target = db.adminAccounts.find((a) => a.id === accountId);
      if (!target) {
        throw new ApiClientError({
          status: 404,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Akun petugas tidak ditemukan.',
        });
      }

      if (target.id === actor.id) {
        throw new ApiClientError({
          status: 409,
          code: 'SELF_ACTIVATION_RESET_FORBIDDEN',
          message:
            'Gunakan menu Ubah Sandi pada profil untuk mengubah kata sandi akun Anda sendiri.',
        });
      }

      assertLastAdminGuards(db, target, {
        is_active: false,
        role: target.role,
        unit_ids: target.assignment.unit_ids,
      });

      const { plainToken, record } = createActivationTokenInDb(db, target.id);
      target.activation_pending = true;
      target.version += 1;
      target.updated_at = new Date().toISOString();
      invalidateAdminSessions(db, target.id);

      appendAuditLog(db, {
        actor_id: actor.id,
        actor_label: actor.full_name,
        actor_role: actor.role,
        action: 'ACCOUNT_ACTIVATION_ISSUED',
        entity_type: 'ADMIN_ACCOUNT',
        entity_ref: target.id,
        outcome: 'SUCCESS',
      });

      return {
        account_id: target.id,
        activation_token: plainToken,
        expires_at: record.expires_at,
      };
    });
  },

  // --- Units ---

  async listUnits(params?: {
    type?: Unit['type'];
    search?: string;
  }): Promise<PaginatedResponse<Unit & { admin_count: number; facility_count: number }>> {
    await simulateLatency();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);

    const searchNorm = (params?.search ?? '').trim().toLowerCase();
    const items = db.units
      .filter((u) => {
        if (params?.type && u.type !== params.type) return false;
        if (searchNorm) {
          const hay = `${u.code} ${u.name} ${u.description ?? ''}`.toLowerCase();
          if (!hay.includes(searchNorm)) return false;
        }
        return true;
      })
      .map((u) => ({
        ...u,
        admin_count: db.adminAccounts.filter(
          (a) => a.is_active && a.assignment.unit_ids.includes(u.id),
        ).length,
        facility_count: db.rooms.filter(
          (r) => r.owner_unit_id === u.id && r.is_active,
        ).length,
      }));

    return {
      items,
      page: 1,
      page_size: items.length || 20,
      total: items.length,
    };
  },

  async createUnit(payload: {
    code: string;
    name: string;
    type: Unit['type'];
    description?: string;
  }): Promise<DetailResponse<Unit>> {
    await simulateLatency();
    const codeUpper = payload.code.trim().toUpperCase();
    const nameClean = payload.name.trim();
    if (codeUpper.length < 2 || nameClean.length < 3) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Kode dan nama unit wajib diisi.',
      });
    }

    return mutateDb((db) => {
      const { account: actor } = requireActiveAdmin(db, ['SUPER_ADMIN']);

      if (db.units.some((u) => u.code.toUpperCase() === codeUpper)) {
        throw new ApiClientError({
          status: 409,
          code: 'DUPLICATE_UNIT_CODE',
          message: 'Kode unit sudah terdaftar.',
          field_errors: { code: 'Kode unit sudah digunakan.' },
        });
      }

      if (
        (payload.type === 'DITMAWA' || payload.type === 'LOGAS') &&
        db.units.some((u) => u.type === payload.type && u.is_active)
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'DUPLICATE_CENTRAL_UNIT',
          message: 'Unit pusat dengan tipe tersebut sudah ada.',
        });
      }

      const now = new Date().toISOString();
      const unit: Unit = {
        id: generateId('unit'),
        code: codeUpper,
        name: nameClean,
        type: payload.type,
        description: payload.description?.trim() || undefined,
        is_active: true,
        created_at: now,
        updated_at: now,
      };
      db.units.push(unit);

      appendAuditLog(db, {
        actor_id: actor.id,
        actor_label: actor.full_name,
        actor_role: actor.role,
        action: 'UNIT_CREATED',
        entity_type: 'UNIT',
        entity_ref: unit.code,
        unit_id: unit.id,
        unit_name: unit.name,
        outcome: 'SUCCESS',
      });

      return { data: unit, version: 1, allowed_actions: [] };
    });
  },

  async updateUnit(
    id: string,
    payload: {
      name?: string;
      description?: string;
      is_active?: boolean;
    },
  ): Promise<DetailResponse<Unit>> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account: actor } = requireActiveAdmin(db, ['SUPER_ADMIN']);
      const unit = db.units.find((u) => u.id === id);
      if (!unit) {
        throw new ApiClientError({
          status: 404,
          code: 'UNIT_NOT_FOUND',
          message: 'Unit tidak ditemukan.',
        });
      }

      if (payload.is_active === false && unit.is_active) {
        const activeRooms = db.rooms.filter(
          (r) => r.owner_unit_id === unit.id && r.is_active,
        );
        if (activeRooms.length > 0) {
          throw new ApiClientError({
            status: 409,
            code: 'DEPENDENCY_CONFLICT',
            message: `Unit tidak dapat dinonaktifkan karena masih memiliki ${activeRooms.length} ruangan aktif.`,
          });
        }
      }

      if (payload.name !== undefined) unit.name = payload.name.trim();
      if (payload.description !== undefined) {
        unit.description = payload.description.trim();
      }
      if (payload.is_active !== undefined) unit.is_active = payload.is_active;
      unit.updated_at = new Date().toISOString();

      appendAuditLog(db, {
        actor_id: actor.id,
        actor_label: actor.full_name,
        actor_role: actor.role,
        action: 'UNIT_UPDATED',
        entity_type: 'UNIT',
        entity_ref: unit.code,
        unit_id: unit.id,
        unit_name: unit.name,
        outcome: 'SUCCESS',
      });

      return { data: unit, version: 1, allowed_actions: [] };
    });
  },

  // --- Assignments & Orphan Buildings ---

  async listAssignments() {
    await simulateLatency();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);
    return db.adminAccounts.map((a) => ({
      account_id: a.id,
      full_name: a.full_name,
      email: a.email,
      role: a.role,
      is_active: a.is_active,
      activation_pending: a.activation_pending,
      assignment: a.assignment,
    }));
  },

  async updateAssignment(
    accountId: string,
    payload: {
      unit_ids: string[];
      building_ids: string[];
      can_create_public_buildings: boolean;
      expected_version: number;
    },
  ): Promise<DetailResponse<AdminAccount>> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account: actor } = requireActiveAdmin(db, ['SUPER_ADMIN']);
      const target = db.adminAccounts.find((a) => a.id === accountId);
      if (!target) {
        throw new ApiClientError({
          status: 404,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Akun petugas tidak ditemukan.',
        });
      }

      assertExpectedVersion(
        target.assignment.version,
        payload.expected_version,
        'assignment',
      );

      validateRoleScopeCompatibility(db, target.role, {
        unit_ids: payload.unit_ids,
        building_ids: payload.building_ids,
        can_create_public_buildings: payload.can_create_public_buildings,
      });

      assertLastAdminGuards(db, target, {
        is_active: target.is_active,
        role: target.role,
        unit_ids: payload.unit_ids,
      });

      const now = new Date().toISOString();
      const prevBuildings = [...target.assignment.building_ids];
      const prevUnits = [...target.assignment.unit_ids];

      target.assignment.unit_ids = payload.unit_ids;
      target.assignment.building_ids = payload.building_ids;
      target.assignment.can_create_public_buildings =
        payload.can_create_public_buildings;
      target.assignment.version += 1;
      target.assignment.updated_at = now;
      target.version += 1;
      target.updated_at = now;

      // Immediately invalidate active sessions of the modified admin
      invalidateAdminSessions(db, target.id);

      appendAuditLog(db, {
        actor_id: actor.id,
        actor_label: actor.full_name,
        actor_role: actor.role,
        action: 'ASSIGNMENT_UPDATED',
        entity_type: 'ADMIN_ASSIGNMENT',
        entity_ref: target.id,
        outcome: 'SUCCESS',
        redacted_diff: {
          unit_ids: { before: prevUnits, after: payload.unit_ids },
          building_ids: { before: prevBuildings, after: payload.building_ids },
        },
      });

      return {
        data: target,
        version: target.assignment.version,
        allowed_actions: [],
      };
    });
  },

  async listOrphanBuildings(): Promise<Building[]> {
    await simulateLatency();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);

    return db.buildings.filter((b) => {
      if (!b.is_active) return false;
      const hasManager = db.adminAccounts.some(
        (a) =>
          a.is_active &&
          (a.assignment.building_ids.includes(b.id) ||
            (b.facility_type === 'FACULTY' &&
              a.assignment.unit_ids.includes(b.owner_unit_id))),
      );
      return !hasManager;
    });
  },

  // --- Global Config & Master Data ---

  async getConfig(): Promise<DetailResponse<GlobalConfig>> {
    await simulateLatency();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);
    return {
      data: db.globalConfig,
      version: db.globalConfig.version,
      allowed_actions: [],
    };
  },

  async updateConfig(
    payload: Partial<
      Omit<GlobalConfig, 'id' | 'version' | 'updated_at'>
    > & { expected_version: number },
  ): Promise<DetailResponse<GlobalConfig>> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account: actor } = requireActiveAdmin(db, ['SUPER_ADMIN']);
      const cfg = db.globalConfig;
      assertExpectedVersion(cfg.version, payload.expected_version, 'konfigurasi');

      if (
        payload.default_buffer_minutes !== undefined &&
        (payload.default_buffer_minutes < 0 || payload.default_buffer_minutes > 240)
      ) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Jeda antar kegiatan harus antara 0 hingga 240 menit.',
        });
      }

      const prevVersion = cfg.version;
      const now = new Date().toISOString();

      if (payload.default_min_lead_time_hours !== undefined) {
        cfg.default_min_lead_time_hours = payload.default_min_lead_time_hours;
      }
      if (payload.default_max_lead_time_days !== undefined) {
        cfg.default_max_lead_time_days = payload.default_max_lead_time_days;
      }
      if (payload.default_max_duration_hours !== undefined) {
        cfg.default_max_duration_hours = payload.default_max_duration_hours;
      }
      if (payload.default_buffer_minutes !== undefined) {
        cfg.default_buffer_minutes = payload.default_buffer_minutes;
      }
      if (payload.default_offer_expiry_hours !== undefined) {
        cfg.default_offer_expiry_hours = payload.default_offer_expiry_hours;
      }
      if (payload.max_upload_size_mb !== undefined) {
        cfg.max_upload_size_mb = payload.max_upload_size_mb;
      }
      if (payload.enable_public_tracking_summary !== undefined) {
        cfg.enable_public_tracking_summary =
          payload.enable_public_tracking_summary;
      }
      if (payload.material_change_resets_letter !== undefined) {
        cfg.material_change_resets_letter =
          payload.material_change_resets_letter;
      }
      if (payload.official_contact_label !== undefined) {
        cfg.official_contact_label =
          payload.official_contact_label.trim() ||
          'Layanan Peminjaman Ruang Kampus (Ditmawa & LOGAS/ASUS)';
      }
      if (payload.amenities_catalog !== undefined) {
        cfg.amenities_catalog = payload.amenities_catalog;
      }
      if (payload.event_categories !== undefined) {
        cfg.event_categories = payload.event_categories;
      }
      if (payload.effective_at !== undefined) {
        cfg.effective_at = payload.effective_at;
      }

      cfg.version += 1;
      cfg.updated_at = now;

      appendAuditLog(db, {
        actor_id: actor.id,
        actor_label: actor.full_name,
        actor_role: actor.role,
        action: 'GLOBAL_CONFIG_UPDATED',
        entity_type: 'GLOBAL_CONFIG',
        entity_ref: cfg.id,
        outcome: 'SUCCESS',
        redacted_diff: {
          version: { before: prevVersion, after: cfg.version },
        },
      });

      return {
        data: cfg,
        version: cfg.version,
        allowed_actions: [],
      };
    });
  },

  async addMasterAmenity(payload: {
    name: string;
    expected_version: number;
  }): Promise<DetailResponse<GlobalConfig>> {
    const clean = payload.name.trim();
    if (clean.length < 2) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Nama fasilitas minimal 2 karakter.',
      });
    }
    const current = await superApi.getConfig();
    if (
      current.data.amenities_catalog.some(
        (a) => a.toLowerCase() === clean.toLowerCase(),
      )
    ) {
      throw new ApiClientError({
        status: 409,
        code: 'DUPLICATE_AMENITY',
        message: 'Fasilitas tersebut sudah terdaftar di master katalog.',
      });
    }
    return superApi.updateConfig({
      amenities_catalog: [...current.data.amenities_catalog, clean],
      expected_version: payload.expected_version,
    });
  },

  async updateMasterEventCategory(payload: {
    code: EventCategory;
    label: string;
    expected_version: number;
  }): Promise<DetailResponse<GlobalConfig>> {
    const clean = payload.label.trim();
    if (clean.length < 2) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Label kategori kegiatan minimal 2 karakter.',
      });
    }
    const current = await superApi.getConfig();
    const next = current.data.event_categories.map((c) =>
      c.code === payload.code ? { ...c, label: clean } : c,
    );
    return superApi.updateConfig({
      event_categories: next,
      expected_version: payload.expected_version,
    });
  },

  // --- Audit Logs (Read-Only, Redacted) ---

  async listAuditLogs(params?: {
    search?: string;
    role?: RoleCode;
    unit_id?: string;
    outcome?: AuditLogEntry['outcome'];
    action?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<AuditLogEntry>> {
    await simulateLatency();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);

    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params?.page_size ?? 20));
    const searchNorm = (params?.search ?? '').trim().toLowerCase();

    const filtered = db.auditLogs.filter((log) => {
      if (params?.role && log.actor_role !== params.role) return false;
      if (params?.unit_id && log.unit_id !== params.unit_id) return false;
      if (params?.outcome && log.outcome !== params.outcome) return false;
      if (params?.action && log.action !== params.action) return false;
      if (searchNorm) {
        const hay = [
          log.actor_label,
          log.action,
          log.entity_type,
          log.entity_ref,
          log.correlation_id,
          log.reason ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      page,
      page_size: pageSize,
      total,
    };
  },

  async getAuditLog(id: string): Promise<DetailResponse<AuditLogEntry>> {
    await simulateLatency();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);
    const entry = db.auditLogs.find((a) => a.id === id);
    if (!entry) {
      throw new ApiClientError({
        status: 404,
        code: 'AUDIT_NOT_FOUND',
        message: 'Entri audit log tidak ditemukan.',
      });
    }
    return { data: entry, version: 1, allowed_actions: [] };
  },

  // --- Global Read-Only Facility Directory ---

  async listGlobalDirectory(params?: {
    search?: string;
    facility_type?: Building['facility_type'];
    unit_id?: string;
    orphan_only?: boolean;
  }): Promise<{
    buildings: Array<Building & { manager_count: number; room_count: number }>;
    rooms: Array<Room & { manager_count: number }>;
  }> {
    await simulateLatency();
    const db = getDbSnapshot();
    requireActiveAdmin(db, ['SUPER_ADMIN']);

    const searchNorm = (params?.search ?? '').trim().toLowerCase();

    const countManagers = (bld: Building): number =>
      db.adminAccounts.filter(
        (a) =>
          a.is_active &&
          (a.assignment.building_ids.includes(bld.id) ||
            (bld.facility_type === 'FACULTY' &&
              a.assignment.unit_ids.includes(bld.owner_unit_id))),
      ).length;

    const buildings = db.buildings
      .map((b) => ({
        ...b,
        manager_count: countManagers(b),
        room_count: db.rooms.filter((r) => r.building_id === b.id).length,
      }))
      .filter((b) => {
        if (params?.facility_type && b.facility_type !== params.facility_type) {
          return false;
        }
        if (params?.unit_id && b.owner_unit_id !== params.unit_id) return false;
        if (params?.orphan_only && b.manager_count > 0) return false;
        if (searchNorm) {
          const hay = `${b.code} ${b.name} ${b.owner_unit_name ?? ''}`.toLowerCase();
          if (!hay.includes(searchNorm)) return false;
        }
        return true;
      });

    const bldManagerMap = new Map(
      db.buildings.map((b) => [b.id, countManagers(b)]),
    );

    const rooms = db.rooms
      .map((r) => ({
        ...r,
        manager_count: bldManagerMap.get(r.building_id) ?? 0,
      }))
      .filter((r) => {
        if (params?.facility_type && r.facility_type !== params.facility_type) {
          return false;
        }
        if (params?.unit_id && r.owner_unit_id !== params.unit_id) return false;
        if (params?.orphan_only && r.manager_count > 0) return false;
        if (searchNorm) {
          const hay =
            `${r.code} ${r.name} ${r.building_name ?? ''} ${r.owner_unit_name ?? ''}`.toLowerCase();
          if (!hay.includes(searchNorm)) return false;
        }
        return true;
      });

    return { buildings, rooms };
  },
};
