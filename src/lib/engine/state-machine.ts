// Authoritative state machine, concurrency control (expected_version 409),
// idempotency deduplication, conflict recalculation, and role/scope guards.
// PRD Ref: §2.2, §3 (B02–B10), §4.1–§4.3, §5 (BR01–BR18); Design Ref: §5.2

import type {
  AdminAccount,
  AllowedAction,
  Application,
  ApplicationDocument,
  ApplicationRevision,
  CalendarEntry,
  ConflictGroup,
  DecisionRecord,
  FlexibilityPreference,
} from '@/types/domain';
import type { AlurRuangDb } from './db';
import { ApiClientError, generateId } from '@/lib/api/client';
import {
  extractWibDateAndTime,
  intervalsOverlap,
  isPastEndTime,
} from '@/lib/ui/date-time';
import { appendAuditLog } from './audit';
import {
  findActivePendingOverlaps,
  findFixedOverlaps,
  getEffectiveRoomPolicy,
  isActivePendingDemand,
  validateSlotAndPolicy,
} from './availability';

export function assertExpectedVersion(
  currentVersion: number,
  expectedVersion: number,
  entityLabel = 'data',
): void {
  if (currentVersion !== expectedVersion) {
    throw new ApiClientError({
      status: 409,
      code: 'STALE_VERSION',
      message: `Versi ${entityLabel} telah berubah sejak terakhir kali dimuat. Muat ulang data terbaru sebelum melanjutkan.`,
      details: {
        current_version: currentVersion,
        expected_version: expectedVersion,
      },
    });
  }
}

export function checkIdempotency(
  db: AlurRuangDb,
  scope: string,
  key?: string,
): string | null {
  if (!key || !key.trim()) return null;
  const hit = db.idempotencyRecords.find(
    (r) => r.scope === scope && r.key === key.trim(),
  );
  return hit ? hit.result_id : null;
}

export function recordIdempotency(
  db: AlurRuangDb,
  scope: string,
  key: string | undefined,
  resultId: string,
): void {
  if (!key || !key.trim()) return;
  if (
    db.idempotencyRecords.some((r) => r.scope === scope && r.key === key.trim())
  ) {
    return;
  }
  db.idempotencyRecords.push({
    key: key.trim(),
    scope,
    result_id: resultId,
    created_at: new Date().toISOString(),
  });
}

/**
 * Strict row-level authorization check for operational admin access to an application.
 * Enforces:
 * - SUPER_ADMIN: forbidden (403)
 * - DITMAWA: PUBLIC applications only
 * - LOGAS: PUBLIC applications in assigned buildings ONLY AFTER stage-2 submission (booking_status !== 'NOT_SUBMITTED')
 * - FACULTY: FACULTY applications owned by assigned unit_ids only
 */
export function canAdminAccessApplication(
  account: AdminAccount,
  app: Application,
): boolean {
  if (!account.is_active) return false;
  switch (account.role) {
    case 'SUPER_ADMIN':
      return false;
    case 'DITMAWA':
      return app.facility_type === 'PUBLIC';
    case 'LOGAS':
      return (
        app.facility_type === 'PUBLIC' &&
        account.assignment.building_ids.includes(app.building_id) &&
        app.booking_status !== 'NOT_SUBMITTED'
      );
    case 'FACULTY':
      return (
        app.facility_type === 'FACULTY' &&
        account.assignment.unit_ids.includes(app.owner_unit_id)
      );
  }
}

export function canAdminAccessDocument(
  account: AdminAccount,
  app: Application,
): boolean {
  return canAdminAccessApplication(account, app);
}

export function assertAdminCanAccessApplication(
  account: AdminAccount,
  app: Application,
): void {
  if (!canAdminAccessApplication(account, app)) {
    throw new ApiClientError({
      status: 403,
      code: 'FORBIDDEN_SCOPE',
      message:
        'Anda tidak memiliki kewenangan pada unit, gedung, atau tahap pengajuan ini.',
    });
  }
}

export function expireStaleOffers(db: AlurRuangDb, nowIso?: string): void {
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  for (const offer of db.offers) {
    if (offer.status === 'OPEN' && Date.parse(offer.expires_at) <= nowMs) {
      offer.status = 'EXPIRED';
      offer.version += 1;
      offer.updated_at = new Date(nowMs).toISOString();
    }
  }
}

export function invalidateOpenOffersForApplication(
  db: AlurRuangDb,
  applicationId: string,
  excludeOfferId?: string,
): void {
  const now = new Date().toISOString();
  for (const offer of db.offers) {
    if (
      offer.application_id === applicationId &&
      offer.status === 'OPEN' &&
      offer.id !== excludeOfferId
    ) {
      offer.status = 'INVALIDATED';
      offer.version += 1;
      offer.updated_at = now;
    }
  }
}

/**
 * Computes allowed actions for an application given the viewer context.
 */
export function computeAllowedActions(
  db: AlurRuangDb,
  app: Application,
  viewer: { kind: 'GUEST' } | { kind: 'ADMIN'; account: AdminAccount },
  nowIso?: string,
): AllowedAction[] {
  const actions: AllowedAction[] = [];
  const pastEnd = isPastEndTime(app.end_iso, nowIso);
  const started = isPastEndTime(app.start_iso, nowIso);
  const active = app.request_lifecycle === 'ACTIVE';

  if (viewer.kind === 'GUEST') {
    actions.push('VIEW_PROOF');
    if (!active) return actions;

    const hasOpenOffer = db.offers.some(
      (o) =>
        o.application_id === app.id &&
        o.status === 'OPEN' &&
        Date.parse(o.expires_at) > (nowIso ? Date.parse(nowIso) : Date.now()),
    );
    if (hasOpenOffer) {
      actions.push('VIEW_OFFERS');
    }

    if (app.booking_status === 'CONFIRMED') {
      if (
        !pastEnd &&
        !started &&
        app.cancellation_status !== 'REQUESTED' &&
        app.cancellation_status !== 'APPROVED'
      ) {
        actions.push('REQUEST_CANCELLATION');
      }
      return actions;
    }

    // Not confirmed yet
    if (!pastEnd) {
      actions.push('CANCEL_APPLICATION');

      if (
        app.letter_status === 'REVISION_REQUIRED' ||
        app.booking_status === 'REVISION_REQUIRED'
      ) {
        actions.push('REVISE_APPLICATION');
      }

      if (
        app.approval_route === 'PUBLIC_TWO_STAGE' &&
        app.letter_status === 'APPROVED' &&
        app.booking_status === 'NOT_SUBMITTED'
      ) {
        actions.push('SUBMIT_TO_BUILDING');
      }

      if (app.conflict_state !== 'NONE' || hasOpenOffer) {
        actions.push('RECOVER_APPLICATION');
      }
    }

    return actions;
  }

  // ADMIN viewer
  const { account } = viewer;
  if (!canAdminAccessApplication(account, app)) return [];
  if (!active) return [];

  if (account.role === 'DITMAWA') {
    if (app.letter_status === 'PENDING_REVIEW' && !pastEnd) {
      if (app.conflict_state !== 'SLOT_UNAVAILABLE') {
        actions.push('APPROVE_LETTER');
      }
      actions.push('REQUEST_LETTER_REVISION', 'REJECT_LETTER');
    }
    if (app.booking_status === 'NOT_SUBMITTED') {
      actions.push('REISSUE_GUEST_ACCESS');
    }
    return actions;
  }

  if (account.role === 'LOGAS') {
    if (
      app.letter_status === 'APPROVED' &&
      app.booking_status === 'PENDING' &&
      !pastEnd
    ) {
      if (app.conflict_state !== 'SLOT_UNAVAILABLE') {
        actions.push('CONFIRM_BOOKING');
      }
      actions.push('REQUEST_BOOKING_REVISION', 'REJECT_BOOKING');
    }
    if (app.booking_status === 'CONFIRMED' && !pastEnd) {
      if (app.cancellation_status === 'REQUESTED') {
        actions.push('APPROVE_CANCELLATION', 'DENY_CANCELLATION');
      } else {
        actions.push('CANCEL_OPERATIONAL');
      }
    }
    if (app.booking_status !== 'NOT_SUBMITTED') {
      actions.push('REISSUE_GUEST_ACCESS');
    }
    if (
      app.booking_status === 'PENDING' ||
      app.booking_status === 'REVISION_REQUIRED'
    ) {
      actions.push('CREATE_OFFER', 'RUN_OPTIMIZER');
    }
    return actions;
  }

  if (account.role === 'FACULTY') {
    if (
      app.letter_status === 'PENDING_REVIEW' &&
      app.booking_status === 'PENDING' &&
      !pastEnd
    ) {
      if (app.conflict_state !== 'SLOT_UNAVAILABLE') {
        actions.push('APPROVE_FACULTY_ATOMIC');
      }
      actions.push('REQUEST_FACULTY_REVISION', 'REJECT_FACULTY');
    }
    if (app.booking_status === 'CONFIRMED' && !pastEnd) {
      if (app.cancellation_status === 'REQUESTED') {
        actions.push('APPROVE_CANCELLATION', 'DENY_CANCELLATION');
      } else {
        actions.push('CANCEL_OPERATIONAL');
      }
    }
    actions.push('REISSUE_GUEST_ACCESS');
    if (
      app.booking_status === 'PENDING' ||
      app.booking_status === 'REVISION_REQUIRED'
    ) {
      actions.push('CREATE_OFFER', 'RUN_OPTIMIZER');
    }
    return actions;
  }

  return [];
}

