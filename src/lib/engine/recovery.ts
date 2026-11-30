// Application recovery impact analyzer and cross-unit rerouting engine.
// PRD Ref: B08, P12, P13, M19, §17; Design Ref: §5.2

import type {
  Application,
  ApplicationDocument,
  ApplicationRevision,
  ApprovalImpactKind,
  DecisionRecord,
  DocumentImpactKind,
  FacilityType,
  Room,
} from '@/types/domain';
import type { AlurRuangDb } from './db';
import { ApiClientError, generateId } from '@/lib/api/client';
import { isPastEndTime } from '@/lib/ui/date-time';
import { appendAuditLog } from './audit';
import { getEffectiveRoomPolicy, validateSlotAndPolicy } from './availability';
import {
  assertExpectedVersion,
  expireStaleOffers,
  invalidateOpenOffersForApplication,
  recalculateConflicts,
} from './state-machine';

export type RouteTransitionKind =
  | 'KEEP'
  | 'RESET_SAME_ROUTE'
  | 'REROUTE_FACULTY'
  | 'REROUTE_PUBLIC'
  | 'REROUTE_OTHER_FACULTY';

export interface RecoveryDocumentImpact {
  document_id: string;
  filename: string;
  kind: string;
  label: string;
  impact: DocumentImpactKind;
  note: string;
}

export interface RecoveryPreviewResult {
  feasible: boolean;
  validation_errors: string[];
  approval_impact: ApprovalImpactKind;
  route_transition: RouteTransitionKind;
  approval_impact_summary: string;
  neutral_document_notice: string;
  document_impacts: RecoveryDocumentImpact[];
  missing_required_documents: Array<{ kind: string; label: string }>;
  before: {
    room_id: string;
    room_name: string;
    building_id: string;
    building_name: string;
    owner_unit_id: string;
    owner_unit_name: string;
    facility_type: FacilityType;
    start_iso: string;
    end_iso: string;
  };
  after: {
    room_id: string;
    room_name: string;
    building_id: string;
    building_name: string;
    owner_unit_id: string;
    owner_unit_name: string;
    facility_type: FacilityType;
    start_iso: string;
    end_iso: string;
  };
}

