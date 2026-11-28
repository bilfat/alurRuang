// Authorized short-lived private document access endpoint.
// PRD Ref: M01, P14, BR11, §18.2; Design Ref: §5.2

import { ApiClientError, simulateLatency } from './client';
import { appendAuditLog } from '@/lib/engine/audit';
import {
  resolveActiveAdminFromDb,
  resolveActiveGuestSession,
} from '@/lib/engine/auth';
import {
  issueDocumentAccessGrant,
  type DocumentAccessGrant,
} from '@/lib/engine/blob-store';
import { getDbSnapshot, mutateDb } from '@/lib/engine/db';
import { canAdminAccessDocument } from '@/lib/engine/state-machine';

export const documentsApi = {
  /**
   * Authorizes the caller (active Admin with valid role/scope/stage OR verified Guest owning
   * the application) and returns a short-lived signed-style access token + Blob URL.
   * Strictly enforces:
   * - SUPER_ADMIN: 403
   * - LOGAS before stage-2 submission: 403
   * - LOGAS outside assigned buildings: 403
   * - FACULTY outside assigned faculty units (or after cross-unit reroute away): 403
   * - Unauthenticated callers: 401
   */
  async requestAccess(documentId: string): Promise<DocumentAccessGrant> {
    await simulateLatency(60, 120);

    const db = getDbSnapshot();

    // Locate application & document
    let ownerApp = null;
    let targetDoc = null;
    for (const app of db.applications) {
      const found = (app.documents ?? []).find((d) => d.id === documentId);
      if (found) {
        ownerApp = app;
        targetDoc = found;
        break;
      }
    }

    if (!ownerApp || !targetDoc) {
      throw new ApiClientError({
        status: 404,
        code: 'DOCUMENT_NOT_FOUND',
        message: 'Dokumen tidak ditemukan.',
      });
    }

    // If an admin session is active, authorize strictly as that admin (no fallback to guest session).
    const activeAdmin = resolveActiveAdminFromDb(db);
    let actorId = '';

    if (activeAdmin) {
      if (!canAdminAccessDocument(activeAdmin.account, ownerApp)) {
        mutateDb((draft) => {
          appendAuditLog(draft, {
            actor_id: activeAdmin.account.id,
            actor_label: activeAdmin.account.full_name,
            actor_role: activeAdmin.account.role,
            action: 'DOCUMENT_ACCESS_DENIED',
            entity_type: 'DOCUMENT',
            entity_ref: targetDoc.id,
            unit_id: ownerApp.owner_unit_id,
            unit_name: ownerApp.owner_unit_name,
            outcome: 'DENIED',
            reason: 'Akses dokumen ditolak karena di luar cakupan atau tahap kewenangan.',
          });
        });

        throw new ApiClientError({
          status: 403,
          code: 'FORBIDDEN_DOCUMENT',
          message:
            'Anda tidak memiliki kewenangan untuk mengakses dokumen pada pengajuan ini.',
        });
      }
      actorId = activeAdmin.account.id;
    } else {
      const guestSession = resolveActiveGuestSession(db, ownerApp.id);
      if (!guestSession) {
        throw new ApiClientError({
          status: 401,
          code: 'UNAUTHENTICATED',
          message:
            'Akses dokumen memerlukan sesi petugas berwenang atau kode akses privat pemohon.',
        });
      }
      actorId = `guest:${ownerApp.reference}`;
    }

    return issueDocumentAccessGrant({
      document: targetDoc,
      actorId,
      fallbackLines: [
        `Nomor Referensi: ${ownerApp.reference}`,
        `Kegiatan: ${ownerApp.event_name}`,
        `Fasilitas: ${ownerApp.room_name} (${ownerApp.building_name})`,
        `Unit Pengelola: ${ownerApp.owner_unit_name}`,
      ],
    });
  },
};