/**
 * Recomputes `conflict_state` for every application and rebuilds `ConflictGroup[]`
 * with deterministic IDs and version tracking for optimizer staleness detection.
 */
export function recalculateConflicts(db: AlurRuangDb, nowIso?: string): void {
  expireStaleOffers(db, nowIso);
  const now = nowIso ?? new Date().toISOString();

  // 1. Recompute conflict_state per application
  for (const app of db.applications) {
    if (!isActivePendingDemand(app, now)) {
      app.conflict_state = 'NONE';
      continue;
    }

    const fixed = findFixedOverlaps(db, app.room_id, app.start_iso, app.end_iso, {
      excludeApplicationId: app.id,
    });
    if (fixed.length > 0) {
      app.conflict_state = 'SLOT_UNAVAILABLE';
      continue;
    }

    const pending = findActivePendingOverlaps(
      db,
      app.room_id,
      app.start_iso,
      app.end_iso,
      app.id,
      now,
    );
    app.conflict_state = pending.length > 0 ? 'POTENTIAL' : 'NONE';
  }

  // 2. Build connected conflict groups per (room_id, WIB date) for conflicting pending apps
  const prevGroupMap = new Map<string, { group: ConflictGroup; sig: string }>();
  for (const prev of db.conflictGroups) {
    const sig = buildGroupSignature(prev);
    prevGroupMap.set(prev.id, { group: prev, sig });
  }

  const roomMap = new Map(db.rooms.map((r) => [r.id, r]));
  const buildingMap = new Map(db.buildings.map((b) => [b.id, b]));

  const conflictingByRoomDay = new Map<string, Application[]>();
  for (const app of db.applications) {
    if (!isActivePendingDemand(app, now)) continue;
    if (app.conflict_state === 'NONE') continue;
    const parts = extractWibDateAndTime(app.start_iso);
    const dayKey = parts?.date ?? app.start_iso.slice(0, 10);
    const key = `${app.room_id}__${dayKey}`;
    const list = conflictingByRoomDay.get(key) ?? [];
    list.push(app);
    conflictingByRoomDay.set(key, list);
  }

  const nextGroups: ConflictGroup[] = [];

  for (const [key, apps] of conflictingByRoomDay.entries()) {
    const first = apps[0];
    if (!first) continue;
    const room = roomMap.get(first.room_id);
    if (!room) continue;
    const building = buildingMap.get(room.building_id);
    const policy = getEffectiveRoomPolicy(db, room.id);

    const dayYmd = key.split('__')[1] ?? first.start_iso.slice(0, 10);
    const groupId = `cg_${room.id}_${dayYmd}`;

    const minStartMs = Math.min(...apps.map((a) => Date.parse(a.start_iso)));
    const maxEndMs = Math.max(...apps.map((a) => Date.parse(a.end_iso)));
    const windowStartIso =
      apps.find((a) => Date.parse(a.start_iso) === minStartMs)?.start_iso ??
      first.start_iso;
    const windowEndIso =
      apps.find((a) => Date.parse(a.end_iso) === maxEndMs)?.end_iso ??
      first.end_iso;

    // Collect fixed occupancy overlapping the day on this room so any new block on the same day
    // increments group version and invalidates stale optimization runs cleanly.
    const fixedOnDay = db.calendarEntries.filter((entry) => {
      if (entry.room_id !== room.id) return false;
      if (entry.status !== 'CONFIRMED' && entry.status !== 'ACTIVE_BLOCK') {
        return false;
      }
      const entryDate = extractWibDateAndTime(entry.start_iso)?.date;
      return (
        entryDate === dayYmd ||
        intervalsOverlap(
          windowStartIso,
          windowEndIso,
          entry.start_iso,
          entry.end_iso,
          policy.buffer_minutes,
        )
      );
    });

    const fixedOverlappingWindow = fixedOnDay.filter((entry) =>
      intervalsOverlap(
        windowStartIso,
        windowEndIso,
        entry.start_iso,
        entry.end_iso,
        policy.buffer_minutes,
      ),
    );

    const hasSlotUnavailable =
      apps.some((a) => a.conflict_state === 'SLOT_UNAVAILABLE') ||
      fixedOverlappingWindow.length > 0;

    // Separate actionable vs pre-submit aggregate count for PUBLIC rooms (LOGAS isolation!)
    const actionableApps =
      room.facility_type === 'PUBLIC'
        ? apps.filter(
            (a) =>
              a.letter_status === 'APPROVED' &&
              (a.booking_status === 'PENDING' ||
                a.booking_status === 'REVISION_REQUIRED'),
          )
        : apps;

    const preSubmitCount =
      room.facility_type === 'PUBLIC'
        ? apps.filter((a) => a.booking_status === 'NOT_SUBMITTED').length
        : 0;

    const candidateGroup: ConflictGroup = {
      id: groupId,
      room_id: room.id,
      room_name: room.name,
      building_id: room.building_id,
      building_name: building?.name ?? room.building_name ?? '',
      owner_unit_id: room.owner_unit_id,
      facility_type: room.facility_type,
      window_start_iso: windowStartIso,
      window_end_iso: windowEndIso,
      conflict_state: hasSlotUnavailable ? 'SLOT_UNAVAILABLE' : 'POTENTIAL',
      total_pending_count: apps.length,
      actionable_count: actionableApps.length,
      pre_submit_aggregate_count: preSubmitCount,
      fixed_occupancy: fixedOnDay,
      accessible_request_ids: actionableApps.map((a) => a.id).sort(),
      version: 1,
      updated_at: now,
    };

    const prevEntry = prevGroupMap.get(groupId);
    if (prevEntry) {
      const nextSig = buildGroupSignature(candidateGroup);
      if (nextSig === prevEntry.sig) {
        candidateGroup.version = prevEntry.group.version;
        candidateGroup.updated_at = prevEntry.group.updated_at;
      } else {
        candidateGroup.version = prevEntry.group.version + 1;
        candidateGroup.updated_at = now;
      }
    }

    nextGroups.push(candidateGroup);
  }

  db.conflictGroups = nextGroups;

  // Mark any succeeded/no-solution optimization jobs whose conflict group was
  // resolved/removed or whose input_version changed as STALE.
  const groupVersionMap = new Map(
    db.conflictGroups.map((g) => [g.id, g.version]),
  );
  for (const job of db.optimizationJobs) {
    if (job.status === 'SUCCEEDED' || job.status === 'NO_SOLUTION') {
      const liveVer = groupVersionMap.get(job.conflict_group_id);
      if (liveVer === undefined || liveVer !== job.input_version) {
        job.status = 'STALE';
      }
    }
  }
}

