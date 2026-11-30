// Guest single-application API endpoints (private code exchange, detail, revise,
// stage-2 building submit, offers, recovery preview/apply, decline offer, cancel).
// PRD Ref: P09–P14, M05, M11, M12, M19, M21, M29, §18.2; Design Ref: §5.2

import type {
  AlternativeOffer,
  Application,
  DetailResponse,
  FlexibilityPreference,
} from '@/types/domain';
import { ApiClientError, generateId, simulateLatency } from './client';
import { appendAuditLog } from '@/lib/engine/audit';
import {
  assertRateLimitNotExceeded,
  clearGuestSessionStorage,
  hashTokenSync,
  recordRateLimitHit,
  requireActiveGuestSession,
  resetRateLimitBucket,
  resolveActiveGuestSession,
  writeGuestSessionStorage,
  type GuestSessionState,
} from '@/lib/engine/auth';
import { getDbSnapshot, mutateDb } from '@/lib/engine/db';
import {
  computeRecoveryImpact,
  executeApplicationRecovery,
  type ApplyRecoveryPayload,
  type RecoveryPreviewResult,
} from '@/lib/engine/recovery';
import {
  assertExpectedVersion,
  computeAllowedActions,
  executeGuestCancellation,
  executeGuestRevision,
  executeGuestSubmitToBuilding,
  executeGuestUpdateFlexibility,
  expireStaleOffers,
  type GuestRevisePayload,
} from '@/lib/engine/state-machine';

function stripInternalDecisionNotes(app: Application): Application {
  return {
    ...app,
    decisions: (app.decisions ?? []).map((d) => {
      const rest = { ...d };
      delete rest.reason_internal;
      return rest;
    }),
  };
}