export function computeRecoveryImpact(
  db: AlurRuangDb,
  app: Application,
  targetRoom: Room,
  targetStartIso: string,
  targetEndIso: string,
): RecoveryPreviewResult {
  const targetBuilding = db.buildings.find((b) => b.id === targetRoom.building_id);
  const targetUnit = db.units.find((u) => u.id === targetRoom.owner_unit_id);

  const validation = validateSlotAndPolicy(db, {
    room_id: targetRoom.id,
    start_iso: targetStartIso,
    end_iso: targetEndIso,
    participant_count: app.participant_count,
    required_amenities: app.required_amenities,
    applicant_category: app.applicant.category,
    origin_unit_id: app.applicant.origin_unit_id,
    exclude_application_id: app.id,
    skip_lead_time_check: true,
  });

  const sameRoom = targetRoom.id === app.room_id;
  const sameTime =
    targetStartIso === app.start_iso && targetEndIso === app.end_iso;
  const sameOwner = targetRoom.owner_unit_id === app.owner_unit_id;
  const sameFacilityType = targetRoom.facility_type === app.facility_type;

  let approval_impact: ApprovalImpactKind = 'NONE';
  let route_transition: RouteTransitionKind = 'KEEP';
  let approval_impact_summary =
    'Tidak ada perubahan material pada ruangan maupun jadwal.';

  if (!sameOwner || !sameFacilityType) {
    approval_impact = 'REROUTE_OWNER';
    if (targetRoom.facility_type === 'FACULTY' && app.facility_type === 'PUBLIC') {
      route_transition = 'REROUTE_FACULTY';
      approval_impact_summary =
        'Pengajuan dipindahkan ke fasilitas fakultas. Persetujuan sebelumnya direset, akses unit lama dicabut, dan pengajuan masuk pemeriksaan satu tahap fakultas tujuan.';
    } else if (
      targetRoom.facility_type === 'PUBLIC' &&
      app.facility_type === 'FACULTY'
    ) {
      route_transition = 'REROUTE_PUBLIC';
      approval_impact_summary =
        'Pengajuan dipindahkan ke fasilitas umum. Persetujuan sebelumnya direset, akses fakultas lama dicabut, dan pengajuan dimulai dari pemeriksaan surat Ditmawa diikuti submit gedung.';
    } else {
      route_transition = 'REROUTE_OTHER_FACULTY';
      approval_impact_summary =
        'Pengajuan berpindah ke fakultas lain. Persetujuan aktif direset dan dokumen tidak lagi dapat diakses oleh fakultas sebelumnya.';
    }
  } else if (!sameRoom || !sameTime) {
    route_transition = 'RESET_SAME_ROUTE';
    approval_impact =
      app.booking_status === 'NOT_SUBMITTED'
        ? 'REVALIDATE_LETTER'
        : 'RESET_LETTER_AND_BOOKING';
    approval_impact_summary =
      targetRoom.facility_type === 'PUBLIC'
        ? 'Perubahan ruangan atau waktu bersifat material. Persetujuan surat aktif direset untuk pemeriksaan ulang Ditmawa (riwayat lama tetap tersimpan) sebelum diajukan kembali ke gedung.'
        : 'Perubahan ruangan atau waktu bersifat material. Pengajuan kembali ke tahap pemeriksaan fakultas pada jadwal tujuan.';
  }

  const activeDocs = (app.documents ?? []).filter((d) => d.is_active);
  const document_impacts: RecoveryDocumentImpact[] = activeDocs.map((doc) => {
    if (doc.kind === 'bukti_acc_ditmawa') {
      return {
        document_id: doc.id,
        filename: doc.filename,
        kind: doc.kind,
        label: doc.label,
        impact: 'REPLACE',
        note: 'Bukti persetujuan lama tetap disimpan sebagai riwayat dan tidak berlaku untuk jadwal baru.',
      };
    }

    if (doc.kind === 'surat_permohonan') {
      if (!sameOwner || !sameFacilityType) {
        return {
          document_id: doc.id,
          filename: doc.filename,
          kind: doc.kind,
          label: doc.label,
          impact: 'REPLACE',
          note: 'Tujuan unit atau jenis fasilitas berubah; perbarui atau unggah surat permohonan sesuai unit tujuan.',
        };
      }
      if (!sameRoom || !sameTime) {
        return {
          document_id: doc.id,
          filename: doc.filename,
          kind: doc.kind,
          label: doc.label,
          impact: 'REVIEW',
          note: 'Periksa kembali detail ruangan dan jadwal pada surat permohonan sebelum diperiksa ulang.',
        };
      }
    }

    if (doc.kind === 'proposal') {
      return {
        document_id: doc.id,
        filename: doc.filename,
        kind: doc.kind,
        label: doc.label,
        impact: !sameOwner ? 'REVIEW' : 'KEEP',
        note: !sameOwner
          ? 'Proposal kegiatan tetap dibawa dan dapat diperiksa ulang oleh unit tujuan.'
          : 'Proposal kegiatan tetap berlaku tanpa perlu unggah ulang.',
      };
    }

    return {
      document_id: doc.id,
      filename: doc.filename,
      kind: doc.kind,
      label: doc.label,
      impact: 'KEEP',
      note: 'Dokumen pendukung tetap dipertahankan pada revisi baru.',
    };
  });

  const targetPolicy = getEffectiveRoomPolicy(db, targetRoom.id);
  const existingKinds = new Set(activeDocs.map((d) => d.kind));
  const missing_required_documents = targetPolicy.required_documents
    .filter((req) => req.required && req.stage === 'INITIAL' && !existingKinds.has(req.kind))
    .map((req) => ({ kind: req.kind, label: req.label }));

  const neutral_document_notice =
    sameRoom && sameTime && sameOwner && sameFacilityType
      ? 'Tidak ada perubahan materiil sehingga status dokumen tetap terjaga.'
      : 'Perlu peninjauan dokumen: perubahan jadwal atau ruangan membuat persetujuan versi sebelumnya tidak otomatis berlaku. Ketentuan koreksi, paraf ulang, atau surat baru mengikuti pemeriksaan petugas DKKA/Ditmawa dan ASUS.';

  return {
    feasible: validation.feasible,
    validation_errors: validation.reasons,
    approval_impact,
    route_transition,
    approval_impact_summary,
    neutral_document_notice,
    document_impacts,
    missing_required_documents,
    before: {
      room_id: app.room_id,
      room_name: app.room_name,
      building_id: app.building_id,
      building_name: app.building_name,
      owner_unit_id: app.owner_unit_id,
      owner_unit_name: app.owner_unit_name,
      facility_type: app.facility_type,
      start_iso: app.start_iso,
      end_iso: app.end_iso,
    },
    after: {
      room_id: targetRoom.id,
      room_name: targetRoom.name,
      building_id: targetRoom.building_id,
      building_name: targetBuilding?.name ?? targetRoom.building_name ?? '',
      owner_unit_id: targetRoom.owner_unit_id,
      owner_unit_name: targetUnit?.name ?? targetRoom.owner_unit_name ?? '',
      facility_type: targetRoom.facility_type,
      start_iso: targetStartIso,
      end_iso: targetEndIso,
    },
  };
}