function buildGroupSignature(group: ConflictGroup): string {
  const fixedSig = group.fixed_occupancy
    .map((f) => `${f.id}:${f.start_iso}:${f.end_iso}:${f.status}:${f.version}`)
    .sort()
    .join(',');
  return [
    group.conflict_state,
    group.window_start_iso,
    group.window_end_iso,
    group.total_pending_count,
    group.actionable_count,
    group.pre_submit_aggregate_count,
    group.accessible_request_ids.join(','),
    fixedSig,
  ].join('|');
}

export interface DecidePayload {
  action:
    | 'APPROVE'
    | 'CONFIRM'
    | 'APPROVE_ATOMIC'
    | 'REQUEST_REVISION'
    | 'REJECT'
    | 'APPROVE_CANCELLATION'
    | 'DENY_CANCELLATION'
    | 'CANCEL_OPERATIONAL';
  expected_version: number;
  reason_public?: string;
  reason_internal?: string;
  requested_revision_fields?: string[];
  checklist_confirmed?: boolean;
  proof_upload_id?: string;
  idempotency_key?: string;
}

export function executeAdminDecision(
  db: AlurRuangDb,
  actor: AdminAccount,
  applicationId: string,
  payload: DecidePayload,
): Application {
  if (actor.role === 'SUPER_ADMIN') {
    throw new ApiClientError({
      status: 403,
      code: 'FORBIDDEN_ROLE',
      message: 'Super Admin tidak berwenang memberikan keputusan surat atau booking operasional.',
    });
  }

  const app = db.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new ApiClientError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Pengajuan tidak ditemukan.',
    });
  }

  assertAdminCanAccessApplication(actor, app);

  // Idempotency replay check for confirm/approve actions
  if (
    payload.idempotency_key &&
    (payload.action === 'CONFIRM' || payload.action === 'APPROVE_ATOMIC')
  ) {
    const prevId = checkIdempotency(
      db,
      `decision:${applicationId}:${payload.action}`,
      payload.idempotency_key,
    );
    if (prevId) {
      return app;
    }
  }

  assertExpectedVersion(app.version, payload.expected_version, 'pengajuan');

  if (app.request_lifecycle !== 'ACTIVE') {
    throw new ApiClientError({
      status: 409,
      code: 'APPLICATION_CLOSED',
      message: 'Pengajuan sudah berstatus ditutup dan tidak dapat diputuskan ulang.',
    });
  }

  const now = new Date().toISOString();
  const pastEnd = isPastEndTime(app.end_iso, now);
  if (pastEnd) {
    throw new ApiClientError({
      status: 409,
      code: 'BOOKING_EXPIRED',
      message: 'Waktu peminjaman telah berakhir sehingga aksi keputusan tidak lagi tersedia.',
    });
  }

  const beforeSnapshot = {
    letter_status: app.letter_status,
    booking_status: app.booking_status,
    cancellation_status: app.cancellation_status,
    request_lifecycle: app.request_lifecycle,
    version: app.version,
  };

  const requirePublicReason = (minLen = 5): string => {
    const r = (payload.reason_public ?? '').trim();
    if (r.length < minLen) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Alasan keputusan untuk pemohon wajib diisi minimal 5 karakter.',
        field_errors: {
          reason_public: 'Alasan keputusan untuk pemohon minimal 5 karakter.',
        },
      });
    }
    return r;
  };

  let decisionStage: DecisionRecord['stage'] = 'LETTER';
  let decisionResult = '';

  // --- DITMAWA ---
  if (actor.role === 'DITMAWA') {
    if (app.approval_route !== 'PUBLIC_TWO_STAGE') {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_SCOPE',
        message: 'Admin Ditmawa hanya meninjau surat fasilitas umum.',
      });
    }
    if (app.letter_status !== 'PENDING_REVIEW') {
      throw new ApiClientError({
        status: 409,
        code: 'INVALID_STATE',
        message: 'Keputusan surat hanya dapat dilakukan saat surat berstatus sedang diperiksa.',
      });
    }
    decisionStage = 'LETTER';

    if (payload.action === 'APPROVE') {
      if (!payload.checklist_confirmed) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Konfirmasikan pemeriksaan kelengkapan administratif sebelum menyetujui surat.',
          field_errors: {
            checklist_confirmed: 'Checklist pemeriksaan administratif wajib dicentang.',
          },
        });
      }
      // B03.5: Do not approve letter when slot is already occupied by confirmed/block/external
      const fixed = findFixedOverlaps(db, app.room_id, app.start_iso, app.end_iso, {
        excludeApplicationId: app.id,
      });
      if (fixed.length > 0) {
        throw new ApiClientError({
          status: 409,
          code: 'SLOT_UNAVAILABLE',
          message:
            'Slot ruangan sudah terisi jadwal tetap. Minta pemohon memperbarui jadwal sebelum surat disetujui.',
        });
      }

      const policy = getEffectiveRoomPolicy(db, app.room_id);
      if (policy.requires_ditmawa_proof_on_acc && !payload.proof_upload_id) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Kebijakan ruangan mensyaratkan unggahan bukti persetujuan surat.',
          field_errors: {
            proof_upload_id: 'Lampiran bukti persetujuan surat wajib diunggah.',
          },
        });
      }

      if (payload.proof_upload_id) {
        const temp = db.tempUploads.find(
          (u) => u.upload_id === payload.proof_upload_id,
        );
        if (temp) {
          const newDoc: ApplicationDocument = {
            id: temp.upload_id,
            application_id: app.id,
            revision_id: app.active_revision_id,
            kind: 'bukti_acc_ditmawa',
            label: 'Bukti Persetujuan Surat Ditmawa',
            filename: temp.filename,
            mime_type: temp.mime_type,
            size_bytes: temp.size_bytes,
            version: 1,
            is_active: true,
            uploaded_at: now,
            uploaded_by_label: actor.full_name,
          };
          app.documents = [...(app.documents ?? []), newDoc];
        }
      }

      app.letter_status = 'APPROVED';
      app.booking_status = 'NOT_SUBMITTED';
      app.letter_approved_revision_id = app.active_revision_id;
      app.requested_revision_fields = [];
      decisionResult = 'APPROVED';
    } else if (payload.action === 'REQUEST_REVISION') {
      const reason = requirePublicReason();
      const fields = payload.requested_revision_fields ?? [];
      if (fields.length === 0) {
        throw new ApiClientError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Pilih minimal satu bagian atau dokumen yang perlu direvisi.',
          field_errors: {
            requested_revision_fields:
              'Pilih minimal satu bagian atau dokumen yang perlu direvisi.',
          },
        });
      }
      app.letter_status = 'REVISION_REQUIRED';
      app.requested_revision_fields = fields;
      app.latest_public_reason = reason;
      decisionResult = 'REVISION_REQUIRED';
    } else if (payload.action === 'REJECT') {
      const reason = requirePublicReason();
      app.letter_status = 'REJECTED';
      app.booking_status = 'NOT_SUBMITTED';
      app.request_lifecycle = 'CLOSED';
      app.latest_public_reason = reason;
      invalidateOpenOffersForApplication(db, app.id);
      decisionResult = 'REJECTED';
    } else {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_ACTION',
        message: 'Aksi tersebut tidak tersedia untuk peran Admin Ditmawa.',
      });
    }
  }

  // --- LOGAS ---
  else if (actor.role === 'LOGAS') {
    if (
      payload.action === 'CONFIRM' ||
      payload.action === 'REQUEST_REVISION' ||
      payload.action === 'REJECT'
    ) {
      if (
        app.letter_status !== 'APPROVED' ||
        app.booking_status !== 'PENDING'
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'INVALID_STATE',
          message:
            'Konfirmasi atau keputusan booking hanya dapat dilakukan untuk pengajuan tahap gedung yang sedang menunggu.',
        });
      }
      decisionStage = 'BOOKING';

      if (payload.action === 'CONFIRM') {
        if (
          app.approval_route === 'PUBLIC_TWO_STAGE' &&
          app.letter_approved_revision_id !== app.active_revision_id
        ) {
          throw new ApiClientError({
            status: 409,
            code: 'REVISION_MISMATCH',
            message:
              'Konfirmasi ditolak: revisi pengajuan aktif berbeda dengan revisi surat yang disahkan DKKA/Ditmawa. Diperlukan peninjauan ulang sebelum konfirmasi slot.',
          });
        }

        if (!payload.checklist_confirmed) {
          throw new ApiClientError({
            status: 422,
            code: 'VALIDATION_ERROR',
            message: 'Konfirmasikan pemeriksaan kelengkapan sebelum mengonfirmasi booking.',
            field_errors: {
              checklist_confirmed: 'Checklist konfirmasi operasional wajib dicentang.',
            },
          });
        }

        const validation = validateSlotAndPolicy(db, {
          room_id: app.room_id,
          start_iso: app.start_iso,
          end_iso: app.end_iso,
          participant_count: app.participant_count,
          required_amenities: app.required_amenities,
          applicant_category: app.applicant.category,
          origin_unit_id: app.applicant.origin_unit_id,
          exclude_application_id: app.id,
          skip_lead_time_check: true,
        });

        if (!validation.feasible) {
          throw new ApiClientError({
            status: 409,
            code: 'SLOT_CONFLICT',
            message:
              validation.reasons[0] ??
              'Slot ruangan sudah tidak tersedia atau tidak memenuhi syarat operasional.',
          });
        }

        app.booking_status = 'CONFIRMED';
        app.confirmed_at = now;
        app.requested_revision_fields = [];
        invalidateOpenOffersForApplication(db, app.id);
        createConfirmedCalendarEntry(db, app, actor);
        recordIdempotency(
          db,
          `decision:${applicationId}:${payload.action}`,
          payload.idempotency_key,
          app.id,
        );
        decisionResult = 'CONFIRMED';
      } else if (payload.action === 'REQUEST_REVISION') {
        const reason = requirePublicReason();
        const fields = payload.requested_revision_fields ?? [];
        if (fields.length === 0) {
          throw new ApiClientError({
            status: 422,
            code: 'VALIDATION_ERROR',
            message: 'Pilih minimal satu bagian atau dokumen yang perlu direvisi.',
            field_errors: {
              requested_revision_fields:
                'Pilih minimal satu bagian atau dokumen yang perlu direvisi.',
            },
          });
        }
        app.booking_status = 'REVISION_REQUIRED';
        app.requested_revision_fields = fields;
        app.latest_public_reason = reason;
        decisionResult = 'REVISION_REQUIRED';
      } else {
        const reason = requirePublicReason();
        app.booking_status = 'REJECTED';
        app.request_lifecycle = 'CLOSED';
        app.latest_public_reason = reason;
        invalidateOpenOffersForApplication(db, app.id);
        decisionResult = 'REJECTED';
      }
    } else if (
      payload.action === 'APPROVE_CANCELLATION' ||
      payload.action === 'DENY_CANCELLATION' ||
      payload.action === 'CANCEL_OPERATIONAL'
    ) {
      handleCancellationDecision(db, app, actor, payload, requirePublicReason);
      decisionStage = 'CANCELLATION';
      decisionResult = payload.action;
    } else {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_ACTION',
        message: 'Aksi tersebut tidak tersedia untuk peran Admin LOGAS/ASUS.',
      });
    }
  }

  // --- FACULTY (1-stage atomic) ---
  else if (actor.role === 'FACULTY') {
    if (
      payload.action === 'APPROVE_ATOMIC' ||
      payload.action === 'REQUEST_REVISION' ||
      payload.action === 'REJECT'
    ) {
      if (
        app.letter_status !== 'PENDING_REVIEW' ||
        app.booking_status !== 'PENDING'
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'INVALID_STATE',
          message:
            'Keputusan fakultas hanya dapat dilakukan saat pengajuan berstatus menunggu pemeriksaan.',
        });
      }
      decisionStage = 'FACULTY_ATOMIC';

      if (payload.action === 'APPROVE_ATOMIC') {
        if (!payload.checklist_confirmed) {
          throw new ApiClientError({
            status: 422,
            code: 'VALIDATION_ERROR',
            message: 'Konfirmasikan pemeriksaan kelengkapan sebelum menyetujui pengajuan.',
            field_errors: {
              checklist_confirmed: 'Checklist pemeriksaan wajib dicentang.',
            },
          });
        }

        // Atomic validation BEFORE mutating either letter_status or booking_status!
        const validation = validateSlotAndPolicy(db, {
          room_id: app.room_id,
          start_iso: app.start_iso,
          end_iso: app.end_iso,
          participant_count: app.participant_count,
          required_amenities: app.required_amenities,
          applicant_category: app.applicant.category,
          origin_unit_id: app.applicant.origin_unit_id,
          exclude_application_id: app.id,
          skip_lead_time_check: true,
        });

        if (!validation.feasible) {
          throw new ApiClientError({
            status: 409,
            code: 'SLOT_CONFLICT',
            message:
              validation.reasons[0] ??
              'Persetujuan dibatalkan karena slot bentrok dengan jadwal tetap. Status surat dan booking tidak berubah.',
          });
        }

        // Single atomic state update
        app.letter_status = 'APPROVED';
        app.booking_status = 'CONFIRMED';
        app.letter_approved_revision_id = app.active_revision_id;
        app.confirmed_at = now;
        app.requested_revision_fields = [];
        invalidateOpenOffersForApplication(db, app.id);
        createConfirmedCalendarEntry(db, app, actor);
        recordIdempotency(
          db,
          `decision:${applicationId}:${payload.action}`,
          payload.idempotency_key,
          app.id,
        );
        decisionResult = 'APPROVED_AND_CONFIRMED';
      } else if (payload.action === 'REQUEST_REVISION') {
        const reason = requirePublicReason();
        const fields = payload.requested_revision_fields ?? [];
        if (fields.length === 0) {
          throw new ApiClientError({
            status: 422,
            code: 'VALIDATION_ERROR',
            message: 'Pilih minimal satu bagian atau dokumen yang perlu direvisi.',
            field_errors: {
              requested_revision_fields:
                'Pilih minimal satu bagian atau dokumen yang perlu direvisi.',
            },
          });
        }
        app.letter_status = 'REVISION_REQUIRED';
        app.booking_status = 'REVISION_REQUIRED';
        app.requested_revision_fields = fields;
        app.latest_public_reason = reason;
        decisionResult = 'REVISION_REQUIRED';
      } else {
        const reason = requirePublicReason();
        app.letter_status = 'REJECTED';
        app.booking_status = 'REJECTED';
        app.request_lifecycle = 'CLOSED';
        app.latest_public_reason = reason;
        invalidateOpenOffersForApplication(db, app.id);
        decisionResult = 'REJECTED';
      }
    } else if (
      payload.action === 'APPROVE_CANCELLATION' ||
      payload.action === 'DENY_CANCELLATION' ||
      payload.action === 'CANCEL_OPERATIONAL'
    ) {
      handleCancellationDecision(db, app, actor, payload, requirePublicReason);
      decisionStage = 'CANCELLATION';
      decisionResult = payload.action;
    } else {
      throw new ApiClientError({
        status: 403,
        code: 'FORBIDDEN_ACTION',
        message: 'Aksi tersebut tidak tersedia untuk peran Admin Fakultas.',
      });
    }
  }

  app.version += 1;
  app.updated_at = now;
  if (payload.reason_public?.trim()) {
    app.latest_public_reason = payload.reason_public.trim();
  }

  const decision: DecisionRecord = {
    id: generateId('dec'),
    application_id: app.id,
    revision_id: app.active_revision_id,
    stage: decisionStage,
    action: payload.action,
    result: decisionResult,
    reason_public:
      payload.reason_public?.trim() || 'Keputusan dicatat oleh petugas berwenang.',
    ...(payload.reason_internal?.trim()
      ? { reason_internal: payload.reason_internal.trim() }
      : {}),
    ...(payload.requested_revision_fields?.length
      ? { requested_revision_fields: payload.requested_revision_fields }
      : {}),
    actor_id: actor.id,
    actor_label: actor.full_name,
    actor_role: actor.role,
    timestamp: now,
  };
  app.decisions = [decision, ...(app.decisions ?? [])];

  recalculateConflicts(db, now);

  appendAuditLog(db, {
    actor_id: actor.id,
    actor_label: actor.full_name,
    actor_role: actor.role,
    action: `APPLICATION_${payload.action}`,
    entity_type: 'APPLICATION',
    entity_ref: app.reference,
    revision_id: app.active_revision_id,
    revision_number: app.active_revision_number,
    unit_id: app.owner_unit_id,
    unit_name: app.owner_unit_name,
    outcome: 'SUCCESS',
    reason: decision.reason_public,
    redacted_diff: {
      letter_status: {
        before: beforeSnapshot.letter_status,
        after: app.letter_status,
      },
      booking_status: {
        before: beforeSnapshot.booking_status,
        after: app.booking_status,
      },
      cancellation_status: {
        before: beforeSnapshot.cancellation_status,
        after: app.cancellation_status,
      },
      request_lifecycle: {
        before: beforeSnapshot.request_lifecycle,
        after: app.request_lifecycle,
      },
      version: { before: beforeSnapshot.version, after: app.version },
    },
  });

  return app;
}

