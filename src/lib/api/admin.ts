// Operational admin API endpoints (Ditmawa, LOGAS/ASUS, Faculty).
// PRD Ref: D01–D06, L01–L12, F01–F12, M08–M24, M31–M33, M38, §18.2; Design Ref: §5.2

import type {
  AdminAccount,
  AllowedAction,
  AlternativeOffer,
  Application,
  Building,
  CalendarEntry,
  ConflictGroup,
  CreateOfferPayload,
  DetailResponse,
  OfferOption,
  OptimizationJob,
  PaginatedResponse,
  Room,
  RoomPolicy,
} from '@/types/domain';
import { ApiClientError, generateId, simulateLatency } from './client';
import { appendAuditLog } from '@/lib/engine/audit';
import {
  issueGuestTokenInDb,
  requireActiveAdmin,
} from '@/lib/engine/auth';
import {
  findFixedOverlaps,
  getEffectiveRoomPolicy,
  isActivePendingDemand,
  isWithinOpeningHours,
  validateSlotAndPolicy,
} from '@/lib/engine/availability';
import { getDbSnapshot, mutateDb, type AlurRuangDb } from '@/lib/engine/db';
import {
  startOptimizationJob,
  type StartOptimizationPayload,
} from '@/lib/engine/optimizer';
import { computeRecoveryImpact } from '@/lib/engine/recovery';
import {
  assertAdminCanAccessApplication,
  assertExpectedVersion,
  canAdminAccessApplication,
  computeAllowedActions,
  executeAdminDecision,
  expireStaleOffers,
  invalidateOpenOffersForApplication,
  recalculateConflicts,
  type DecidePayload,
} from '@/lib/engine/state-machine';
import { assertServiceAvailable } from '@/lib/engine/test-hooks';
import {
  blockSchema,
  buildingSchema,
  externalScheduleSchema,
  roomPolicySchema,
  roomSchema,
} from '@/lib/ui/validators';
import { intervalsOverlap, isPastEndTime } from '@/lib/ui/date-time';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function canWriteBuilding(account: AdminAccount, building: Building): boolean {
  if (account.role === 'LOGAS') {
    return (
      building.facility_type === 'PUBLIC' &&
      account.assignment.building_ids.includes(building.id)
    );
  }
  if (account.role === 'FACULTY') {
    return (
      building.facility_type === 'FACULTY' &&
      account.assignment.unit_ids.includes(building.owner_unit_id)
    );
  }
  return false;
}

function assertBuildingReadScope(
  account: AdminAccount,
  building: Building,
): void {
  if (account.role === 'SUPER_ADMIN') return;
  if (account.role === 'DITMAWA') {
    if (building.facility_type !== 'PUBLIC') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_SCOPE',
        message: 'Admin Ditmawa hanya dapat membaca data fasilitas umum.',
      });
    }
    return;
  }
  if (account.role === 'LOGAS') {
    if (
      building.facility_type !== 'PUBLIC' ||
      !account.assignment.building_ids.includes(building.id)
    ) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_SCOPE',
        message: 'Gedung berada di luar daftar gedung yang ditugaskan kepada Anda.',
      });
    }
    return;
  }
  if (account.role === 'FACULTY') {
    if (
      building.facility_type !== 'FACULTY' ||
      !account.assignment.unit_ids.includes(building.owner_unit_id)
    ) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_SCOPE',
        message: 'Gedung berada di luar fakultas yang ditugaskan kepada Anda.',
      });
    }
    return;
  }
}

function assertBuildingWriteScope(
  account: AdminAccount,
  building: Building,
): void {
  if (account.role === 'LOGAS') {
    if (
      building.facility_type !== 'PUBLIC' ||
      !account.assignment.building_ids.includes(building.id)
    ) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_SCOPE',
        message: 'Gedung berada di luar daftar gedung yang ditugaskan kepada Anda.',
      });
    }
    return;
  }
  if (account.role === 'FACULTY') {
    if (
      building.facility_type !== 'FACULTY' ||
      !account.assignment.unit_ids.includes(building.owner_unit_id)
    ) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_SCOPE',
        message: 'Gedung berada di luar fakultas yang ditugaskan kepada Anda.',
      });
    }
    return;
  }
  throw new ApiClientError({
    status: 403,
    code: 'FORBIDDEN_ROLE',
    message: 'Peran Anda hanya memiliki akses baca terhadap data fasilitas.',
  });
}

function assertRoomReadScope(
  db: AlurRuangDb,
  account: AdminAccount,
  room: Room,
): Building {
  const building = db.buildings.find((b) => b.id === room.building_id);
  if (!building) {
    throw new ApiClientError({
      status: 404,
      code: 'BUILDING_NOT_FOUND',
      message: 'Gedung induk ruangan tidak ditemukan.',
    });
  }
  assertBuildingReadScope(account, building);
  return building;
}

function assertRoomWriteScope(
  db: AlurRuangDb,
  account: AdminAccount,
  room: Room,
): void {
  const building = db.buildings.find((b) => b.id === room.building_id);
  if (!building) {
    throw new ApiClientError({
      status: 404,
      code: 'BUILDING_NOT_FOUND',
      message: 'Gedung induk ruangan tidak ditemukan.',
    });
  }
  assertBuildingWriteScope(account, building);
}

export interface AdminOverviewStats {
  role: AdminAccount['role'];
  pending_review_count: number;
  revision_required_count: number;
  confirmed_upcoming_count: number;
  active_conflicts_count: number;
  cancellation_requests_count: number;
  active_rooms_count: number;
  active_buildings_count: number;
  pre_submit_aggregate_count: number;
}

export interface AdminHistoryEntry {
  id: string;
  application_id: string;
  application_ref: string;
  event_name: string;
  room_name: string;
  building_name: string;
  start_iso: string;
  end_iso: string;
  letter_status?: Application['letter_status'];
  booking_status?: Application['booking_status'];
  request_lifecycle?: Application['request_lifecycle'];
  is_redacted_exposure: boolean;
  summary: string;
  timestamp: string;
}

