// Public portal API endpoints (catalog, availability, uploads, submit, tracking).
// PRD Ref: P01–P08, B02, B11, §18.2; Design Ref: §5.2

import type {
  ApplicantInfo,
  Application,
  ApplicationDocument,
  ApplicationRevision,
  BookingStatus,
  Building,
  CancellationStatus,
  ConflictState,
  ConsultationInquiry,
  EventCategory,
  FacilityType,
  FlexibilityPreference,
  LetterStatus,
  PaginatedResponse,
  DetailResponse,
  RequestLifecycle,
  Room,
  RoomPolicy,
} from '@/types/domain';
import {
  ApiClientError,
  generateId,
  simulateLatency,
} from './client';
import { appendAuditLog } from '@/lib/engine/audit';
import {
  checkAndRecordRateLimit,
  issueGuestTokenInDb,
  writeGuestSessionStorage,
} from '@/lib/engine/auth';
import {
  buildPublicAvailability,
  getEffectiveRoomPolicy,
  validateSlotAndPolicy,
  type PublicAvailabilityEntry,
} from '@/lib/engine/availability';
import { putBlob } from '@/lib/engine/blob-store';
import { getDbSnapshot, mutateDb } from '@/lib/engine/db';
import {
  checkIdempotency,
  computeAllowedActions,
  recalculateConflicts,
  recordIdempotency,
} from '@/lib/engine/state-machine';
import {
  assertServiceAvailable,
  hasQaFault,
  isEmptyCatalogForced,
} from '@/lib/engine/test-hooks';
import { applicantSchema, eventSchema } from '@/lib/ui/validators';

export interface PublicFacilityItem extends Room {
  building: Building;
  policy: RoomPolicy;
}

export interface ListFacilitiesParams {
  search?: string;
  facility_type?: FacilityType;
  building_id?: string;
  owner_unit_id?: string;
  min_capacity?: number;
  amenities?: string[];
  page?: number;
  page_size?: number;
}

export interface CreateApplicationPayload {
  room_id: string;
  applicant: ApplicantInfo;
  event_name: string;
  event_category: EventCategory;
  event_description: string;
  participant_count: number;
  required_amenities: string[];
  start_iso: string;
  end_iso: string;
  notes?: string;
  flexibility: FlexibilityPreference;
  upload_ids: string[];
  consent_accepted: boolean;
  idempotency_key: string;
}

export interface CreateApplicationResponse {
  application: Application;
  guest_access_code: string;
  warning_pending_overlap_count: number;
}

export interface TrackingSummary {
  reference: string;
  facility_type: FacilityType;
  letter_status: LetterStatus;
  booking_status: BookingStatus;
  conflict_state: ConflictState;
  cancellation_status: CancellationStatus;
  request_lifecycle: RequestLifecycle;
  updated_at: string;
}

export type TrackingLookupResponse =
  | { status: 'NOT_FOUND' }
  | { status: 'SINGLE_MATCH'; summary: TrackingSummary }
  | { status: 'MULTIPLE_MATCHES' };

// In-memory replay cache so idempotent retries return the same one-time code
// without ever persisting plaintext guest tokens to localStorage.
const idempotentGuestCodeCache = new Map<string, string>();