function handleCancellationDecision(
  db: AlurRuangDb,
  app: Application,
  actor: AdminAccount,
  payload: DecidePayload,
  requirePublicReason: (minLen?: number) => string,
): void {
  if (app.booking_status !== 'CONFIRMED') {
    throw new ApiClientError({
      status: 409,
      code: 'INVALID_STATE',
      message: 'Aksi pembatalan ini hanya berlaku untuk booking berstatus terkonfirmasi.',
    });
  }

  const now = new Date().toISOString();
  if (payload.action === 'APPROVE_CANCELLATION') {
    if (app.cancellation_status !== 'REQUESTED') {
      throw new ApiClientError({
        status: 409,
        code: 'INVALID_STATE',
        message: 'Tidak ada permintaan pembatalan aktif pada pengajuan ini.',
      });
    }
    app.cancellation_status = 'APPROVED';
    app.booking_status = 'CANCELLED';
    app.request_lifecycle = 'CLOSED';
    releaseConfirmedCalendarEntry(db, app.id, now);
  } else if (payload.action === 'DENY_CANCELLATION') {
    if (app.cancellation_status !== 'REQUESTED') {
      throw new ApiClientError({
        status: 409,
        code: 'INVALID_STATE',
        message: 'Tidak ada permintaan pembatalan aktif pada pengajuan ini.',
      });
    }
    const reason = requirePublicReason();
    app.cancellation_status = 'DENIED';
    app.latest_public_reason = reason;
  } else if (payload.action === 'CANCEL_OPERATIONAL') {
    const reason = requirePublicReason();
    app.cancellation_status = 'APPROVED';
    app.booking_status = 'CANCELLED';
    app.request_lifecycle = 'CLOSED';
    app.latest_public_reason = reason;
    releaseConfirmedCalendarEntry(db, app.id, now);
  }

  void actor;
}