export const adminApi = {
  async getOverview(params?: {
    building_id?: string;
    unit_id?: string;
  }): Promise<AdminOverviewStats> {
    await simulateLatency();
    assertServiceAvailable();

    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db);
    const now = new Date().toISOString();

    if (account.role === 'DITMAWA') {
      const pubApps = db.applications.filter((a) => a.facility_type === 'PUBLIC');
      return {
        role: 'DITMAWA',
        pending_review_count: pubApps.filter(
          (a) =>
            a.request_lifecycle === 'ACTIVE' &&
            a.letter_status === 'PENDING_REVIEW' &&
            !isPastEndTime(a.end_iso, now),
        ).length,
        revision_required_count: pubApps.filter(
          (a) =>
            a.request_lifecycle === 'ACTIVE' &&
            a.letter_status === 'REVISION_REQUIRED',
        ).length,
        confirmed_upcoming_count: pubApps.filter(
          (a) =>
            a.booking_status === 'CONFIRMED' && !isPastEndTime(a.end_iso, now),
        ).length,
        active_conflicts_count: db.conflictGroups.filter(
          (g) => g.facility_type === 'PUBLIC',
        ).length,
        cancellation_requests_count: 0,
        active_rooms_count: db.rooms.filter(
          (r) => r.facility_type === 'PUBLIC' && r.is_active,
        ).length,
        active_buildings_count: db.buildings.filter(
          (b) => b.facility_type === 'PUBLIC' && b.is_active,
        ).length,
        pre_submit_aggregate_count: pubApps.filter(
          (a) =>
            a.request_lifecycle === 'ACTIVE' &&
            a.letter_status === 'APPROVED' &&
            a.booking_status === 'NOT_SUBMITTED',
        ).length,
      };
    }

    if (account.role === 'LOGAS') {
      const allowedBuildings = params?.building_id
        ? account.assignment.building_ids.filter((id) => id === params.building_id)
        : account.assignment.building_ids;
      const bldSet = new Set(allowedBuildings);

      const stage2Apps = db.applications.filter(
        (a) =>
          a.facility_type === 'PUBLIC' &&
          bldSet.has(a.building_id) &&
          a.booking_status !== 'NOT_SUBMITTED',
      );
      const preStage2Count = db.applications.filter(
        (a) =>
          a.facility_type === 'PUBLIC' &&
          bldSet.has(a.building_id) &&
          a.booking_status === 'NOT_SUBMITTED' &&
          isActivePendingDemand(a, now),
      ).length;

      return {
        role: 'LOGAS',
        pending_review_count: stage2Apps.filter(
          (a) =>
            a.request_lifecycle === 'ACTIVE' &&
            a.booking_status === 'PENDING' &&
            !isPastEndTime(a.end_iso, now),
        ).length,
        revision_required_count: stage2Apps.filter(
          (a) =>
            a.request_lifecycle === 'ACTIVE' &&
            a.booking_status === 'REVISION_REQUIRED',
        ).length,
        confirmed_upcoming_count: stage2Apps.filter(
          (a) =>
            a.booking_status === 'CONFIRMED' && !isPastEndTime(a.end_iso, now),
        ).length,
        active_conflicts_count: db.conflictGroups.filter(
          (g) => g.facility_type === 'PUBLIC' && bldSet.has(g.building_id),
        ).length,
        cancellation_requests_count: stage2Apps.filter(
          (a) =>
            a.booking_status === 'CONFIRMED' &&
            a.cancellation_status === 'REQUESTED',
        ).length,
        active_rooms_count: db.rooms.filter(
          (r) => bldSet.has(r.building_id) && r.is_active,
        ).length,
        active_buildings_count: db.buildings.filter(
          (b) => bldSet.has(b.id) && b.is_active,
        ).length,
        pre_submit_aggregate_count: preStage2Count,
      };
    }

    if (account.role === 'FACULTY') {
      const allowedUnits = params?.unit_id
        ? account.assignment.unit_ids.filter((id) => id === params.unit_id)
        : account.assignment.unit_ids;
      const unitSet = new Set(allowedUnits);

      const facApps = db.applications.filter(
        (a) => a.facility_type === 'FACULTY' && unitSet.has(a.owner_unit_id),
      );
      return {
        role: 'FACULTY',
        pending_review_count: facApps.filter(
          (a) =>
            a.request_lifecycle === 'ACTIVE' &&
            a.letter_status === 'PENDING_REVIEW' &&
            a.booking_status === 'PENDING' &&
            !isPastEndTime(a.end_iso, now),
        ).length,
        revision_required_count: facApps.filter(
          (a) =>
            a.request_lifecycle === 'ACTIVE' &&
            (a.letter_status === 'REVISION_REQUIRED' ||
              a.booking_status === 'REVISION_REQUIRED'),
        ).length,
        confirmed_upcoming_count: facApps.filter(
          (a) =>
            a.booking_status === 'CONFIRMED' && !isPastEndTime(a.end_iso, now),
        ).length,
        active_conflicts_count: db.conflictGroups.filter(
          (g) => g.facility_type === 'FACULTY' && unitSet.has(g.owner_unit_id),
        ).length,
        cancellation_requests_count: facApps.filter(
          (a) =>
            a.booking_status === 'CONFIRMED' &&
            a.cancellation_status === 'REQUESTED',
        ).length,
        active_rooms_count: db.rooms.filter(
          (r) => unitSet.has(r.owner_unit_id) && r.is_active,
        ).length,
        active_buildings_count: db.buildings.filter(
          (b) => unitSet.has(b.owner_unit_id) && b.is_active,
        ).length,
        pre_submit_aggregate_count: 0,
      };
    }

    // SUPER_ADMIN global metadata summary only (no operational approval counts)
    return {
      role: 'SUPER_ADMIN',
      pending_review_count: 0,
      revision_required_count: 0,
      confirmed_upcoming_count: 0,
      active_conflicts_count: 0,
      cancellation_requests_count: 0,
      active_rooms_count: db.rooms.filter((r) => r.is_active).length,
      active_buildings_count: db.buildings.filter((b) => b.is_active).length,
      pre_submit_aggregate_count: 0,
    };
  },

  async listApplications(params: {
    page?: number;
    page_size?: number;
    search?: string;
    letter_status?: Application['letter_status'];
    booking_status?: Application['booking_status'];
    conflict_state?: Application['conflict_state'];
    cancellation_status?: Application['cancellation_status'];
    request_lifecycle?: Application['request_lifecycle'];
    building_id?: string;
    room_id?: string;
    unit_id?: string;
  } = {}): Promise<PaginatedResponse<Application>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db, ['DITMAWA', 'LOGAS', 'FACULTY']);

    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params.page_size ?? 20));
    const searchNorm = (params.search ?? '').trim().toLowerCase();

    const filtered = db.applications
      .filter((app) => {
        if (!canAdminAccessApplication(account, app)) return false;
        if (params.building_id && app.building_id !== params.building_id) {
          return false;
        }
        if (params.room_id && app.room_id !== params.room_id) return false;
        if (params.unit_id && app.owner_unit_id !== params.unit_id) {
          return false;
        }
        if (params.letter_status && app.letter_status !== params.letter_status) {
          return false;
        }
        if (
          params.booking_status &&
          app.booking_status !== params.booking_status
        ) {
          return false;
        }
        if (
          params.conflict_state &&
          app.conflict_state !== params.conflict_state
        ) {
          return false;
        }
        if (
          params.cancellation_status &&
          app.cancellation_status !== params.cancellation_status
        ) {
          return false;
        }
        if (
          params.request_lifecycle &&
          app.request_lifecycle !== params.request_lifecycle
        ) {
          return false;
        }
        if (searchNorm) {
          const hay = [
            app.reference,
            app.event_name,
            app.applicant.full_name,
            app.applicant.organization_name ?? '',
            app.room_name,
            app.building_name,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchNorm)) return false;
        }
        return true;
      })
      .map((app) => ({
        ...app,
        allowed_actions: computeAllowedActions(db, app, {
          kind: 'ADMIN',
          account,
        }),
      }));

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      page,
      page_size: pageSize,
      total,
      filters: {
        search: params.search,
        building_id: params.building_id,
        room_id: params.room_id,
        unit_id: params.unit_id,
        letter_status: params.letter_status,
        booking_status: params.booking_status,
      },
    };
  },

  async getApplication(id: string): Promise<DetailResponse<Application>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db, ['DITMAWA', 'LOGAS', 'FACULTY']);

    const app = db.applications.find((a) => a.id === id);
    if (!app) {
      throw new ApiClientError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Pengajuan tidak ditemukan.',
      });
    }

    assertAdminCanAccessApplication(account, app);

    const allowed_actions = computeAllowedActions(db, app, {
      kind: 'ADMIN',
      account,
    });
    return {
      data: { ...app, allowed_actions },
      version: app.version,
      allowed_actions,
    };
  },

  async decideApplication(
    id: string,
    payload: DecidePayload,
  ): Promise<DetailResponse<Application>> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db);
      const updated = executeAdminDecision(db, account, id, payload);
      const allowed_actions = computeAllowedActions(db, updated, {
        kind: 'ADMIN',
        account,
      });
      return {
        data: { ...updated, allowed_actions },
        version: updated.version,
        allowed_actions,
      };
    });
  },

  async reissueGuestAccess(
    id: string,
    payload: {
      expected_version: number;
      reason: string;
      verification_method: string;
      verified_confirmed: boolean;
    },
  ): Promise<{
    application_id: string;
    reference: string;
    guest_access_code: string;
    version: number;
  }> {
    await simulateLatency();

    if (!payload.verified_confirmed) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Konfirmasikan bahwa verifikasi identitas pemohon telah selesai dilakukan.',
        field_errors: {
          verified_confirmed: 'Konfirmasi verifikasi identitas wajib dicentang.',
        },
      });
    }
    if (payload.reason.trim().length < 5) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Alasan penerbitan ulang akses wajib diisi minimal 5 karakter.',
        field_errors: { reason: 'Alasan minimal 5 karakter.' },
      });
    }

    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['DITMAWA', 'LOGAS', 'FACULTY']);
      const app = db.applications.find((a) => a.id === id);
      if (!app) {
        throw new ApiClientError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Pengajuan tidak ditemukan.',
        });
      }

      assertAdminCanAccessApplication(account, app);

      // Ditmawa may only reissue while still in pre-stage-2; LOGAS after stage-2
      if (account.role === 'DITMAWA' && app.booking_status !== 'NOT_SUBMITTED') {
        throw new ApiClientError({
          status: 403,
          code: 'FORBIDDEN_STAGE',
          message:
            'Pengajuan sudah masuk tahap gedung. Penerbitan ulang akses dilakukan oleh pengelola gedung.',
        });
      }

      assertExpectedVersion(app.version, payload.expected_version, 'pengajuan');

      const { plainToken } = issueGuestTokenInDb(db, app.id);
      const prevVersion = app.version;
      app.version += 1;
      app.updated_at = new Date().toISOString();

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'GUEST_ACCESS_REISSUED',
        entity_type: 'APPLICATION',
        entity_ref: app.reference,
        unit_id: app.owner_unit_id,
        unit_name: app.owner_unit_name,
        outcome: 'SUCCESS',
        reason: payload.reason.trim(),
        redacted_diff: {
          verification_method: { after: payload.verification_method },
          version: { before: prevVersion, after: app.version },
        },
      });

      return {
        application_id: app.id,
        reference: app.reference,
        guest_access_code: plainToken,
        version: app.version,
      };
    });
  },

  async getCalendar(params: {
    date_from: string;
    date_to: string;
    room_id?: string;
    building_id?: string;
    unit_id?: string;
    include_pending?: boolean;
  }): Promise<{
    timezone: 'Asia/Jakarta';
    entries: CalendarEntry[];
    pending_items: Array<{
      id: string;
      room_id: string;
      room_name: string;
      start_iso: string;
      end_iso: string;
      anonymous_only: boolean;
      pending_count: number;
      application_id?: string;
      application_ref?: string;
      event_name?: string;
    }>;
  }> {
    await simulateLatency();
    assertServiceAvailable();

    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db, ['DITMAWA', 'LOGAS', 'FACULTY']);

    const roomMap = new Map(db.rooms.map((r) => [r.id, r]));

    const inScopeRoom = (roomId: string): boolean => {
      const room = roomMap.get(roomId);
      if (!room) return false;
      if (params.room_id && room.id !== params.room_id) return false;
      if (params.building_id && room.building_id !== params.building_id) {
        return false;
      }
      if (params.unit_id && room.owner_unit_id !== params.unit_id) return false;

      if (account.role === 'DITMAWA') {
        return room.facility_type === 'PUBLIC';
      }
      if (account.role === 'LOGAS') {
        return (
          room.facility_type === 'PUBLIC' &&
          account.assignment.building_ids.includes(room.building_id)
        );
      }
      return (
        room.facility_type === 'FACULTY' &&
        account.assignment.unit_ids.includes(room.owner_unit_id)
      );
    };

    const entries = db.calendarEntries
      .filter((c) => {
        if (c.status === 'CANCELLED') return false;
        if (!inScopeRoom(c.room_id)) return false;
        return intervalsOverlap(
          c.start_iso,
          c.end_iso,
          params.date_from,
          params.date_to,
          0,
        );
      })
      .sort((a, b) => Date.parse(a.start_iso) - Date.parse(b.start_iso));

    const pending_items: Array<{
      id: string;
      room_id: string;
      room_name: string;
      start_iso: string;
      end_iso: string;
      anonymous_only: boolean;
      pending_count: number;
      application_id?: string;
      application_ref?: string;
      event_name?: string;
    }> = [];

    if (params.include_pending !== false) {
      const preStage2Clusters = new Map<
        string,
        { room_id: string; room_name: string; start_iso: string; end_iso: string; count: number }
      >();

      for (const app of db.applications) {
        if (!isActivePendingDemand(app)) continue;
        if (!inScopeRoom(app.room_id)) continue;
        if (
          !intervalsOverlap(
            app.start_iso,
            app.end_iso,
            params.date_from,
            params.date_to,
            0,
          )
        ) {
          continue;
        }

        if (account.role === 'LOGAS' && app.booking_status === 'NOT_SUBMITTED') {
          const key = `${app.room_id}|${app.start_iso}|${app.end_iso}`;
          const prev = preStage2Clusters.get(key);
          if (prev) {
            prev.count += 1;
          } else {
            preStage2Clusters.set(key, {
              room_id: app.room_id,
              room_name: app.room_name,
              start_iso: app.start_iso,
              end_iso: app.end_iso,
              count: 1,
            });
          }
        } else {
          pending_items.push({
            id: `pend_${app.id}`,
            room_id: app.room_id,
            room_name: app.room_name,
            start_iso: app.start_iso,
            end_iso: app.end_iso,
            anonymous_only: false,
            pending_count: 1,
            application_id: app.id,
            application_ref: app.reference,
            event_name: app.event_name,
          });
        }
      }

      let idx = 0;
      for (const cluster of preStage2Clusters.values()) {
        idx += 1;
        pending_items.push({
          id: `anon_pend_${idx}`,
          room_id: cluster.room_id,
          room_name: cluster.room_name,
          start_iso: cluster.start_iso,
          end_iso: cluster.end_iso,
          anonymous_only: true,
          pending_count: cluster.count,
        });
      }
    }

    return {
      timezone: 'Asia/Jakarta',
      entries,
      pending_items,
    };
  },

  async createBlock(payload: {
    room_id: string;
    start_iso: string;
    end_iso: string;
    block_category: 'MAINTENANCE' | 'KULIAH' | 'INTERNAL_EVENT' | 'OTHER';
    reason_public?: string;
    reason_internal: string;
  }): Promise<DetailResponse<CalendarEntry>> {
    await simulateLatency();

    const parsed = blockSchema.safeParse(payload);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        fieldErrors[issue.path.join('.') || 'block'] = issue.message;
      }
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Data blokir jadwal tidak valid.',
        field_errors: fieldErrors,
      });
    }

    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      const room = db.rooms.find((r) => r.id === payload.room_id);
      if (!room) {
        throw new ApiClientError({
          status: 404,
          code: 'ROOM_NOT_FOUND',
          message: 'Ruangan tidak ditemukan.',
        });
      }
      assertRoomWriteScope(db, account, room);

      const overlaps = findFixedOverlaps(
        db,
        room.id,
        payload.start_iso,
        payload.end_iso,
      );
      if (overlaps.length > 0) {
        throw new ApiClientError({
          status: 409,
          code: 'CALENDAR_CONFLICT',
          message:
            'Jadwal blokir bertabrakan dengan booking terkonfirmasi, blokir lain, atau jadwal eksternal (termasuk jeda antar kegiatan).',
        });
      }

      const now = new Date().toISOString();
      const entry: CalendarEntry = {
        id: generateId('cal_blk'),
        room_id: room.id,
        room_name: room.name,
        building_id: room.building_id,
        owner_unit_id: room.owner_unit_id,
        source_type: 'BLOCK',
        start_iso: payload.start_iso,
        end_iso: payload.end_iso,
        status: 'ACTIVE_BLOCK',
        title_public: payload.reason_public?.trim() || 'Tidak tersedia',
        title_internal: payload.reason_internal.trim(),
        reason_public: payload.reason_public?.trim() || 'Tidak tersedia',
        reason_internal: payload.reason_internal.trim(),
        block_category: payload.block_category,
        application_id: null,
        application_ref: null,
        created_by_label: account.full_name,
        version: 1,
        created_at: now,
        updated_at: now,
      };

      db.calendarEntries.push(entry);
      recalculateConflicts(db, now);

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'CALENDAR_BLOCK_CREATED',
        entity_type: 'CALENDAR_ENTRY',
        entity_ref: entry.id,
        unit_id: room.owner_unit_id,
        unit_name: room.owner_unit_name,
        outcome: 'SUCCESS',
        reason: entry.reason_public,
      });

      return {
        data: entry,
        version: entry.version,
        allowed_actions: ['MANAGE_CALENDAR'],
      };
    });
  },

  async createExternalSchedule(payload: {
    room_id: string;
    start_iso: string;
    end_iso: string;
    external_source_ref: string;
    external_category: string;
    reason_internal: string;
    title_internal?: string;
  }): Promise<DetailResponse<CalendarEntry>> {
    await simulateLatency();

    const parsed = externalScheduleSchema.safeParse(payload);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        fieldErrors[issue.path.join('.') || 'external'] = issue.message;
      }
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Data jadwal eksternal tidak valid.',
        field_errors: fieldErrors,
      });
    }

    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      const room = db.rooms.find((r) => r.id === payload.room_id);
      if (!room) {
        throw new ApiClientError({
          status: 404,
          code: 'ROOM_NOT_FOUND',
          message: 'Ruangan tidak ditemukan.',
        });
      }
      assertRoomWriteScope(db, account, room);

      const overlaps = findFixedOverlaps(
        db,
        room.id,
        payload.start_iso,
        payload.end_iso,
      );
      if (overlaps.length > 0) {
        throw new ApiClientError({
          status: 409,
          code: 'CALENDAR_CONFLICT',
          message:
            'Jadwal eksternal bertabrakan dengan jadwal terkonfirmasi atau blokir yang sudah ada (termasuk jeda antar kegiatan).',
        });
      }

      const now = new Date().toISOString();
      const entry: CalendarEntry = {
        id: generateId('cal_ext'),
        room_id: room.id,
        room_name: room.name,
        building_id: room.building_id,
        owner_unit_id: room.owner_unit_id,
        source_type: 'EXTERNAL',
        start_iso: payload.start_iso,
        end_iso: payload.end_iso,
        status: 'CONFIRMED',
        title_public: 'Terpesan',
        title_internal:
          payload.title_internal?.trim() ||
          `${payload.external_category.trim()} (${payload.external_source_ref.trim()})`,
        reason_internal: payload.reason_internal.trim(),
        external_source_ref: payload.external_source_ref.trim(),
        external_category: payload.external_category.trim(),
        application_id: null,
        application_ref: null,
        created_by_label: account.full_name,
        version: 1,
        created_at: now,
        updated_at: now,
      };

      db.calendarEntries.push(entry);
      recalculateConflicts(db, now);

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'CALENDAR_EXTERNAL_CREATED',
        entity_type: 'CALENDAR_ENTRY',
        entity_ref: entry.id,
        unit_id: room.owner_unit_id,
        unit_name: room.owner_unit_name,
        outcome: 'SUCCESS',
        reason: `Jadwal eksternal ${entry.external_source_ref}`,
      });

      return {
        data: entry,
        version: entry.version,
        allowed_actions: ['MANAGE_CALENDAR'],
      };
    });
  },

  async updateCalendarEntry(
    id: string,
    payload: {
      start_iso?: string;
      end_iso?: string;
      reason_public?: string;
      reason_internal?: string;
      title_internal?: string;
      block_category?: CalendarEntry['block_category'];
      external_source_ref?: string;
      external_category?: string;
      expected_version: number;
    },
  ): Promise<DetailResponse<CalendarEntry>> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      const entry = db.calendarEntries.find((c) => c.id === id);
      if (!entry || entry.status === 'CANCELLED') {
        throw new ApiClientError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Entri kalender tidak ditemukan.',
        });
      }
      if (entry.source_type === 'REQUEST') {
        throw new ApiClientError({
          status: 403,
          code: 'FORBIDDEN_REQUEST_BOOKING_EDIT',
          message:
            'Booking dari pengajuan tidak dapat diubah melalui editor kalender. Gunakan alur pembatalan pada detail pengajuan.',
        });
      }
      const room = db.rooms.find((r) => r.id === entry.room_id)!;
      assertRoomWriteScope(db, account, room);
      assertExpectedVersion(entry.version, payload.expected_version, 'jadwal');

      const nextStart = payload.start_iso ?? entry.start_iso;
      const nextEnd = payload.end_iso ?? entry.end_iso;
      if (Date.parse(nextStart) >= Date.parse(nextEnd)) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Waktu selesai harus lebih akhir daripada waktu mulai.',
        });
      }

      const overlaps = findFixedOverlaps(db, entry.room_id, nextStart, nextEnd, {
        excludeCalendarEntryId: entry.id,
      });
      if (overlaps.length > 0) {
        throw new ApiClientError({
          status: 409,
          code: 'CALENDAR_CONFLICT',
          message: 'Perubahan jadwal bertabrakan dengan jadwal tetap lainnya.',
        });
      }

      const now = new Date().toISOString();
      entry.start_iso = nextStart;
      entry.end_iso = nextEnd;
      if (payload.reason_public !== undefined) {
        entry.reason_public = payload.reason_public.trim();
        entry.title_public = payload.reason_public.trim() || entry.title_public;
      }
      if (payload.reason_internal !== undefined) {
        entry.reason_internal = payload.reason_internal.trim();
      }
      if (payload.title_internal !== undefined) {
        entry.title_internal = payload.title_internal.trim();
      }
      if (payload.block_category !== undefined) {
        entry.block_category = payload.block_category;
      }
      if (payload.external_source_ref !== undefined) {
        entry.external_source_ref = payload.external_source_ref.trim();
      }
      if (payload.external_category !== undefined) {
        entry.external_category = payload.external_category.trim();
      }
      entry.version += 1;
      entry.updated_at = now;

      recalculateConflicts(db, now);

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'CALENDAR_ENTRY_UPDATED',
        entity_type: 'CALENDAR_ENTRY',
        entity_ref: entry.id,
        unit_id: entry.owner_unit_id,
        outcome: 'SUCCESS',
      });

      return {
        data: entry,
        version: entry.version,
        allowed_actions: ['MANAGE_CALENDAR'],
      };
    });
  },

  async deleteCalendarEntry(
    id: string,
    payload: { expected_version: number; reason?: string },
  ): Promise<{ ok: true }> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      const entry = db.calendarEntries.find((c) => c.id === id);
      if (!entry || entry.status === 'CANCELLED') {
        throw new ApiClientError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Entri kalender tidak ditemukan.',
        });
      }
      if (entry.source_type === 'REQUEST') {
        throw new ApiClientError({
          status: 403,
          code: 'FORBIDDEN_REQUEST_BOOKING_EDIT',
          message:
            'Booking dari pengajuan tidak dapat dihapus melalui kalender.',
        });
      }
      const room = db.rooms.find((r) => r.id === entry.room_id)!;
      assertRoomWriteScope(db, account, room);
      assertExpectedVersion(entry.version, payload.expected_version, 'jadwal');

      const now = new Date().toISOString();
      entry.status = 'CANCELLED';
      entry.version += 1;
      entry.updated_at = now;

      recalculateConflicts(db, now);

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'CALENDAR_ENTRY_REMOVED',
        entity_type: 'CALENDAR_ENTRY',
        entity_ref: entry.id,
        unit_id: entry.owner_unit_id,
        outcome: 'SUCCESS',
        reason: payload.reason?.trim() || 'Jadwal blokir/eksternal dihapus.',
      });

      return { ok: true };
    });
  },

  // --- Buildings & Rooms Master Management ---

  async listBuildings(params?: {
    search?: string;
    unit_id?: string;
    status?: 'active' | 'inactive' | 'all';
  }): Promise<PaginatedResponse<Building>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db);

    const searchNorm = (params?.search ?? '').trim().toLowerCase();
    const items = db.buildings.filter((b) => {
      if (account.role === 'LOGAS') {
        if (
          b.facility_type !== 'PUBLIC' ||
          !account.assignment.building_ids.includes(b.id)
        ) {
          return false;
        }
      } else if (account.role === 'FACULTY') {
        if (
          b.facility_type !== 'FACULTY' ||
          !account.assignment.unit_ids.includes(b.owner_unit_id)
        ) {
          return false;
        }
      } else if (account.role === 'DITMAWA') {
        if (b.facility_type !== 'PUBLIC') return false;
      }

      if (params?.unit_id && b.owner_unit_id !== params.unit_id) return false;
      if (params?.status === 'active' && !b.is_active) return false;
      if (params?.status === 'inactive' && b.is_active) return false;
      if (searchNorm) {
        const hay = `${b.code} ${b.name} ${b.location}`.toLowerCase();
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });

    return {
      items,
      page: 1,
      page_size: items.length || 20,
      total: items.length,
    };
  },

  async getBuilding(id: string): Promise<DetailResponse<Building>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db);
    const bld = db.buildings.find((b) => b.id === id);
    if (!bld) {
      throw new ApiClientError({
        status: 404,
        code: 'BUILDING_NOT_FOUND',
        message: 'Gedung tidak ditemukan.',
      });
    }
    assertBuildingReadScope(account, bld);

    const canWrite = canWriteBuilding(account, bld);
    return {
      data: bld,
      version: bld.version,
      allowed_actions: canWrite ? ['EDIT_FACILITY'] : [],
    };
  },

  async createBuilding(payload: {
    code: string;
    name: string;
    location: string;
    description: string;
    unit_id?: string;
    photo_url?: string | null;
    photo_alt?: string | null;
    is_active?: boolean;
  }): Promise<DetailResponse<Building>> {
    await simulateLatency();

    const parsed = buildingSchema.safeParse({
      ...payload,
      is_active: payload.is_active ?? true,
    });
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        fieldErrors[issue.path.join('.') || 'building'] = issue.message;
      }
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Data gedung belum valid.',
        field_errors: fieldErrors,
      });
    }

    return mutateDb((db) => {
      const { account, session } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);

      let ownerUnitId = '';
      let facilityType: Building['facility_type'] = 'PUBLIC';

      if (account.role === 'LOGAS') {
        if (!account.assignment.can_create_public_buildings) {
          throw new ApiClientError({
            status: 403,
            code: 'FORBIDDEN_CREATE_BUILDING',
            message:
              'Akun petugas gedung Anda tidak memiliki izin menambah gedung umum baru.',
          });
        }
        ownerUnitId = 'unit-logas';
        facilityType = 'PUBLIC';
      } else {
        if (
          payload.unit_id &&
          !account.assignment.unit_ids.includes(payload.unit_id)
        ) {
          throw new ApiClientError({
            status: 403,
            code: 'FORBIDDEN_SCOPE',
            message: 'Fakultas yang dipilih berada di luar cakupan penugasan Anda.',
          });
        }
        const targetUnit = payload.unit_id ?? account.assignment.unit_ids[0];
        if (!targetUnit) {
          throw new ApiClientError({
            status: 403,
            code: 'FORBIDDEN_SCOPE',
            message: 'Tidak ada fakultas yang ditugaskan untuk membuat gedung.',
          });
        }
        ownerUnitId = targetUnit;
        facilityType = 'FACULTY';
      }

      const codeUpper = parsed.data.code.toUpperCase();
      if (
        db.buildings.some(
          (b) =>
            b.owner_unit_id === ownerUnitId &&
            b.code.toUpperCase() === codeUpper,
        )
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'DUPLICATE_BUILDING_CODE',
          message: 'Kode gedung sudah digunakan dalam unit ini.',
          field_errors: { code: 'Kode gedung sudah terdaftar.' },
        });
      }

      const unit = db.units.find((u) => u.id === ownerUnitId);
      const now = new Date().toISOString();
      const bld: Building = {
        id: generateId('bld'),
        slug: `${slugify(parsed.data.name)}-${codeUpper.toLowerCase()}`,
        code: codeUpper,
        name: parsed.data.name,
        owner_unit_id: ownerUnitId,
        owner_unit_name: unit?.name ?? '',
        facility_type: facilityType,
        location: parsed.data.location,
        description: parsed.data.description,
        photo_url: parsed.data.photo_url ?? null,
        photo_alt: parsed.data.photo_alt ?? null,
        is_active: parsed.data.is_active,
        version: 1,
        created_at: now,
        updated_at: now,
      };

      db.buildings.push(bld);

      // Automatically grant assignment to creator and keep current session valid
      if (!account.assignment.building_ids.includes(bld.id)) {
        account.assignment.building_ids.push(bld.id);
        account.assignment.version += 1;
        account.assignment.updated_at = now;
        session.assignment_version = account.assignment.version;
      }

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'BUILDING_CREATED',
        entity_type: 'BUILDING',
        entity_ref: bld.code,
        unit_id: ownerUnitId,
        unit_name: unit?.name,
        outcome: 'SUCCESS',
      });

      return {
        data: bld,
        version: bld.version,
        allowed_actions: ['EDIT_FACILITY'],
      };
    });
  },

  async updateBuilding(
    id: string,
    payload: {
      code?: string;
      name?: string;
      location?: string;
      description?: string;
      photo_url?: string | null;
      photo_alt?: string | null;
      is_active?: boolean;
      expected_version: number;
    },
  ): Promise<DetailResponse<Building>> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      const bld = db.buildings.find((b) => b.id === id);
      if (!bld) {
        throw new ApiClientError({
          status: 404,
          code: 'BUILDING_NOT_FOUND',
          message: 'Gedung tidak ditemukan.',
        });
      }
      assertBuildingWriteScope(account, bld);
      assertExpectedVersion(bld.version, payload.expected_version, 'gedung');

      // Dependency check before deactivating building
      if (payload.is_active === false && bld.is_active) {
        const now = new Date().toISOString();
        const activeDeps = db.applications.filter(
          (a) =>
            a.building_id === bld.id &&
            a.request_lifecycle === 'ACTIVE' &&
            !isPastEndTime(a.end_iso, now),
        );
        if (activeDeps.length > 0) {
          throw new ApiClientError({
            status: 409,
            code: 'DEPENDENCY_CONFLICT',
            message: `Gedung tidak dapat dinonaktifkan karena masih memiliki ${activeDeps.length} pengajuan atau booking aktif.`,
          });
        }
      }

      const now = new Date().toISOString();
      let nextCode: string | undefined;
      if (payload.code !== undefined) {
        const codeUpper = payload.code.trim().toUpperCase();
        if (!codeUpper) {
          throw new ApiClientError({
            status: 422,
            code: 'VALIDATION_ERROR',
            message: 'Kode gedung tidak boleh kosong.',
            field_errors: { code: 'Kode gedung wajib diisi.' },
          });
        }
        if (
          db.buildings.some(
            (b) =>
              b.id !== bld.id &&
              b.owner_unit_id === bld.owner_unit_id &&
              b.code.toUpperCase() === codeUpper,
          )
        ) {
          throw new ApiClientError({
            status: 409,
            code: 'DUPLICATE_BUILDING_CODE',
            message: 'Kode gedung sudah digunakan dalam unit ini.',
            field_errors: { code: 'Kode gedung sudah terdaftar.' },
          });
        }
        nextCode = codeUpper;
      }

      if (payload.name !== undefined) bld.name = payload.name.trim();
      if (nextCode !== undefined) bld.code = nextCode;
      if (payload.location !== undefined) bld.location = payload.location.trim();
      if (payload.description !== undefined) {
        bld.description = payload.description.trim();
      }
      if (payload.photo_url !== undefined) bld.photo_url = payload.photo_url;
      if (payload.photo_alt !== undefined) bld.photo_alt = payload.photo_alt;
      if (payload.is_active !== undefined) bld.is_active = payload.is_active;
      bld.version += 1;
      bld.updated_at = now;

      // Keep denormalized building_name in rooms fresh
      for (const r of db.rooms) {
        if (r.building_id === bld.id) {
          r.building_name = bld.name;
        }
      }

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'BUILDING_UPDATED',
        entity_type: 'BUILDING',
        entity_ref: bld.code,
        unit_id: bld.owner_unit_id,
        unit_name: bld.owner_unit_name,
        outcome: 'SUCCESS',
      });

      return {
        data: bld,
        version: bld.version,
        allowed_actions: ['EDIT_FACILITY'],
      };
    });
  },

  async listRooms(params?: {
    search?: string;
    building_id?: string;
    unit_id?: string;
    status?: 'active' | 'inactive' | 'all';
  }): Promise<PaginatedResponse<Room>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db);

    const searchNorm = (params?.search ?? '').trim().toLowerCase();
    const items = db.rooms.filter((r) => {
      if (account.role === 'LOGAS') {
        if (
          r.facility_type !== 'PUBLIC' ||
          !account.assignment.building_ids.includes(r.building_id)
        ) {
          return false;
        }
      } else if (account.role === 'FACULTY') {
        if (
          r.facility_type !== 'FACULTY' ||
          !account.assignment.unit_ids.includes(r.owner_unit_id)
        ) {
          return false;
        }
      } else if (account.role === 'DITMAWA') {
        if (r.facility_type !== 'PUBLIC') return false;
      }

      if (params?.building_id && r.building_id !== params.building_id) {
        return false;
      }
      if (params?.unit_id && r.owner_unit_id !== params.unit_id) return false;
      if (params?.status === 'active' && !r.is_active) return false;
      if (params?.status === 'inactive' && r.is_active) return false;
      if (searchNorm) {
        const hay =
          `${r.code} ${r.name} ${r.building_name ?? ''} ${r.amenities.join(' ')}`.toLowerCase();
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });

    return {
      items,
      page: 1,
      page_size: items.length || 20,
      total: items.length,
    };
  },

  async getRoom(id: string): Promise<DetailResponse<Room>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db);
    const room = db.rooms.find((r) => r.id === id);
    if (!room) {
      throw new ApiClientError({
        status: 404,
        code: 'ROOM_NOT_FOUND',
        message: 'Ruangan tidak ditemukan.',
      });
    }
    const building = assertRoomReadScope(db, account, room);

    const canWrite = canWriteBuilding(account, building);
    return {
      data: room,
      version: room.version,
      allowed_actions: canWrite ? ['EDIT_FACILITY'] : [],
    };
  },

  async createRoom(payload: {
    building_id: string;
    code: string;
    name: string;
    capacity: number;
    amenities: string[];
    floor?: string;
    location_detail?: string;
    description: string;
    photo_url?: string | null;
    photo_alt?: string | null;
    is_bookable?: boolean;
    is_active?: boolean;
  }): Promise<DetailResponse<Room>> {
    await simulateLatency();

    const parsed = roomSchema.safeParse({
      ...payload,
      is_bookable: payload.is_bookable ?? true,
      is_active: payload.is_active ?? true,
    });
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        fieldErrors[issue.path.join('.') || 'room'] = issue.message;
      }
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Data ruangan belum valid.',
        field_errors: fieldErrors,
      });
    }

    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      const bld = db.buildings.find((b) => b.id === parsed.data.building_id);
      if (!bld) {
        throw new ApiClientError({
          status: 404,
          code: 'BUILDING_NOT_FOUND',
          message: 'Gedung tujuan tidak ditemukan.',
        });
      }
      assertBuildingWriteScope(account, bld);

      const codeUpper = parsed.data.code.toUpperCase();
      if (
        db.rooms.some(
          (r) =>
            r.building_id === bld.id && r.code.toUpperCase() === codeUpper,
        )
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'DUPLICATE_ROOM_CODE',
          message: 'Kode ruangan sudah digunakan pada gedung ini.',
          field_errors: { code: 'Kode ruangan sudah terdaftar.' },
        });
      }

      const now = new Date().toISOString();
      const room: Room = {
        id: generateId('room'),
        slug: `${slugify(parsed.data.name)}-${codeUpper.toLowerCase()}`,
        code: codeUpper,
        name: parsed.data.name,
        building_id: bld.id,
        building_name: bld.name,
        owner_unit_id: bld.owner_unit_id,
        owner_unit_name: bld.owner_unit_name,
        facility_type: bld.facility_type,
        approval_route:
          bld.facility_type === 'PUBLIC'
            ? 'PUBLIC_TWO_STAGE'
            : 'FACULTY_ONE_STAGE',
        floor: parsed.data.floor || undefined,
        location_detail: parsed.data.location_detail || undefined,
        description: parsed.data.description,
        capacity: parsed.data.capacity,
        amenities: parsed.data.amenities,
        photo_url: parsed.data.photo_url ?? null,
        photo_alt: parsed.data.photo_alt ?? null,
        is_bookable: parsed.data.is_bookable,
        is_active: parsed.data.is_active,
        policy_summary:
          bld.facility_type === 'PUBLIC'
            ? 'Jalur umum dua tahap (Ditmawa lalu pengelola gedung LOGAS/ASUS).'
            : `Jalur fakultas satu tahap langsung ke ${bld.owner_unit_name ?? 'Fakultas'}.`,
        version: 1,
        created_at: now,
        updated_at: now,
      };

      db.rooms.push(room);
      db.roomPolicies.push(getEffectiveRoomPolicy(db, room.id));

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'ROOM_CREATED',
        entity_type: 'ROOM',
        entity_ref: room.code,
        unit_id: room.owner_unit_id,
        unit_name: room.owner_unit_name,
        outcome: 'SUCCESS',
      });

      return {
        data: room,
        version: room.version,
        allowed_actions: ['EDIT_FACILITY'],
      };
    });
  },

  async updateRoom(
    id: string,
    payload: {
      code?: string;
      name?: string;
      capacity?: number;
      amenities?: string[];
      floor?: string;
      location_detail?: string;
      description?: string;
      photo_url?: string | null;
      photo_alt?: string | null;
      is_bookable?: boolean;
      is_active?: boolean;
      expected_version: number;
    },
  ): Promise<DetailResponse<Room>> {
    await simulateLatency();
    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      const room = db.rooms.find((r) => r.id === id);
      if (!room) {
        throw new ApiClientError({
          status: 404,
          code: 'ROOM_NOT_FOUND',
          message: 'Ruangan tidak ditemukan.',
        });
      }
      assertRoomWriteScope(db, account, room);
      assertExpectedVersion(room.version, payload.expected_version, 'ruangan');

      const now = new Date().toISOString();
      if (
        (payload.is_active === false && room.is_active) ||
        (payload.is_bookable === false && room.is_bookable)
      ) {
        const activeDeps = db.applications.filter(
          (a) =>
            a.room_id === room.id &&
            a.request_lifecycle === 'ACTIVE' &&
            !isPastEndTime(a.end_iso, now),
        );
        if (activeDeps.length > 0) {
          throw new ApiClientError({
            status: 409,
            code: 'DEPENDENCY_CONFLICT',
            message: `Ruangan tidak dapat dinonaktifkan karena masih terdapat ${activeDeps.length} pengajuan atau booking aktif.`,
          });
        }
      }

      let nextCode: string | undefined;
      if (payload.code !== undefined) {
        const codeUpper = payload.code.trim().toUpperCase();
        if (!codeUpper) {
          throw new ApiClientError({
            status: 422,
            code: 'VALIDATION_ERROR',
            message: 'Kode ruangan tidak boleh kosong.',
            field_errors: { code: 'Kode ruangan wajib diisi.' },
          });
        }
        if (
          db.rooms.some(
            (r) =>
              r.id !== room.id &&
              r.building_id === room.building_id &&
              r.code.toUpperCase() === codeUpper,
          )
        ) {
          throw new ApiClientError({
            status: 409,
            code: 'DUPLICATE_ROOM_CODE',
            message: 'Kode ruangan sudah digunakan pada gedung ini.',
            field_errors: { code: 'Kode ruangan sudah terdaftar.' },
          });
        }
        nextCode = codeUpper;
      }

      if (payload.capacity !== undefined) {
        if (!Number.isInteger(payload.capacity) || payload.capacity < 1) {
          throw new ApiClientError({
            status: 422,
            code: 'VALIDATION_ERROR',
            message: 'Kapasitas ruangan minimal 1 orang.',
            field_errors: { capacity: 'Kapasitas minimal 1 orang.' },
          });
        }
        const futureConfirmedMax = db.applications
          .filter(
            (a) =>
              a.room_id === room.id &&
              a.booking_status === 'CONFIRMED' &&
              !isPastEndTime(a.end_iso, now),
          )
          .reduce((max, a) => Math.max(max, a.participant_count), 0);
        if (payload.capacity < futureConfirmedMax) {
          throw new ApiClientError({
            status: 409,
            code: 'CAPACITY_CONFLICT_CONFIRMED',
            message: `Kapasitas baru (${payload.capacity}) lebih kecil daripada jumlah peserta booking terkonfirmasi yang akan datang (${futureConfirmedMax} orang).`,
          });
        }
        room.capacity = payload.capacity;
      }

      if (nextCode !== undefined) room.code = nextCode;
      if (payload.name !== undefined) room.name = payload.name.trim();
      if (payload.amenities !== undefined) room.amenities = payload.amenities;
      if (payload.floor !== undefined) room.floor = payload.floor;
      if (payload.location_detail !== undefined) {
        room.location_detail = payload.location_detail;
      }
      if (payload.description !== undefined) {
        room.description = payload.description.trim();
      }
      if (payload.photo_url !== undefined) room.photo_url = payload.photo_url;
      if (payload.photo_alt !== undefined) room.photo_alt = payload.photo_alt;
      if (payload.is_bookable !== undefined) room.is_bookable = payload.is_bookable;
      if (payload.is_active !== undefined) room.is_active = payload.is_active;
      room.version += 1;
      room.updated_at = now;

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'ROOM_UPDATED',
        entity_type: 'ROOM',
        entity_ref: room.code,
        unit_id: room.owner_unit_id,
        unit_name: room.owner_unit_name,
        outcome: 'SUCCESS',
      });

      return {
        data: room,
        version: room.version,
        allowed_actions: ['EDIT_FACILITY'],
      };
    });
  },

  async getRoomPolicy(roomId: string): Promise<DetailResponse<RoomPolicy>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db);
    const room = db.rooms.find((r) => r.id === roomId);
    if (!room) {
      throw new ApiClientError({
        status: 404,
        code: 'ROOM_NOT_FOUND',
        message: 'Ruangan tidak ditemukan.',
      });
    }
    const building = assertRoomReadScope(db, account, room);
    const policy = getEffectiveRoomPolicy(db, roomId);
    const canWrite = canWriteBuilding(account, building);
    return {
      data: policy,
      version: policy.version,
      allowed_actions: canWrite ? ['EDIT_FACILITY'] : [],
    };
  },

  async updateRoomPolicy(
    roomId: string,
    payload: Omit<RoomPolicy, 'room_id' | 'version' | 'updated_at'> & {
      expected_version: number;
    },
  ): Promise<DetailResponse<RoomPolicy>> {
    await simulateLatency();

    const parsed = roomPolicySchema.safeParse(payload);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        fieldErrors[issue.path.join('.') || 'policy'] = issue.message;
      }
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Aturan operasional ruangan tidak valid.',
        field_errors: fieldErrors,
      });
    }

    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      const room = db.rooms.find((r) => r.id === roomId);
      if (!room) {
        throw new ApiClientError({
          status: 404,
          code: 'ROOM_NOT_FOUND',
          message: 'Ruangan tidak ditemukan.',
        });
      }
      assertRoomWriteScope(db, account, room);

      let policy = db.roomPolicies.find((p) => p.room_id === roomId);
      if (!policy) {
        policy = getEffectiveRoomPolicy(db, roomId);
        db.roomPolicies.push(policy);
      }

      assertExpectedVersion(
        policy.version,
        payload.expected_version,
        'aturan ruangan',
      );

      // Verify new opening hours do not invalidate existing future confirmed bookings
      const now = new Date().toISOString();
      const previewPolicy: RoomPolicy = {
        ...policy,
        ...parsed.data,
        required_documents:
          payload.required_documents ?? policy.required_documents,
      };
      const futureConfirmed = db.calendarEntries.filter(
        (c) =>
          c.room_id === roomId &&
          c.status === 'CONFIRMED' &&
          !isPastEndTime(c.end_iso, now),
      );
      for (const entry of futureConfirmed) {
        const openCheck = isWithinOpeningHours(
          previewPolicy,
          entry.start_iso,
          entry.end_iso,
        );
        if (!openCheck.valid) {
          throw new ApiClientError({
            status: 409,
            code: 'POLICY_CONFLICTS_CONFIRMED_BOOKING',
            message:
              'Perubahan jam operasional bertentangan dengan booking terkonfirmasi yang sudah terjadwal.',
          });
        }
      }

      policy.inherit_global = parsed.data.inherit_global;
      policy.opening_hours = parsed.data.opening_hours;
      policy.min_lead_time_hours = parsed.data.min_lead_time_hours;
      policy.max_lead_time_days = parsed.data.max_lead_time_days;
      policy.max_duration_hours = parsed.data.max_duration_hours;
      policy.buffer_minutes = parsed.data.buffer_minutes;
      policy.allowed_applicant_categories =
        parsed.data.allowed_applicant_categories;
      policy.allow_cross_faculty = parsed.data.allow_cross_faculty;
      policy.requires_ditmawa_proof_on_acc =
        parsed.data.requires_ditmawa_proof_on_acc;
      if (payload.required_documents) {
        policy.required_documents = payload.required_documents;
      }
      policy.version += 1;
      policy.updated_at = now;

      recalculateConflicts(db, now);

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'ROOM_POLICY_UPDATED',
        entity_type: 'ROOM_POLICY',
        entity_ref: room.code,
        unit_id: room.owner_unit_id,
        unit_name: room.owner_unit_name,
        outcome: 'SUCCESS',
      });

      return {
        data: policy,
        version: policy.version,
        allowed_actions: ['EDIT_FACILITY'],
      };
    });
  },

  // --- Conflicts, Optimizer, Manual Alternatives & Offers ---

  async listConflicts(params?: {
    building_id?: string;
    room_id?: string;
    unit_id?: string;
    conflict_state?: ConflictGroup['conflict_state'];
  }): Promise<PaginatedResponse<ConflictGroup>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);

    const items = db.conflictGroups.filter((g) => {
      if (account.role === 'LOGAS') {
        if (
          g.facility_type !== 'PUBLIC' ||
          !account.assignment.building_ids.includes(g.building_id)
        ) {
          return false;
        }
      } else {
        if (
          g.facility_type !== 'FACULTY' ||
          !account.assignment.unit_ids.includes(g.owner_unit_id)
        ) {
          return false;
        }
      }
      if (params?.building_id && g.building_id !== params.building_id) {
        return false;
      }
      if (params?.room_id && g.room_id !== params.room_id) return false;
      if (params?.unit_id && g.owner_unit_id !== params.unit_id) return false;
      if (params?.conflict_state && g.conflict_state !== params.conflict_state) {
        return false;
      }
      return true;
    });

    return {
      items,
      page: 1,
      page_size: items.length || 20,
      total: items.length,
    };
  },

  async getConflict(id: string): Promise<{
    data: ConflictGroup;
    version: number;
    allowed_actions: AllowedAction[];
    accessible_requests: Application[];
    jobs: OptimizationJob[];
    offers: AlternativeOffer[];
  }> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);

    const group = db.conflictGroups.find((g) => g.id === id);
    if (!group) {
      throw new ApiClientError({
        status: 404,
        code: 'CONFLICT_NOT_FOUND',
        message: 'Kelompok konflik jadwal tidak ditemukan.',
      });
    }

    if (
      account.role === 'LOGAS' &&
      (group.facility_type !== 'PUBLIC' ||
        !account.assignment.building_ids.includes(group.building_id))
    ) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_SCOPE',
        message: 'Kelompok konflik berada di luar gedung penugasan Anda.',
      });
    }
    if (
      account.role === 'FACULTY' &&
      (group.facility_type !== 'FACULTY' ||
        !account.assignment.unit_ids.includes(group.owner_unit_id))
    ) {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_SCOPE',
        message: 'Kelompok konflik berada di luar fakultas penugasan Anda.',
      });
    }

    // Strict isolation: ONLY actionable authorized applications (NEVER pre-stage-2 for LOGAS!)
    const allowedSet = new Set(group.accessible_request_ids);
    const accessible_requests = db.applications
      .filter(
        (app) =>
          allowedSet.has(app.id) && canAdminAccessApplication(account, app),
      )
      .map((app) => ({
        ...app,
        allowed_actions: computeAllowedActions(db, app, {
          kind: 'ADMIN',
          account,
        }),
      }));

    const jobs = db.optimizationJobs.filter(
      (j) => j.conflict_group_id === group.id,
    );
    const offers = db.offers.filter((o) => allowedSet.has(o.application_id));

    return {
      data: group,
      version: group.version,
      allowed_actions: ['RUN_OPTIMIZER', 'CREATE_OFFER'],
      accessible_requests,
      jobs,
      offers,
    };
  },

  async createOptimizationJob(
    payload: StartOptimizationPayload,
  ): Promise<OptimizationJob> {
    await simulateLatency(50, 90);
    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      return startOptimizationJob(db, account, payload);
    });
  },

  async getOptimizationJob(jobId: string): Promise<OptimizationJob> {
    await simulateLatency(40, 80);
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);

    const job = db.optimizationJobs.find((j) => j.id === jobId);
    if (!job) {
      throw new ApiClientError({
        status: 404,
        code: 'JOB_NOT_FOUND',
        message: 'Proses optimasi tidak ditemukan.',
      });
    }

    const group = db.conflictGroups.find(
      (g) => g.id === job.conflict_group_id,
    );
    const derivedBuildingId =
      group?.building_id ??
      job.building_id ??
      db.rooms.find(
        (r) =>
          r.id === job.result_assignments[0]?.original_room_id ||
          r.id === job.result_assignments[0]?.proposed_room_id,
      )?.building_id ??
      db.applications.find(
        (a) =>
          a.id === job.result_assignments[0]?.application_id ||
          a.id === job.unallocated[0]?.application_id,
      )?.building_id;
    const scopeUnitId = group?.owner_unit_id ?? job.scope_unit_id;
    const scopeBuilding = derivedBuildingId
      ? db.buildings.find((b) => b.id === derivedBuildingId)
      : undefined;
    const scopeUnit = db.units.find((u) => u.id === scopeUnitId);
    const scopeFacilityType = group?.facility_type ?? scopeBuilding?.facility_type;

    if (account.role === 'LOGAS') {
      if (
        (scopeFacilityType && scopeFacilityType !== 'PUBLIC') ||
        (scopeUnit && scopeUnit.type !== 'LOGAS') ||
        !derivedBuildingId ||
        !account.assignment.building_ids.includes(derivedBuildingId)
      ) {
        throw new ApiClientError({
          status: 403,
          code: 'FORBIDDEN_SCOPE',
          message: 'Proses optimasi berada di luar cakupan Anda.',
        });
      }
    }
    if (account.role === 'FACULTY') {
      if (
        (scopeFacilityType && scopeFacilityType !== 'FACULTY') ||
        (scopeUnit && scopeUnit.type !== 'FACULTY') ||
        !account.assignment.unit_ids.includes(scopeUnitId)
      ) {
        throw new ApiClientError({
          status: 403,
          code: 'FORBIDDEN_SCOPE',
          message: 'Proses optimasi berada di luar cakupan Anda.',
        });
      }
    }

    return job;
  },

  async validateManualAlternative(payload: {
    application_id: string;
    target_room_id: string;
    target_start_iso: string;
    target_end_iso: string;
  }) {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);

    const app = db.applications.find((a) => a.id === payload.application_id);
    if (!app) {
      throw new ApiClientError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Pengajuan tidak ditemukan.',
      });
    }
    assertAdminCanAccessApplication(account, app);

    const targetRoom = db.rooms.find((r) => r.id === payload.target_room_id);
    if (!targetRoom) {
      throw new ApiClientError({
        status: 404,
        code: 'ROOM_NOT_FOUND',
        message: 'Ruangan kandidat tidak ditemukan.',
      });
    }
    assertRoomWriteScope(db, account, targetRoom);

    return computeRecoveryImpact(
      db,
      app,
      targetRoom,
      payload.target_start_iso,
      payload.target_end_iso,
    );
  },

  async createOffer(
    payload: CreateOfferPayload,
  ): Promise<DetailResponse<AlternativeOffer>> {
    await simulateLatency();

    if (!payload.options || payload.options.length === 0) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Pilih minimal satu opsi alternatif sebelum mengirim penawaran.',
      });
    }

    if (payload.expires_at !== undefined) {
      const parsedExpiryMs = Date.parse(payload.expires_at);
      if (!Number.isFinite(parsedExpiryMs) || parsedExpiryMs <= Date.now()) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Batas waktu kedaluwarsa penawaran harus berada di masa mendatang.',
          field_errors: {
            expires_at: 'Tentukan waktu kedaluwarsa WIB di masa mendatang.',
          },
        });
      }
    }

    // Pre-check optimizer input_version staleness outside transactional mutateDb
    // so marking a stale job STALE persists cleanly even when 409 is thrown.
    if (
      payload.optimization_job_id !== undefined ||
      payload.expected_input_version !== undefined
    ) {
      const snap = getDbSnapshot();
      const { account: preAccount } = requireActiveAdmin(snap, [
        'LOGAS',
        'FACULTY',
      ]);
      const preApp = snap.applications.find(
        (a) => a.id === payload.application_id,
      );
      if (!preApp) {
        throw new ApiClientError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Pengajuan tidak ditemukan.',
        });
      }
      assertAdminCanAccessApplication(preAccount, preApp);

      const preJob = payload.optimization_job_id
        ? snap.optimizationJobs.find((j) => j.id === payload.optimization_job_id)
        : undefined;
      const groupId = preJob?.conflict_group_id;
      const liveGroup = groupId
        ? snap.conflictGroups.find((g) => g.id === groupId)
        : snap.conflictGroups.find((g) =>
            g.accessible_request_ids.includes(preApp.id),
          );
      const expectedVer =
        payload.expected_input_version ?? preJob?.input_version;

      const isStale =
        (preJob !== undefined && preJob.status === 'STALE') ||
        !liveGroup ||
        (expectedVer !== undefined && liveGroup.version !== expectedVer);

      if (isStale) {
        if (preJob && preJob.status !== 'STALE') {
          mutateDb((draft) => {
            const liveJob = draft.optimizationJobs.find(
              (j) => j.id === preJob.id,
            );
            if (liveJob) liveJob.status = 'STALE';
          });
        }
        throw new ApiClientError({
          status: 409,
          code: 'STALE_VERSION',
          message:
            'Data konflik atau jadwal telah berubah atau terselesaikan sejak optimasi dijalankan. Jalankan optimasi ulang pada versi terbaru.',
        });
      }
    }

    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db, ['LOGAS', 'FACULTY']);
      expireStaleOffers(db);

      const app = db.applications.find((a) => a.id === payload.application_id);
      if (!app) {
        throw new ApiClientError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Pengajuan tidak ditemukan.',
        });
      }
      assertAdminCanAccessApplication(account, app);

      if (app.request_lifecycle !== 'ACTIVE' || app.booking_status === 'CONFIRMED') {
        throw new ApiClientError({
          status: 409,
          code: 'INVALID_STATE',
          message:
            'Penawaran alternatif hanya dapat dikirim untuk pengajuan aktif yang belum terkonfirmasi.',
        });
      }

      const offerOptions: OfferOption[] = [];
      for (const opt of payload.options) {
        const room = db.rooms.find((r) => r.id === opt.room_id);
        if (!room) {
          throw new ApiClientError({
            status: 404,
            code: 'ROOM_NOT_FOUND',
            message: 'Ruangan opsi alternatif tidak ditemukan.',
          });
        }
        assertRoomWriteScope(db, account, room);

        const validation = validateSlotAndPolicy(db, {
          room_id: room.id,
          start_iso: opt.start_iso,
          end_iso: opt.end_iso,
          participant_count: app.participant_count,
          required_amenities: app.required_amenities,
          applicant_category: app.applicant.category,
          exclude_application_id: app.id,
          skip_lead_time_check: true,
        });

        if (!validation.feasible) {
          throw new ApiClientError({
            status: 409,
            code: 'OPTION_INFEASIBLE',
            message:
              validation.reasons[0] ??
              'Salah satu opsi alternatif tidak lagi memenuhi syarat ketersediaan.',
          });
        }

        const impact = computeRecoveryImpact(
          db,
          app,
          room,
          opt.start_iso,
          opt.end_iso,
        );
        offerOptions.push({
          id: generateId('opt'),
          room_id: impact.after.room_id,
          room_name: impact.after.room_name,
          building_id: impact.after.building_id,
          building_name: impact.after.building_name,
          owner_unit_id: impact.after.owner_unit_id,
          owner_unit_name: impact.after.owner_unit_name,
          facility_type: impact.after.facility_type,
          start_iso: opt.start_iso,
          end_iso: opt.end_iso,
          approval_impact: impact.approval_impact,
          document_impacts: impact.document_impacts.map((d) => ({
            document_id: d.document_id,
            filename: d.filename,
            kind: d.kind,
            impact: d.impact,
            note: d.note,
          })),
          summary_note: opt.summary_note?.trim() || undefined,
        });
      }

      // Invalidate any prior open offers for this application before creating the new one
      invalidateOpenOffersForApplication(db, app.id);

      const now = new Date().toISOString();
      const expiryHours = Math.max(
        1,
        payload.expires_in_hours ?? db.globalConfig.default_offer_expiry_hours,
      );
      const expiresAt =
        payload.expires_at !== undefined
          ? payload.expires_at
          : new Date(Date.now() + expiryHours * 60 * 60 * 1000).toISOString();
      const offer: AlternativeOffer = {
        id: generateId('off'),
        application_id: app.id,
        application_ref: app.reference,
        created_by_label: account.full_name,
        created_by_role: account.role,
        status: 'OPEN',
        options: offerOptions,
        note_public: payload.note_public?.trim() || undefined,
        expires_at: expiresAt,
        version: 1,
        created_at: now,
        updated_at: now,
      };

      db.offers.unshift(offer);

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'ALTERNATIVE_OFFER_CREATED',
        entity_type: 'OFFER',
        entity_ref: offer.id,
        unit_id: app.owner_unit_id,
        unit_name: app.owner_unit_name,
        outcome: 'SUCCESS',
        reason: offer.note_public,
        redacted_diff: {
          application_ref: { after: app.reference },
          option_count: { after: offerOptions.length },
        },
      });

      return {
        data: offer,
        version: offer.version,
        allowed_actions: [],
      };
    });
  },

  async listHistory(params?: {
    search?: string;
    building_id?: string;
    unit_id?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<AdminHistoryEntry>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db, ['DITMAWA', 'LOGAS', 'FACULTY']);

    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params?.page_size ?? 20));
    const searchNorm = (params?.search ?? '').trim().toLowerCase();

    const entries: AdminHistoryEntry[] = [];

    // 1. Authorized decided or closed applications currently in scope
    for (const app of db.applications) {
      if (!canAdminAccessApplication(account, app)) continue;
      const hasDecision = (app.decisions ?? []).length > 0;
      if (
        !hasDecision &&
        app.request_lifecycle !== 'CLOSED' &&
        app.booking_status !== 'CONFIRMED'
      ) {
        continue;
      }
      if (params?.building_id && app.building_id !== params.building_id) {
        continue;
      }
      if (params?.unit_id && app.owner_unit_id !== params.unit_id) continue;

      entries.push({
        id: `hist_${app.id}`,
        application_id: app.id,
        application_ref: app.reference,
        event_name: app.event_name,
        room_name: app.room_name,
        building_name: app.building_name,
        start_iso: app.start_iso,
        end_iso: app.end_iso,
        letter_status: app.letter_status,
        booking_status: app.booking_status,
        request_lifecycle: app.request_lifecycle,
        is_redacted_exposure: false,
        summary:
          app.latest_public_reason ||
          app.decisions?.[0]?.reason_public ||
          'Riwayat keputusan operasional.',
        timestamp: app.updated_at,
      });
    }

    // 2. Redacted historical records for applications rerouted away to another unit/building.
    // Enforce LOGAS pre-stage-2 isolation: LOGAS only sees exposures that were actually submitted to building.
    for (const exp of db.historicalUnitExposures) {
      const inScope =
        (account.role === 'LOGAS' &&
          exp.was_submitted_to_building &&
          account.assignment.building_ids.includes(exp.building_id)) ||
        (account.role === 'FACULTY' &&
          account.assignment.unit_ids.includes(exp.unit_id)) ||
        (account.role === 'DITMAWA' && exp.unit_id === 'unit-logas');

      if (!inScope) continue;
      if (params?.building_id && exp.building_id !== params.building_id) {
        continue;
      }
      if (params?.unit_id && exp.unit_id !== params.unit_id) continue;

      entries.push({
        id: exp.id,
        application_id: exp.application_id,
        application_ref: exp.application_ref,
        event_name: 'Riwayat Teredaksi (Dipindahkan ke Unit Lain)',
        room_name: exp.room_name,
        building_name: '',
        start_iso: exp.start_iso,
        end_iso: exp.end_iso,
        is_redacted_exposure: true,
        summary: exp.summary_redacted,
        timestamp: exp.recorded_at,
      });
    }

    const filtered = entries
      .filter((e) => {
        if (!searchNorm) return true;
        return `${e.application_ref} ${e.event_name} ${e.room_name} ${e.summary}`
          .toLowerCase()
          .includes(searchNorm);
      })
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      page,
      page_size: pageSize,
      total,
    };
  },
};