export interface ApplyRecoveryPayload {
  target_room_id: string;
  target_start_iso: string;
  target_end_iso: string;
  offer_id?: string;
  option_id?: string;
  replacement_upload_ids?: Array<{ kind: string; upload_id: string }>;
  recovery_reason?: string;
  expected_version: number;
  confirmed_impact: boolean;
}

export function executeApplicationRecovery(
  db: AlurRuangDb,
  applicationId: string,
  payload: ApplyRecoveryPayload,
): Application {
  const now = new Date().toISOString();
  expireStaleOffers(db, now);

  const app = db.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new ApiClientError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Pengajuan tidak ditemukan.',
    });
  }

  assertExpectedVersion(app.version, payload.expected_version, 'pengajuan');

  if (!payload.confirmed_impact) {
    throw new ApiClientError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Konfirmasikan pemahaman dampak perubahan sebelum menerapkan alternatif.',
      field_errors: {
        confirmed_impact: 'Centang konfirmasi dampak perubahan terlebih dahulu.',
      },
    });
  }

  if (app.request_lifecycle !== 'ACTIVE') {
    throw new ApiClientError({
      status: 409,
      code: 'APPLICATION_CLOSED',
      message: 'Pengajuan sudah ditutup dan tidak dapat dipulihkan.',
    });
  }
  if (app.booking_status === 'CONFIRMED') {
    throw new ApiClientError({
      status: 409,
      code: 'BOOKING_CONFIRMED',
      message:
        'Booking yang sudah terkonfirmasi tidak dapat dipulihkan langsung. Ajukan pembatalan terlebih dahulu.',
    });
  }
  if (isPastEndTime(app.end_iso, now)) {
    throw new ApiClientError({
      status: 409,
      code: 'BOOKING_EXPIRED',
      message: 'Jadwal pengajuan telah berakhir.',
    });
  }

  // If applying from an offer, validate offer is still OPEN and matches target option
  if (payload.offer_id) {
    const offer = db.offers.find(
      (o) => o.id === payload.offer_id && o.application_id === app.id,
    );
    if (!offer) {
      throw new ApiClientError({
        status: 404,
        code: 'OFFER_NOT_FOUND',
        message: 'Penawaran alternatif tidak ditemukan.',
      });
    }
    if (offer.status !== 'OPEN') {
      throw new ApiClientError({
        status: 409,
        code: 'OFFER_STALE',
        message:
          'Penawaran alternatif sudah kedaluwarsa atau tidak berlaku. Data pengajuan lama tetap utuh.',
      });
    }
    if (payload.option_id) {
      const opt = offer.options.find((o) => o.id === payload.option_id);
      if (!opt) {
        throw new ApiClientError({
          status: 404,
          code: 'OPTION_NOT_FOUND',
          message: 'Opsi alternatif pada penawaran tidak ditemukan.',
        });
      }
      if (
        opt.room_id !== payload.target_room_id ||
        opt.start_iso !== payload.target_start_iso ||
        opt.end_iso !== payload.target_end_iso
      ) {
        throw new ApiClientError({
          status: 409,
          code: 'OPTION_MISMATCH',
          message: 'Target jadwal tidak cocok dengan opsi penawaran yang dipilih.',
        });
      }
    }
  }

  const targetRoom = db.rooms.find((r) => r.id === payload.target_room_id);
  if (!targetRoom) {
    throw new ApiClientError({
      status: 404,
      code: 'ROOM_NOT_FOUND',
      message: 'Ruangan alternatif tidak ditemukan.',
    });
  }

  const preview = computeRecoveryImpact(
    db,
    app,
    targetRoom,
    payload.target_start_iso,
    payload.target_end_iso,
  );

  if (!preview.feasible) {
    throw new ApiClientError({
      status: 409,
      code: 'TARGET_SLOT_UNAVAILABLE',
      message:
        preview.validation_errors[0] ??
        'Slot tujuan tidak lagi tersedia. Data pengajuan lama tetap dipertahankan.',
    });
  }

  const prevOwnerUnitId = app.owner_unit_id;
  const prevBuildingId = app.building_id;
  const prevRoomName = app.room_name;
  const prevStartIso = app.start_iso;
  const prevEndIso = app.end_iso;
  const prevLetter = app.letter_status;
  const prevBooking = app.booking_status;
  const prevVersion = app.version;

  // Record redacted historical exposure for the previous unit when rerouting across unit/building.
  // Preserve LOGAS pre-stage-2 isolation by recording whether stage-2 building submission occurred.
  if (
    prevOwnerUnitId !== targetRoom.owner_unit_id ||
    prevBuildingId !== targetRoom.building_id
  ) {
    db.historicalUnitExposures.unshift({
      id: generateId('hexp'),
      application_id: app.id,
      application_ref: app.reference,
      unit_id: prevOwnerUnitId,
      building_id: prevBuildingId,
      room_name: prevRoomName,
      start_iso: prevStartIso,
      end_iso: prevEndIso,
      was_submitted_to_building: prevBooking !== 'NOT_SUBMITTED',
      summary_redacted:
        'Pengajuan dipindahkan ke unit/fasilitas lain melalui pemulihan pengajuan. Akses dokumen versi aktif dicabut.',
      recorded_at: now,
    });
  }

  const newRevNumber = app.active_revision_number + 1;
  const newRevId = generateId('rev');

  const newRevision: ApplicationRevision = {
    id: newRevId,
    application_id: app.id,
    revision_number: newRevNumber,
    room_id: preview.after.room_id,
    room_name: preview.after.room_name,
    building_id: preview.after.building_id,
    building_name: preview.after.building_name,
    owner_unit_id: preview.after.owner_unit_id,
    facility_type: preview.after.facility_type,
    start_iso: preview.after.start_iso,
    end_iso: preview.after.end_iso,
    event_name: app.event_name,
    event_category: app.event_category,
    event_description: app.event_description,
    participant_count: app.participant_count,
    required_amenities: app.required_amenities,
    notes: app.notes,
    flexibility: app.flexibility,
    change_summary: `Pemulihan jadwal ke ${preview.after.room_name}`,
    recovery_reason:
      payload.recovery_reason?.trim() || 'Penerapan alternatif jadwal/ruangan.',
    created_at: now,
  };

  // Preserve historical docs; mark invalidated ACC proof inactive; attach any replacements
  const docs: ApplicationDocument[] = [...(app.documents ?? [])];
  for (const doc of docs) {
    if (doc.kind === 'bukti_acc_ditmawa' && doc.is_active) {
      doc.is_active = false;
      doc.impact = 'REPLACE';
    }
  }

  for (const repl of payload.replacement_upload_ids ?? []) {
    const temp = db.tempUploads.find((u) => u.upload_id === repl.upload_id);
    if (!temp) continue;
    let maxVer = 0;
    for (const d of docs) {
      if (d.kind === repl.kind) {
        d.is_active = false;
        if (d.version > maxVer) maxVer = d.version;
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
      version: maxVer + 1,
      is_active: true,
      uploaded_at: now,
      uploaded_by_label: app.applicant.full_name,
    });
  }

  // Update active application pointers & reset approval/stage for material change
  app.room_id = preview.after.room_id;
  app.room_name = preview.after.room_name;
  app.building_id = preview.after.building_id;
  app.building_name = preview.after.building_name;
  app.owner_unit_id = preview.after.owner_unit_id;
  app.owner_unit_name = preview.after.owner_unit_name;
  app.facility_type = preview.after.facility_type;
  app.approval_route = targetRoom.approval_route;
  app.start_iso = preview.after.start_iso;
  app.end_iso = preview.after.end_iso;
  app.active_revision_id = newRevId;
  app.active_revision_number = newRevNumber;
  app.revisions = [...(app.revisions ?? []), newRevision];
  app.documents = docs;
  app.requested_revision_fields = [];

  if (preview.approval_impact !== 'NONE') {
    app.letter_status = 'PENDING_REVIEW';
    app.letter_approved_revision_id = null;
    app.submitted_to_building_at = null;
    app.booking_status =
      targetRoom.approval_route === 'PUBLIC_TWO_STAGE'
        ? 'NOT_SUBMITTED'
        : 'PENDING';
  }

  app.version += 1;
  app.updated_at = now;

  // Mark accepted offer & invalidate other open offers
  if (payload.offer_id) {
    const selected = db.offers.find((o) => o.id === payload.offer_id);
    if (selected) {
      selected.status = 'ACCEPTED';
      selected.version += 1;
      selected.updated_at = now;
    }
  }
  invalidateOpenOffersForApplication(db, app.id, payload.offer_id);

  const decision: DecisionRecord = {
    id: generateId('dec'),
    application_id: app.id,
    revision_id: newRevId,
    stage: 'RECOVERY',
    action: 'APPLY_RECOVERY',
    result: preview.route_transition,
    reason_public:
      payload.recovery_reason?.trim() || preview.approval_impact_summary,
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
    action: 'APPLICATION_RECOVERED',
    entity_type: 'APPLICATION',
    entity_ref: app.reference,
    revision_id: newRevId,
    revision_number: newRevNumber,
    unit_id: app.owner_unit_id,
    unit_name: app.owner_unit_name,
    outcome: 'SUCCESS',
    reason: decision.reason_public,
    redacted_diff: {
      owner_unit_id: { before: prevOwnerUnitId, after: app.owner_unit_id },
      room_id: { before: preview.before.room_id, after: app.room_id },
      letter_status: { before: prevLetter, after: app.letter_status },
      booking_status: { before: prevBooking, after: app.booking_status },
      version: { before: prevVersion, after: app.version },
    },
  });

  return app;
}