export function createConfirmedCalendarEntry(
  db: AlurRuangDb,
  app: Application,
  actor: AdminAccount,
): CalendarEntry {
  const now = new Date().toISOString();
  const entry: CalendarEntry = {
    id: generateId('cal'),
    room_id: app.room_id,
    room_name: app.room_name,
    building_id: app.building_id,
    owner_unit_id: app.owner_unit_id,
    source_type: 'REQUEST',
    start_iso: app.start_iso,
    end_iso: app.end_iso,
    status: 'CONFIRMED',
    title_public: 'Terpesan',
    title_internal: `${app.reference} — ${app.event_name}`,
    application_id: app.id,
    application_ref: app.reference,
    created_by_label: actor.full_name,
    version: 1,
    created_at: now,
    updated_at: now,
  };
  db.calendarEntries.push(entry);
  return entry;
}

export function releaseConfirmedCalendarEntry(
  db: AlurRuangDb,
  applicationId: string,
  nowIso: string,
): void {
  for (const entry of db.calendarEntries) {
    if (entry.application_id === applicationId && entry.status === 'CONFIRMED') {
      entry.status = 'CANCELLED';
      entry.version += 1;
      entry.updated_at = nowIso;
    }
  }
}

export function executeGuestSubmitToBuilding(
  db: AlurRuangDb,
  applicationId: string,
  payload: {
    expected_version: number;
    idempotency_key: string;
    additional_upload_ids?: string[];
  },
): Application {
  const app = db.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new ApiClientError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Pengajuan tidak ditemukan.',
    });
  }

  const idemHit = checkIdempotency(
    db,
    `submit_building:${applicationId}`,
    payload.idempotency_key,
  );
  if (idemHit) {
    return app;
  }

  assertExpectedVersion(app.version, payload.expected_version, 'pengajuan');

  if (app.approval_route !== 'PUBLIC_TWO_STAGE') {
    throw new ApiClientError({
      status: 409,
      code: 'NOT_APPLICABLE',
      message: 'Pengajuan fasilitas fakultas tidak memerlukan submit tahap kedua ke gedung.',
    });
  }
  if (app.request_lifecycle !== 'ACTIVE') {
    throw new ApiClientError({
      status: 409,
      code: 'APPLICATION_CLOSED',
      message: 'Pengajuan sudah ditutup dan tidak dapat diteruskan ke gedung.',
    });
  }
  if (
    app.letter_status !== 'APPROVED' ||
    app.letter_approved_revision_id !== app.active_revision_id ||
    app.booking_status !== 'NOT_SUBMITTED'
  ) {
    throw new ApiClientError({
      status: 409,
      code: 'INVALID_STATE',
      message:
        'Pengajuan ke gedung hanya dapat dilakukan setelah surat versi aktif disetujui Ditmawa.',
    });
  }

  const now = new Date().toISOString();
  if (isPastEndTime(app.end_iso, now)) {
    throw new ApiClientError({
      status: 409,
      code: 'BOOKING_EXPIRED',
      message: 'Jadwal kegiatan sudah melewati waktu saat ini.',
    });
  }

  // Revalidate fixed occupancy: if slot already taken, stay NOT_SUBMITTED without resetting letter!
  const fixed = findFixedOverlaps(db, app.room_id, app.start_iso, app.end_iso, {
    excludeApplicationId: app.id,
  });
  if (fixed.length > 0) {
    recalculateConflicts(db, now);
    throw new ApiClientError({
      status: 409,
      code: 'SLOT_CONFLICT',
      message:
        'Slot ruangan telah terisi oleh jadwal tetap sebelum diajukan ke gedung. Silakan pilih alternatif jadwal.',
    });
  }

  if (payload.additional_upload_ids?.length) {
    for (const uploadId of payload.additional_upload_ids) {
      const temp = db.tempUploads.find((u) => u.upload_id === uploadId);
      if (temp) {
        const doc: ApplicationDocument = {
          id: temp.upload_id,
          application_id: app.id,
          revision_id: app.active_revision_id,
          kind: temp.kind,
          label: temp.label,
          filename: temp.filename,
          mime_type: temp.mime_type,
          size_bytes: temp.size_bytes,
          version: 1,
          is_active: true,
          uploaded_at: now,
          uploaded_by_label: app.applicant.full_name,
        };
        app.documents = [...(app.documents ?? []), doc];
      }
    }
  }

  // Validate required stage-2 building documents configured in room policy
  const policy = getEffectiveRoomPolicy(db, app.room_id);
  const requiredStage2Docs = policy.required_documents.filter(
    (d) => d.stage === 'BUILDING_SUBMIT' && d.required,
  );
  const activeKinds = new Set(
    (app.documents ?? []).filter((d) => d.is_active).map((d) => d.kind),
  );
  const missingStage2FieldErrors: Record<string, string> = {};
  for (const reqDoc of requiredStage2Docs) {
    if (!activeKinds.has(reqDoc.kind)) {
      missingStage2FieldErrors[`doc_${reqDoc.kind}`] =
        `Dokumen wajib "${reqDoc.label}" harus diunggah sebelum diajukan ke pengelola gedung.`;
    }
  }
  if (Object.keys(missingStage2FieldErrors).length > 0) {
    const firstMsg = Object.values(missingStage2FieldErrors)[0];
    throw new ApiClientError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message:
        firstMsg ??
        'Lengkapi seluruh dokumen wajib pengelola gedung sebelum melanjutkan.',
      field_errors: missingStage2FieldErrors,
    });
  }

  const prevVersion = app.version;
  app.booking_status = 'PENDING';
  app.submitted_to_building_at = now;
  app.version += 1;
  app.updated_at = now;

  recordIdempotency(
    db,
    `submit_building:${applicationId}`,
    payload.idempotency_key,
    app.id,
  );
  recalculateConflicts(db, now);

  appendAuditLog(db, {
    actor_id: `guest:${app.reference}`,
    actor_label: 'Pemohon Terverifikasi',
    actor_role: 'PUBLIC',
    action: 'APPLICATION_SUBMIT_TO_BUILDING',
    entity_type: 'APPLICATION',
    entity_ref: app.reference,
    revision_id: app.active_revision_id,
    revision_number: app.active_revision_number,
    unit_id: app.owner_unit_id,
    unit_name: app.owner_unit_name,
    outcome: 'SUCCESS',
    redacted_diff: {
      booking_status: { before: 'NOT_SUBMITTED', after: 'PENDING' },
      version: { before: prevVersion, after: app.version },
    },
  });

  return app;
}