export const publicApi = {
  async listFacilities(
    params: ListFacilitiesParams = {},
  ): Promise<PaginatedResponse<PublicFacilityItem>> {
    await simulateLatency();
    assertServiceAvailable();

    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(250, Math.max(1, params.page_size ?? 20));

    if (isEmptyCatalogForced()) {
      return {
        items: [],
        page,
        page_size: pageSize,
        total: 0,
      };
    }

    const db = getDbSnapshot();
    const buildingMap = new Map(db.buildings.map((b) => [b.id, b]));
    const searchNorm = (params.search ?? '').trim().toLowerCase();

    const matched: PublicFacilityItem[] = [];
    for (const room of db.rooms) {
      if (!room.is_active || !room.is_bookable) continue;
      const building = buildingMap.get(room.building_id);
      if (!building || !building.is_active) continue;

      if (params.facility_type && room.facility_type !== params.facility_type) {
        continue;
      }
      if (params.building_id && room.building_id !== params.building_id) {
        continue;
      }
      if (params.owner_unit_id && room.owner_unit_id !== params.owner_unit_id) {
        continue;
      }
      if (
        params.min_capacity !== undefined &&
        room.capacity < params.min_capacity
      ) {
        continue;
      }
      if (params.amenities && params.amenities.length > 0) {
        const hasAll = params.amenities.every((a) => room.amenities.includes(a));
        if (!hasAll) continue;
      }
      if (searchNorm) {
        const hay = [
          room.name,
          room.code,
          building.name,
          room.owner_unit_name ?? '',
          room.description,
          ...room.amenities,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchNorm)) continue;
      }

      matched.push({
        ...room,
        building,
        policy: getEffectiveRoomPolicy(db, room.id),
      });
    }

    const total = matched.length;
    const start = (page - 1) * pageSize;
    const items = matched.slice(start, start + pageSize);

    return {
      items,
      page,
      page_size: pageSize,
      total,
      filters: {
        search: params.search,
        facility_type: params.facility_type,
        building_id: params.building_id,
        owner_unit_id: params.owner_unit_id,
        min_capacity: params.min_capacity,
      },
    };
  },

  async getFacilityBySlug(
    slug: string,
  ): Promise<DetailResponse<PublicFacilityItem>> {
    await simulateLatency();
    assertServiceAvailable();

    const db = getDbSnapshot();
    const room = db.rooms.find(
      (r) => r.slug === slug && r.is_active && r.is_bookable,
    );
    if (!room) {
      throw new ApiClientError({
        status: 404,
        code: 'FACILITY_NOT_FOUND',
        message: 'Fasilitas atau ruangan tidak ditemukan.',
      });
    }
    const building = db.buildings.find(
      (b) => b.id === room.building_id && b.is_active,
    );
    if (!building) {
      throw new ApiClientError({
        status: 404,
        code: 'FACILITY_NOT_FOUND',
        message: 'Gedung fasilitas sedang tidak aktif.',
      });
    }

    return {
      data: {
        ...room,
        building,
        policy: getEffectiveRoomPolicy(db, room.id),
      },
      version: room.version,
      allowed_actions: [],
    };
  },

  async listBuildings(): Promise<Building[]> {
    await simulateLatency();
    assertServiceAvailable();
    if (isEmptyCatalogForced()) return [];
    const db = getDbSnapshot();
    return db.buildings.filter((b) => b.is_active);
  },

  async getAvailability(params: {
    room_id?: string;
    building_id?: string;
    date_from: string;
    date_to: string;
  }): Promise<{
    timezone: 'Asia/Jakarta';
    fetched_at: string;
    entries: PublicAvailabilityEntry[];
  }> {
    await simulateLatency();
    assertServiceAvailable();
    const db = getDbSnapshot();
    return buildPublicAvailability(db, params);
  },

  async uploadTemporaryFile(
    file: Blob,
    meta: {
      kind: string;
      label: string;
      filename?: string;
      mime_type?: string;
    },
  ): Promise<{
    upload_id: string;
    kind: string;
    label: string;
    filename: string;
    mime_type: string;
    size_bytes: number;
  }> {
    await simulateLatency(80, 140);
    const db = getDbSnapshot();
    const cfg = db.globalConfig;

    const filename =
      meta.filename ??
      (typeof File !== 'undefined' && file instanceof File
        ? file.name
        : `${meta.kind}.pdf`);
    const mimeType = meta.mime_type || file.type || 'application/pdf';
    const isPhoto = ['facility_photo', 'foto_gedung', 'foto_ruangan'].includes(
      meta.kind,
    );
    const allowedMimes = isPhoto
      ? ['image/jpeg', 'image/png', 'image/webp']
      : cfg.allowed_document_mime_types;

    if (!allowedMimes.includes(mimeType)) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_FILE_TYPE',
        message: isPhoto
          ? 'Format foto harus JPG, PNG, atau WebP.'
          : 'Format dokumen tidak diizinkan. Gunakan berkas PDF.',
        field_errors: { file: 'Format berkas tidak didukung.' },
      });
    }

    const maxBytes = (isPhoto ? 5 : cfg.max_upload_size_mb) * 1024 * 1024;
    if (file.size <= 0 || file.size > maxBytes) {
      throw new ApiClientError({
        status: 422,
        code: 'INVALID_FILE_SIZE',
        message: `Ukuran berkas melebihi batas maksimum (${isPhoto ? 5 : cfg.max_upload_size_mb} MB) atau kosong.`,
        field_errors: { file: 'Ukuran berkas tidak memenuhi ketentuan.' },
      });
    }

    const uploadId = generateId('doc');
    const now = new Date().toISOString();

    await putBlob({
      id: uploadId,
      blob: file,
      filename,
      mime_type: mimeType,
      size_bytes: file.size,
      created_at: now,
    });

    mutateDb((draft) => {
      draft.tempUploads.push({
        upload_id: uploadId,
        kind: meta.kind,
        label: meta.label,
        filename,
        mime_type: mimeType,
        size_bytes: file.size,
        uploaded_at: now,
      });
    });

    return {
      upload_id: uploadId,
      kind: meta.kind,
      label: meta.label,
      filename,
      mime_type: mimeType,
      size_bytes: file.size,
    };
  },

  async createApplication(
    payload: CreateApplicationPayload,
  ): Promise<CreateApplicationResponse> {
    await simulateLatency();
    assertServiceAvailable();

    if (hasQaFault('submit_timeout')) {
      throw new ApiClientError({
        status: 500,
        code: 'SUBMIT_TIMEOUT',
        message:
          'Permintaan pengajuan melewati batas waktu jaringan. Data formulir Anda tetap aman; silakan coba kirim ulang.',
      });
    }

    if (payload.applicant.category === 'MAHASISWA_MANDIRI') {
      throw new ApiClientError({
        status: 422,
        code: 'MAHASISWA_MANDIRI_CONSULTATION_ONLY',
        message:
          'Pemohon mahasiswa mandiri tanpa afiliasi organisasi/fakultas belum memiliki hak pengajuan booking otomatis. Hubungi unit pengelola fasilitas/ASUS atau isi formulir permintaan informasi konsultasi.',
        field_errors: {
          category:
            'Kategori mahasiswa mandiri diarahkan ke konsultasi ASUS / permintaan informasi.',
        },
      });
    }

    // Validate applicant & event schemas
    const applicantParse = applicantSchema.safeParse(payload.applicant);
    if (!applicantParse.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of applicantParse.error.issues) {
        const key = issue.path.join('.') || 'applicant';
        fieldErrors[key] = issue.message;
      }
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Data pemohon belum valid. Periksa kolom yang ditandai.',
        field_errors: fieldErrors,
      });
    }

    const eventParse = eventSchema.safeParse({
      room_id: payload.room_id,
      event_name: payload.event_name,
      event_category: payload.event_category,
      event_description: payload.event_description,
      participant_count: payload.participant_count,
      required_amenities: payload.required_amenities,
      start_iso: payload.start_iso,
      end_iso: payload.end_iso,
      notes: payload.notes,
      time_flexible: payload.flexibility.time_flexible,
      earliest_start_iso: payload.flexibility.earliest_start_iso,
      latest_end_iso: payload.flexibility.latest_end_iso,
      room_flexible: payload.flexibility.room_flexible,
      candidate_room_ids: payload.flexibility.candidate_room_ids,
      consent_accepted: payload.consent_accepted,
    });
    if (!eventParse.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of eventParse.error.issues) {
        const key = issue.path.join('.') || 'event';
        fieldErrors[key] = issue.message;
      }
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Data kegiatan atau jadwal belum valid. Periksa kolom yang ditandai.',
        field_errors: fieldErrors,
      });
    }

    const result = mutateDb((db) => {
      // Idempotency deduplication
      const existingId = checkIdempotency(
        db,
        'create_application',
        payload.idempotency_key,
      );
      if (existingId) {
        const existingApp = db.applications.find((a) => a.id === existingId);
        if (existingApp) {
          return {
            application: existingApp,
            guest_access_code:
              idempotentGuestCodeCache.get(payload.idempotency_key) ?? '',
            warning_pending_overlap_count: 0,
            isReplay: true,
          };
        }
      }

      const validation = validateSlotAndPolicy(db, {
        room_id: payload.room_id,
        start_iso: payload.start_iso,
        end_iso: payload.end_iso,
        participant_count: payload.participant_count,
        required_amenities: payload.required_amenities,
        applicant_category: payload.applicant.category,
        origin_unit_id: payload.applicant.origin_unit_id,
      });

      if (!validation.feasible || !validation.room) {
        const isFixedConflict = validation.fixed_overlaps.length > 0;
        throw new ApiClientError({
          status: isFixedConflict ? 409 : 422,
          code: isFixedConflict ? 'SLOT_CONFLICT' : 'POLICY_VIOLATION',
          message:
            validation.reasons[0] ??
            'Jadwal atau kebutuhan tidak memenuhi syarat ruangan.',
          field_errors: validation.field_errors,
        });
      }

      const room = validation.room;
      const building = db.buildings.find((b) => b.id === room.building_id);
      const unit = db.units.find((u) => u.id === room.owner_unit_id);

      const now = new Date().toISOString();
      db.sequenceCounters.applicationRef += 1;
      const seqNum = String(db.sequenceCounters.applicationRef).padStart(4, '0');
      const reference = `AR-2026-${seqNum}`;
      const appId = generateId('app');
      const revId = generateId('rev');

      const docs: ApplicationDocument[] = [];
      for (const uploadId of payload.upload_ids) {
        const temp = db.tempUploads.find((u) => u.upload_id === uploadId);
        if (!temp) continue;
        docs.push({
          id: temp.upload_id,
          application_id: appId,
          revision_id: revId,
          kind: temp.kind,
          label: temp.label,
          filename: temp.filename,
          mime_type: temp.mime_type,
          size_bytes: temp.size_bytes,
          version: 1,
          is_active: true,
          uploaded_at: now,
          uploaded_by_label: payload.applicant.full_name.trim(),
        });
      }

      const revision: ApplicationRevision = {
        id: revId,
        application_id: appId,
        revision_number: 1,
        room_id: room.id,
        room_name: room.name,
        building_id: room.building_id,
        building_name: building?.name ?? room.building_name ?? '',
        owner_unit_id: room.owner_unit_id,
        facility_type: room.facility_type,
        start_iso: payload.start_iso,
        end_iso: payload.end_iso,
        event_name: payload.event_name.trim(),
        event_category: payload.event_category,
        event_description: payload.event_description.trim(),
        participant_count: payload.participant_count,
        required_amenities: payload.required_amenities,
        notes: payload.notes?.trim() || undefined,
        flexibility: payload.flexibility,
        created_at: now,
      };

      const initialBookingStatus: BookingStatus =
        room.approval_route === 'PUBLIC_TWO_STAGE'
          ? 'NOT_SUBMITTED'
          : 'PENDING';

      const newApp: Application = {
        id: appId,
        reference,
        facility_type: room.facility_type,
        approval_route: room.approval_route,
        owner_unit_id: room.owner_unit_id,
        owner_unit_name: unit?.name ?? room.owner_unit_name ?? '',
        building_id: room.building_id,
        building_name: building?.name ?? room.building_name ?? '',
        room_id: room.id,
        room_name: room.name,
        applicant: {
          ...payload.applicant,
          full_name: payload.applicant.full_name.trim(),
          email: payload.applicant.email.trim(),
        },
        event_name: payload.event_name.trim(),
        event_category: payload.event_category,
        event_description: payload.event_description.trim(),
        participant_count: payload.participant_count,
        required_amenities: payload.required_amenities,
        start_iso: payload.start_iso,
        end_iso: payload.end_iso,
        notes: payload.notes?.trim() || undefined,
        flexibility: payload.flexibility,
        consent_accepted: true,
        consent_policy_version: db.globalConfig.consent_policy_version,
        active_revision_id: revId,
        active_revision_number: 1,
        version: 1,
        letter_status: 'PENDING_REVIEW',
        booking_status: initialBookingStatus,
        conflict_state: 'NONE',
        cancellation_status: 'NONE',
        request_lifecycle: 'ACTIVE',
        letter_approved_revision_id: null,
        submitted_to_building_at: null,
        confirmed_at: null,
        requested_revision_fields: [],
        latest_public_reason: null,
        allowed_actions: [],
        revisions: [revision],
        documents: docs,
        decisions: [],
        created_at: now,
        updated_at: now,
      };

      db.applications.unshift(newApp);

      const { plainToken, record } = issueGuestTokenInDb(db, newApp.id);
      recordIdempotency(
        db,
        'create_application',
        payload.idempotency_key,
        newApp.id,
      );
      recalculateConflicts(db, now);

      newApp.allowed_actions = computeAllowedActions(
        db,
        newApp,
        { kind: 'GUEST' },
        now,
      );

      appendAuditLog(db, {
        actor_id: `guest:${newApp.reference}`,
        actor_label: 'Pemohon Baru',
        actor_role: 'PUBLIC',
        action: 'APPLICATION_CREATED',
        entity_type: 'APPLICATION',
        entity_ref: newApp.reference,
        revision_id: revId,
        revision_number: 1,
        unit_id: newApp.owner_unit_id,
        unit_name: newApp.owner_unit_name,
        outcome: 'SUCCESS',
        redacted_diff: {
          facility_type: { after: newApp.facility_type },
          letter_status: { after: newApp.letter_status },
          booking_status: { after: newApp.booking_status },
        },
      });

      return {
        application: newApp,
        guest_access_code: plainToken,
        tokenRecord: record,
        warning_pending_overlap_count: validation.pending_overlaps.length,
        isReplay: false,
      };
    });

    if (!result.isReplay && result.tokenRecord) {
      idempotentGuestCodeCache.set(
        payload.idempotency_key,
        result.guest_access_code,
      );
      // Automatically open single-application guest session in sessionStorage (NEVER localStorage)
      writeGuestSessionStorage({
        session_id: generateId('gsess'),
        application_id: result.application.id,
        generation: result.tokenRecord.generation,
        expires_at: result.tokenRecord.expires_at,
      });
    }

    return {
      application: result.application,
      guest_access_code: result.guest_access_code,
      warning_pending_overlap_count: result.warning_pending_overlap_count,
    };
  },

  async lookupTracking(payload: {
    applicant_name: string;
    event_name: string;
  }): Promise<TrackingLookupResponse> {
    await simulateLatency();
    assertServiceAvailable();

    const normApplicant = payload.applicant_name.trim().toLowerCase();
    const normEvent = payload.event_name.trim().toLowerCase();

    if (normApplicant.length < 2 || normEvent.length < 3) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Masukkan nama pemohon dan nama kegiatan secara lengkap.',
        field_errors: {
          ...(normApplicant.length < 2
            ? { applicant_name: 'Nama pemohon minimal 2 karakter.' }
            : {}),
          ...(normEvent.length < 3
            ? { event_name: 'Nama kegiatan minimal 3 karakter.' }
            : {}),
        },
      });
    }

    return mutateDb((db) => {
      // Sliding-window rate limit: max 6 lookups per 60 seconds
      checkAndRecordRateLimit(db, 'tracking_lookup', 6, 60_000);

      if (!db.globalConfig.enable_public_tracking_summary) {
        return { status: 'MULTIPLE_MATCHES' as const };
      }

      const matches = db.applications.filter(
        (app) =>
          app.applicant.full_name.trim().toLowerCase() === normApplicant &&
          app.event_name.trim().toLowerCase() === normEvent,
      );

      if (matches.length === 0) {
        return { status: 'NOT_FOUND' as const };
      }

      if (matches.length > 1) {
        // Privacy rule B11: never list or leak multiple records; require private code!
        return { status: 'MULTIPLE_MATCHES' as const };
      }

      const single = matches[0]!;
      return {
        status: 'SINGLE_MATCH' as const,
        summary: {
          reference: single.reference,
          facility_type: single.facility_type,
          letter_status: single.letter_status,
          booking_status: single.booking_status,
          conflict_state: single.conflict_state,
          cancellation_status: single.cancellation_status,
          request_lifecycle: single.request_lifecycle,
          updated_at: single.updated_at,
        },
      };
    });
  },

  async getPublicConfig() {
    await simulateLatency(50, 90);
    const db = getDbSnapshot();
    const cfg = db.globalConfig;
    const faculty_units = db.units
      .filter((u) => u.is_active && u.type === 'FACULTY')
      .map((u) => ({ id: u.id, code: u.code, name: u.name }));
    return {
      amenities_catalog: cfg.amenities_catalog,
      event_categories: cfg.event_categories,
      max_upload_size_mb: cfg.max_upload_size_mb,
      allowed_document_mime_types: cfg.allowed_document_mime_types,
      consent_policy_version: cfg.consent_policy_version,
      privacy_notice_version: cfg.privacy_notice_version,
      enable_public_tracking_summary: cfg.enable_public_tracking_summary,
      default_offer_expiry_hours: cfg.default_offer_expiry_hours,
      official_contact_label:
        cfg.official_contact_label ??
        'Layanan Peminjaman Ruang Kampus (Ditmawa & LOGAS/ASUS)',
      faculty_units,
    };
  },

  async submitConsultationInquiry(payload: {
    applicant_name: string;
    identity_number?: string;
    email: string;
    phone_number?: string;
    preferred_room_id?: string;
    topic: string;
    notes: string;
  }): Promise<ConsultationInquiry> {
    await simulateLatency();
    assertServiceAvailable();

    const nameClean = payload.applicant_name.trim();
    const emailClean = payload.email.trim();
    const topicClean = payload.topic.trim();
    const notesClean = payload.notes.trim();

    const fieldErrors: Record<string, string> = {};
    if (nameClean.length < 2) {
      fieldErrors.applicant_name = 'Nama pemohon minimal 2 karakter.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      fieldErrors.email = 'Format alamat email tidak valid.';
    }
    if (topicClean.length < 3) {
      fieldErrors.topic = 'Topik konsultasi minimal 3 karakter.';
    }
    if (notesClean.length < 10) {
      fieldErrors.notes = 'Uraikan pertanyaan atau kebutuhan Anda minimal 10 karakter.';
    }

    if (Object.keys(fieldErrors).length > 0) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Formulir permintaan informasi konsultasi belum lengkap.',
        field_errors: fieldErrors,
      });
    }

    return mutateDb((db) => {
      const room = payload.preferred_room_id
        ? db.rooms.find((r) => r.id === payload.preferred_room_id)
        : undefined;
      const now = new Date().toISOString();
      const seq = String((db.consultationInquiries?.length ?? 0) + 1).padStart(
        4,
        '0',
      );
      const inquiry: ConsultationInquiry = {
        id: generateId('inq'),
        reference: `INFO-2026-${seq}`,
        applicant_name: nameClean,
        ...(payload.identity_number?.trim()
          ? { identity_number: payload.identity_number.trim() }
          : {}),
        email: emailClean,
        ...(payload.phone_number?.trim()
          ? { phone_number: payload.phone_number.trim() }
          : {}),
        ...(room ? { preferred_room_id: room.id, preferred_room_name: room.name } : {}),
        topic: topicClean,
        notes: notesClean,
        status_label: 'PERMINTAAN_INFORMASI_SIMULASI',
        created_at: now,
      };

      db.consultationInquiries = [inquiry, ...(db.consultationInquiries ?? [])];
      appendAuditLog(db, {
        actor_id: `mandiri:${inquiry.reference}`,
        actor_label: nameClean,
        actor_role: 'PUBLIC',
        action: 'CONSULTATION_INQUIRY_RECORDED',
        entity_type: 'CONSULTATION_INQUIRY',
        entity_ref: inquiry.reference,
        unit_id: 'unit-logas',
        unit_name: 'Unit Logistik & Aset (ASUS/LOGAS)',
        outcome: 'SUCCESS',
        reason: `Permintaan informasi mahasiswa mandiri dicatat (simulasi): ${topicClean}`,
      });

      return inquiry;
    });
  },

  async listStudentSimApplications(email: string): Promise<
    Array<{
      id: string;
      reference: string;
      event_name: string;
      room_name: string;
      building_name: string;
      start_iso: string;
      end_iso: string;
      letter_status: LetterStatus;
      booking_status: BookingStatus;
      conflict_state: ConflictState;
      active_revision_number: number;
    }>
  > {
    await simulateLatency(40, 80);
    const emailNorm = email.trim().toLowerCase();
    if (!emailNorm) return [];
    const db = getDbSnapshot();
    return db.applications
      .filter((a) => a.applicant.email.trim().toLowerCase() === emailNorm)
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((a) => ({
        id: a.id,
        reference: a.reference,
        event_name: a.event_name,
        room_name: a.room_name,
        building_name: a.building_name,
        start_iso: a.start_iso,
        end_iso: a.end_iso,
        letter_status: a.letter_status,
        booking_status: a.booking_status,
        conflict_state: a.conflict_state,
        active_revision_number: a.active_revision_number,
      }));
  },

  async listStudentConsultations(email: string): Promise<ConsultationInquiry[]> {
    await simulateLatency(40, 80);
    const emailNorm = email.trim().toLowerCase();
    if (!emailNorm) return [];
    const db = getDbSnapshot();
    return (db.consultationInquiries ?? [])
      .filter((c) => c.email.trim().toLowerCase() === emailNorm)
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
};