export const guestApi = {
  async exchangeAccess(payload: {
    access_code: string;
    application_id?: string;
  }): Promise<{
    application_id: string;
    reference: string;
    expires_at: string;
  }> {
    await simulateLatency();

    const code = payload.access_code.trim();
    if (code.length < 8) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Masukkan kode akses privat yang valid.',
        field_errors: { access_code: 'Kode akses privat tidak valid.' },
      });
    }

    const tokenHash = hashTokenSync(code);

    const snap = getDbSnapshot();
    assertRateLimitNotExceeded(snap, 'guest_access', 8, 60_000);

    const nowMs = Date.now();
    const matchedToken = snap.guestTokens.find(
      (t) =>
        t.token_hash === tokenHash &&
        !t.revoked &&
        Date.parse(t.expires_at) > nowMs &&
        (!payload.application_id ||
          t.application_id === payload.application_id),
    );

    if (!matchedToken) {
      mutateDb((db) => {
        recordRateLimitHit(db, 'guest_access');
      });
      throw new ApiClientError({
        status: 401,
        code: 'INVALID_ACCESS_CODE',
        message:
          'Kode akses privat tidak cocok, sudah dicabut, atau telah kedaluwarsa.',
      });
    }

    const app = snap.applications.find(
      (a) => a.id === matchedToken.application_id,
    );
    if (!app) {
      throw new ApiClientError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Pengajuan terkait tidak ditemukan.',
      });
    }

    const hadPriorFailures = snap.rateLimits.some(
      (b) => b.key === 'guest_access' && b.timestamps.length > 0,
    );
    if (hadPriorFailures) {
      mutateDb((db) => {
        resetRateLimitBucket(db, 'guest_access');
      });
    }

    const exchanged = {
      application_id: app.id,
      reference: app.reference,
      generation: matchedToken.generation,
      expires_at: matchedToken.expires_at,
    };

    writeGuestSessionStorage({
      session_id: generateId('gsess'),
      application_id: exchanged.application_id,
      generation: exchanged.generation,
      expires_at: exchanged.expires_at,
    });

    return {
      application_id: exchanged.application_id,
      reference: exchanged.reference,
      expires_at: exchanged.expires_at,
    };
  },

  getSession(expectedApplicationId?: string): GuestSessionState | null {
    const db = getDbSnapshot();
    return resolveActiveGuestSession(db, expectedApplicationId);
  },

  clearSession(): void {
    clearGuestSessionStorage();
  },

  async getApplication(
    applicationId?: string,
  ): Promise<DetailResponse<Application>> {
    await simulateLatency();
    const db = getDbSnapshot();
    const session = requireActiveGuestSession(db, applicationId);
    const app = db.applications.find((a) => a.id === session.application_id);
    if (!app) {
      throw new ApiClientError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Pengajuan tidak ditemukan.',
      });
    }

    const allowed_actions = computeAllowedActions(db, app, { kind: 'GUEST' });
    const sanitized = stripInternalDecisionNotes({
      ...app,
      allowed_actions,
    });

    return {
      data: sanitized,
      version: app.version,
      allowed_actions,
    };
  },

  async reviseApplication(
    payload: GuestRevisePayload,
  ): Promise<DetailResponse<Application>> {
    await simulateLatency();
    const updated = mutateDb((db) => {
      const session = requireActiveGuestSession(db);
      const app = executeGuestRevision(db, session.application_id, payload);
      const allowed_actions = computeAllowedActions(db, app, { kind: 'GUEST' });
      return {
        data: stripInternalDecisionNotes({ ...app, allowed_actions }),
        version: app.version,
        allowed_actions,
      };
    });
    return updated;
  },

  async submitToBuilding(payload: {
    expected_version: number;
    idempotency_key: string;
    additional_upload_ids?: string[];
  }): Promise<DetailResponse<Application>> {
    await simulateLatency();
    return mutateDb((db) => {
      const session = requireActiveGuestSession(db);
      const app = executeGuestSubmitToBuilding(
        db,
        session.application_id,
        payload,
      );
      const allowed_actions = computeAllowedActions(db, app, { kind: 'GUEST' });
      return {
        data: stripInternalDecisionNotes({ ...app, allowed_actions }),
        version: app.version,
        allowed_actions,
      };
    });
  },

  async listOffers(): Promise<AlternativeOffer[]> {
    await simulateLatency();
    let db = getDbSnapshot();
    const session = requireActiveGuestSession(db);
    const nowMs = Date.now();

    const hasExpiringOffer = db.offers.some(
      (o) =>
        o.application_id === session.application_id &&
        o.status === 'OPEN' &&
        Date.parse(o.expires_at) <= nowMs,
    );

    if (hasExpiringOffer) {
      mutateDb((draft) => {
        expireStaleOffers(draft);
      });
      db = getDbSnapshot();
    }

    return db.offers
      .filter((o) => o.application_id === session.application_id)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  },

  async previewRecovery(payload: {
    target_room_id: string;
    target_start_iso: string;
    target_end_iso: string;
    offer_id?: string;
    option_id?: string;
  }): Promise<RecoveryPreviewResult> {
    await simulateLatency();
    const db = getDbSnapshot();
    const session = requireActiveGuestSession(db);
    const app = db.applications.find((a) => a.id === session.application_id);
    if (!app) {
      throw new ApiClientError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Pengajuan tidak ditemukan.',
      });
    }
    const targetRoom = db.rooms.find((r) => r.id === payload.target_room_id);
    if (!targetRoom) {
      throw new ApiClientError({
        status: 404,
        code: 'ROOM_NOT_FOUND',
        message: 'Ruangan tujuan tidak ditemukan.',
      });
    }

    return computeRecoveryImpact(
      db,
      app,
      targetRoom,
      payload.target_start_iso,
      payload.target_end_iso,
    );
  },

  async applyRecovery(
    payload: ApplyRecoveryPayload,
  ): Promise<DetailResponse<Application>> {
    await simulateLatency();
    return mutateDb((db) => {
      const session = requireActiveGuestSession(db);
      const app = executeApplicationRecovery(
        db,
        session.application_id,
        payload,
      );
      const allowed_actions = computeAllowedActions(db, app, { kind: 'GUEST' });
      return {
        data: stripInternalDecisionNotes({ ...app, allowed_actions }),
        version: app.version,
        allowed_actions,
      };
    });
  },

  async declineOffer(payload: {
    offer_id: string;
    expected_version: number;
    reason?: string;
  }): Promise<DetailResponse<AlternativeOffer>> {
    await simulateLatency();
    return mutateDb((db) => {
      const session = requireActiveGuestSession(db);
      expireStaleOffers(db);
      const offer = db.offers.find(
        (o) =>
          o.id === payload.offer_id &&
          o.application_id === session.application_id,
      );
      if (!offer) {
        throw new ApiClientError({
          status: 404,
          code: 'OFFER_NOT_FOUND',
          message: 'Penawaran alternatif tidak ditemukan.',
        });
      }
      assertExpectedVersion(offer.version, payload.expected_version, 'penawaran');
      if (offer.status !== 'OPEN') {
        throw new ApiClientError({
          status: 409,
          code: 'OFFER_NOT_OPEN',
          message: 'Penawaran alternatif sudah tidak aktif.',
        });
      }

      const now = new Date().toISOString();
      offer.status = 'DECLINED';
      offer.version += 1;
      offer.updated_at = now;

      appendAuditLog(db, {
        actor_id: `guest:${offer.application_ref}`,
        actor_label: 'Pemohon Terverifikasi',
        actor_role: 'PUBLIC',
        action: 'OFFER_DECLINED',
        entity_type: 'OFFER',
        entity_ref: offer.id,
        outcome: 'SUCCESS',
        reason: payload.reason?.trim() || 'Pemohon menolak penawaran alternatif.',
        redacted_diff: {
          status: { before: 'OPEN', after: 'DECLINED' },
        },
      });

      return {
        data: offer,
        version: offer.version,
        allowed_actions: [],
      };
    });
  },

  async updateFlexibility(payload: {
    expected_version: number;
    flexibility: FlexibilityPreference;
  }): Promise<DetailResponse<Application>> {
    await simulateLatency();
    return mutateDb((db) => {
      const session = requireActiveGuestSession(db);
      const app = executeGuestUpdateFlexibility(
        db,
        session.application_id,
        payload,
      );
      const allowed_actions = computeAllowedActions(db, app, { kind: 'GUEST' });
      return {
        data: stripInternalDecisionNotes({ ...app, allowed_actions }),
        version: app.version,
        allowed_actions,
      };
    });
  },

  async cancelApplication(payload: {
    expected_version: number;
    reason: string;
  }): Promise<DetailResponse<Application>> {
    await simulateLatency();
    return mutateDb((db) => {
      const session = requireActiveGuestSession(db);
      const app = executeGuestCancellation(db, session.application_id, payload);
      const allowed_actions = computeAllowedActions(db, app, { kind: 'GUEST' });
      return {
        data: stripInternalDecisionNotes({ ...app, allowed_actions }),
        version: app.version,
        allowed_actions,
      };
    });
  },
};