export interface GuestRevisePayload {
  expected_version: number;
  event_name?: string;
  event_description?: string;
  participant_count?: number;
  required_amenities?: string[];
  notes?: string;
  room_id?: string;
  start_iso?: string;
  end_iso?: string;
  replacement_upload_ids?: Array<{ kind: string; upload_id: string }>;
  change_summary?: string;
}

export function executeGuestRevision(
  db: AlurRuangDb,
  applicationId: string,
  payload: GuestRevisePayload,
): Application {
  const app = db.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new ApiClientError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Pengajuan tidak ditemukan.',
    });
  }

  assertExpectedVersion(app.version, payload.expected_version, 'pengajuan');

  if (app.request_lifecycle !== 'ACTIVE') {
    throw new ApiClientError({
      status: 409,
      code: 'APPLICATION_CLOSED',
      message: 'Pengajuan yang sudah ditutup tidak dapat direvisi.',
    });
  }
  if (app.booking_status === 'CONFIRMED') {
    throw new ApiClientError({
      status: 409,
      code: 'BOOKING_CONFIRMED',
      message: 'Booking terkonfirmasi tidak dapat direvisi langsung.',
    });
  }
  if (
    app.letter_status !== 'REVISION_REQUIRED' &&
    app.booking_status !== 'REVISION_REQUIRED'
  ) {
    throw new ApiClientError({
      status: 409,
      code: 'INVALID_STATE',
      message: 'Revisi hanya tersedia ketika petugas meminta perbaikan pada pengajuan.',
    });
  }

  const now = new Date().toISOString();
  const nextRoomId = payload.room_id ?? app.room_id;
  const nextStartIso = payload.start_iso ?? app.start_iso;
  const nextEndIso = payload.end_iso ?? app.end_iso;
  const nextEventName = payload.event_name?.trim() || app.event_name;
  const nextDescription =
    payload.event_description?.trim() || app.event_description;
  const nextParticipants = payload.participant_count ?? app.participant_count;
  const nextAmenities = payload.required_amenities ?? app.required_amenities;
  const nextNotes = payload.notes !== undefined ? payload.notes : app.notes;

  const targetRoom = db.rooms.find((r) => r.id === nextRoomId);
  if (!targetRoom) {
    throw new ApiClientError({
      status: 404,
      code: 'ROOM_NOT_FOUND',
      message: 'Ruangan tujuan tidak ditemukan.',
    });
  }
  const targetBuilding = db.buildings.find((b) => b.id === targetRoom.building_id);
  const targetUnit = db.units.find((u) => u.id === targetRoom.owner_unit_id);

  const validation = validateSlotAndPolicy(db, {
    room_id: nextRoomId,
    start_iso: nextStartIso,
    end_iso: nextEndIso,
    participant_count: nextParticipants,
    required_amenities: nextAmenities,
    applicant_category: app.applicant.category,
    origin_unit_id: app.applicant.origin_unit_id,
    exclude_application_id: app.id,
    skip_lead_time_check: true,
  });

  if (!validation.feasible) {
    throw new ApiClientError({
      status: 422,
      code: 'POLICY_VIOLATION',
      message: validation.reasons[0] ?? 'Perubahan pengajuan tidak memenuhi ketentuan ruangan.',
      field_errors: validation.field_errors,
    });
  }

  const coreDocReplaced = (payload.replacement_upload_ids ?? []).some(
    (u) => u.kind === 'surat_permohonan' || u.kind === 'proposal',
  );
  const isMaterialChange =
    nextRoomId !== app.room_id ||
    nextStartIso !== app.start_iso ||
    nextEndIso !== app.end_iso ||
    nextEventName !== app.event_name ||
    coreDocReplaced;

  const newRevNumber = app.active_revision_number + 1;
  const newRevId = generateId('rev');

  const newRevision: ApplicationRevision = {
    id: newRevId,
    application_id: app.id,
    revision_number: newRevNumber,
    room_id: targetRoom.id,
    room_name: targetRoom.name,
    building_id: targetRoom.building_id,
    building_name: targetBuilding?.name ?? targetRoom.building_name ?? '',
    owner_unit_id: targetRoom.owner_unit_id,
    facility_type: targetRoom.facility_type,
    start_iso: nextStartIso,
    end_iso: nextEndIso,
    event_name: nextEventName,
    event_category: app.event_category,
    event_description: nextDescription,
    participant_count: nextParticipants,
    required_amenities: nextAmenities,
    notes: nextNotes,
    flexibility: app.flexibility,
    change_summary: payload.change_summary?.trim() || 'Pengiriman ulang revisi pemohon.',
    created_at: now,
  };

  // Replace uploaded documents as new versions while keeping historical versions intact
  const docs = [...(app.documents ?? [])];
  for (const repl of payload.replacement_upload_ids ?? []) {
    const temp = db.tempUploads.find((u) => u.upload_id === repl.upload_id);
    if (!temp) continue;
    let maxDocVer = 0;
    for (const existing of docs) {
      if (existing.kind === repl.kind) {
        existing.is_active = false;
        if (existing.version > maxDocVer) maxDocVer = existing.version;
      }
    }
    docs.push({
      id: temp.upload_id,
      application_id: app.id,
      revision_id: newRevId,
      kind: repl.kind,
      label: temp.label,
      filename: temp.filename,
      mime_type: temp.mime_type,
      size_bytes: temp.size_bytes,
      version: maxDocVer + 1,
      is_active: true,
      uploaded_at: now,
      uploaded_by_label: app.applicant.full_name,
    });
  }

  const prevLetter = app.letter_status;
  const prevBooking = app.booking_status;
  const prevVersion = app.version;

  if (
    app.owner_unit_id !== targetRoom.owner_unit_id ||
    app.building_id !== targetRoom.building_id
  ) {
    db.historicalUnitExposures.unshift({
      id: generateId('hexp'),
      application_id: app.id,
      application_ref: app.reference,
      unit_id: app.owner_unit_id,
      building_id: app.building_id,
      room_name: app.room_name,
      start_iso: app.start_iso,
      end_iso: app.end_iso,
      was_submitted_to_building: prevBooking !== 'NOT_SUBMITTED',
      summary_redacted:
        'Pengajuan dipindahkan ke unit/fasilitas lain melalui revisi pengajuan. Akses dokumen versi aktif dicabut.',
      recorded_at: now,
    });
  }

  app.room_id = targetRoom.id;
  app.room_name = targetRoom.name;
  app.building_id = targetRoom.building_id;
  app.building_name = targetBuilding?.name ?? targetRoom.building_name ?? '';
  app.owner_unit_id = targetRoom.owner_unit_id;
  app.owner_unit_name = targetUnit?.name ?? targetRoom.owner_unit_name ?? '';
  app.facility_type = targetRoom.facility_type;
  app.approval_route = targetRoom.approval_route;
  app.start_iso = nextStartIso;
  app.end_iso = nextEndIso;
  app.event_name = nextEventName;
  app.event_description = nextDescription;
  app.participant_count = nextParticipants;
  app.required_amenities = nextAmenities;
  app.notes = nextNotes;
  app.active_revision_id = newRevId;
  app.active_revision_number = newRevNumber;
  app.revisions = [...(app.revisions ?? []), newRevision];
  app.documents = docs;
  app.requested_revision_fields = [];

  // Route back to appropriate reviewer according to PRD §4.2 & B07
  if (
    prevLetter === 'REVISION_REQUIRED' ||
    (isMaterialChange && db.globalConfig.material_change_resets_letter)
  ) {
    app.letter_status = 'PENDING_REVIEW';
    app.letter_approved_revision_id = null;
    app.submitted_to_building_at = null;
    app.booking_status =
      app.approval_route === 'PUBLIC_TWO_STAGE' ? 'NOT_SUBMITTED' : 'PENDING';
    invalidateOpenOffersForApplication(db, app.id);
  } else if (prevBooking === 'REVISION_REQUIRED') {
    // Operational-only revision preserving active letter ACC
    app.booking_status = 'PENDING';
  }

  app.version += 1;
  app.updated_at = now;

  recalculateConflicts(db, now);

  appendAuditLog(db, {
    actor_id: `guest:${app.reference}`,
    actor_label: 'Pemohon Terverifikasi',
    actor_role: 'PUBLIC',
    action: 'APPLICATION_REVISED',
    entity_type: 'APPLICATION',
    entity_ref: app.reference,
    revision_id: newRevId,
    revision_number: newRevNumber,
    unit_id: app.owner_unit_id,
    unit_name: app.owner_unit_name,
    outcome: 'SUCCESS',
    reason: newRevision.change_summary,
    redacted_diff: {
      revision_number: { before: newRevNumber - 1, after: newRevNumber },
      letter_status: { before: prevLetter, after: app.letter_status },
      booking_status: { before: prevBooking, after: app.booking_status },
      version: { before: prevVersion, after: app.version },
    },
  });

  return app;
}

export function executeGuestCancellation(
  db: AlurRuangDb,
  applicationId: string,
  payload: { expected_version: number; reason: string },
): Application {
  const app = db.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new ApiClientError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Pengajuan tidak ditemukan.',
    });
  }

  assertExpectedVersion(app.version, payload.expected_version, 'pengajuan');

  const reason = payload.reason.trim();
  if (reason.length < 5) {
    throw new ApiClientError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Alasan pembatalan wajib diisi minimal 5 karakter.',
      field_errors: {
        reason: 'Alasan pembatalan minimal 5 karakter.',
      },
    });
  }

  if (app.request_lifecycle !== 'ACTIVE') {
    throw new ApiClientError({
      status: 409,
      code: 'APPLICATION_CLOSED',
      message: 'Pengajuan sudah berstatus ditutup.',
    });
  }

  const now = new Date().toISOString();
  const prevBooking = app.booking_status;
  const prevCancel = app.cancellation_status;
  const prevVersion = app.version;

  if (app.booking_status === 'CONFIRMED') {
    if (isPastEndTime(app.end_iso, now) || isPastEndTime(app.start_iso, now)) {
      throw new ApiClientError({
        status: 409,
        code: 'CANCELLATION_DISALLOWED_PAST_TIME',
        message:
          'Booking yang sudah berlangsung atau telah berakhir tidak dapat diajukan pembatalannya.',
      });
    }
    if (app.cancellation_status === 'REQUESTED') {
      throw new ApiClientError({
        status: 409,
        code: 'CANCELLATION_ALREADY_REQUESTED',
        message: 'Permintaan pembatalan sudah diajukan dan sedang menunggu keputusan pengelola.',
      });
    }
    // Slot stays CONFIRMED and locked until facility manager approves!
    app.cancellation_status = 'REQUESTED';
    app.latest_public_reason = reason;
  } else {
    // Pre-confirmed: direct cancellation
    app.booking_status = 'CANCELLED';
    app.cancellation_status = 'APPROVED';
    app.request_lifecycle = 'CLOSED';
    app.latest_public_reason = reason;
    invalidateOpenOffersForApplication(db, app.id);
  }

  app.version += 1;
  app.updated_at = now;

  const decision: DecisionRecord = {
    id: generateId('dec'),
    application_id: app.id,
    revision_id: app.active_revision_id,
    stage: 'CANCELLATION',
    action:
      prevBooking === 'CONFIRMED'
        ? 'GUEST_REQUEST_CANCELLATION'
        : 'GUEST_CANCEL_DIRECT',
    result:
      prevBooking === 'CONFIRMED' ? 'CANCELLATION_REQUESTED' : 'CANCELLED',
    reason_public: reason,
    actor_label: app.applicant.full_name,
    actor_role: 'PUBLIC',
    timestamp: now,
  };
  app.decisions = [decision, ...(app.decisions ?? [])];

  recalculateConflicts(db, now);

  appendAuditLog(db, {
    actor_id: `guest:${app.reference}`,
    actor_label: 'Pemohon Terverifikasi',
    actor_role: 'PUBLIC',
    action:
      prevBooking === 'CONFIRMED'
        ? 'BOOKING_CANCELLATION_REQUESTED'
        : 'APPLICATION_CANCELLED',
    entity_type: 'APPLICATION',
    entity_ref: app.reference,
    revision_id: app.active_revision_id,
    revision_number: app.active_revision_number,
    unit_id: app.owner_unit_id,
    unit_name: app.owner_unit_name,
    outcome: 'SUCCESS',
    reason,
    redacted_diff: {
      booking_status: { before: prevBooking, after: app.booking_status },
      cancellation_status: { before: prevCancel, after: app.cancellation_status },
      request_lifecycle: { before: 'ACTIVE', after: app.request_lifecycle },
      version: { before: prevVersion, after: app.version },
    },
  });

  return app;
}

export function executeGuestUpdateFlexibility(
  db: AlurRuangDb,
  applicationId: string,
  payload: {
    expected_version: number;
    flexibility: FlexibilityPreference;
  },
): Application {
  const app = db.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new ApiClientError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Pengajuan tidak ditemukan.',
    });
  }

  assertExpectedVersion(app.version, payload.expected_version, 'pengajuan');

  if (app.request_lifecycle !== 'ACTIVE') {
    throw new ApiClientError({
      status: 409,
      code: 'APPLICATION_CLOSED',
      message: 'Pengajuan yang sudah ditutup tidak dapat diubah preferensinya.',
    });
  }
  if (app.booking_status === 'CONFIRMED') {
    throw new ApiClientError({
      status: 409,
      code: 'BOOKING_CONFIRMED',
      message: 'Booking terkonfirmasi tidak dapat diubah preferensi fleksibilitasnya.',
    });
  }

  const now = new Date().toISOString();
  if (isPastEndTime(app.end_iso, now)) {
    throw new ApiClientError({
      status: 409,
      code: 'BOOKING_EXPIRED',
      message: 'Jadwal pengajuan telah berakhir.',
    });
  }

  const nextFlex = payload.flexibility;
  if (nextFlex.time_flexible) {
    const earliestMs = nextFlex.earliest_start_iso
      ? Date.parse(nextFlex.earliest_start_iso)
      : Number.NaN;
    const latestMs = nextFlex.latest_end_iso
      ? Date.parse(nextFlex.latest_end_iso)
      : Number.NaN;
    if (
      !Number.isFinite(earliestMs) ||
      !Number.isFinite(latestMs) ||
      earliestMs >= latestMs
    ) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Rentang fleksibilitas waktu harus valid (jam akhir setelah jam awal).',
        field_errors: {
          flexibility_time: 'Rentang fleksibilitas waktu tidak valid.',
        },
      });
    }
  }

  const validCandidateIds = nextFlex.room_flexible
    ? nextFlex.candidate_room_ids.filter((rid) =>
        db.rooms.some((r) => r.id === rid && r.is_active && r.is_bookable),
      )
    : [];

  const sanitizedFlex: FlexibilityPreference = {
    time_flexible: nextFlex.time_flexible,
    earliest_start_iso: nextFlex.time_flexible
      ? (nextFlex.earliest_start_iso ?? null)
      : null,
    latest_end_iso: nextFlex.time_flexible
      ? (nextFlex.latest_end_iso ?? null)
      : null,
    room_flexible: nextFlex.room_flexible,
    candidate_room_ids: validCandidateIds,
  };

  const prevFlex = app.flexibility;
  const prevVersion = app.version;

  app.flexibility = sanitizedFlex;
  app.revisions = (app.revisions ?? []).map((rev) =>
    rev.id === app.active_revision_id
      ? { ...rev, flexibility: sanitizedFlex }
      : rev,
  );
  app.version += 1;
  app.updated_at = now;

  recalculateConflicts(db, now);

  appendAuditLog(db, {
    actor_id: `guest:${app.reference}`,
    actor_label: 'Pemohon Terverifikasi',
    actor_role: 'PUBLIC',
    action: 'APPLICATION_FLEXIBILITY_UPDATED',
    entity_type: 'APPLICATION',
    entity_ref: app.reference,
    revision_id: app.active_revision_id,
    revision_number: app.active_revision_number,
    unit_id: app.owner_unit_id,
    unit_name: app.owner_unit_name,
    outcome: 'SUCCESS',
    reason: 'Pemohon memperbarui preferensi fleksibilitas alternatif jadwal/ruangan.',
    redacted_diff: {
      time_flexible: {
        before: prevFlex.time_flexible,
        after: sanitizedFlex.time_flexible,
      },
      room_flexible: {
        before: prevFlex.room_flexible,
        after: sanitizedFlex.room_flexible,
      },
      version: { before: prevVersion, after: app.version },
    },
  });

  return app;
}
