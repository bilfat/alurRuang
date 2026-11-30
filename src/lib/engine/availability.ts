// Rule-based availability, half-open [start, end) WIB interval checks, buffer,
// opening hours, capacity, amenities, and public anonymous availability projection.
// PRD Ref: BR01–BR05, BR15, BR18, §16.1; Design Ref: §3.2, §5.2

import type {
  ApplicantCategory,
  Application,
  CalendarEntry,
  OpeningHourWindow,
  Room,
  RoomPolicy,
} from '@/types/domain';
import type { AlurRuangDb } from './db';
import {
  extractWibDateAndTime,
  intervalsOverlap,
  isPastEndTime,
} from '@/lib/ui/date-time';

export const DEFAULT_OPENING_HOURS: OpeningHourWindow[] = [
  { day_of_week: 0, is_open: true, open_time: '08:00', close_time: '18:00' },
  { day_of_week: 1, is_open: true, open_time: '07:00', close_time: '21:00' },
  { day_of_week: 2, is_open: true, open_time: '07:00', close_time: '21:00' },
  { day_of_week: 3, is_open: true, open_time: '07:00', close_time: '21:00' },
  { day_of_week: 4, is_open: true, open_time: '07:00', close_time: '21:00' },
  { day_of_week: 5, is_open: true, open_time: '07:00', close_time: '21:00' },
  { day_of_week: 6, is_open: true, open_time: '08:00', close_time: '20:00' },
];

export function getWibDayOfWeek(dateYmd: string): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  // Parse midday WIB to avoid any UTC date boundary shift
  const d = new Date(`${dateYmd}T12:00:00+07:00`);
  const day = d.getUTCDay();
  return day as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

export function getEffectiveRoomPolicy(
  db: AlurRuangDb,
  roomId: string,
): RoomPolicy {
  const existing = db.roomPolicies.find((p) => p.room_id === roomId);
  const cfg = db.globalConfig;
  if (!existing) {
    return {
      room_id: roomId,
      inherit_global: true,
      opening_hours: DEFAULT_OPENING_HOURS,
      min_lead_time_hours: cfg.default_min_lead_time_hours,
      max_lead_time_days: cfg.default_max_lead_time_days,
      max_duration_hours: cfg.default_max_duration_hours,
      buffer_minutes: cfg.default_buffer_minutes,
      allowed_applicant_categories: [
        'UKM',
        'ORMAWA',
        'MAHASISWA',
        'UNIT_INTERNAL',
      ],
      allow_cross_faculty: true,
      requires_ditmawa_proof_on_acc: false,
      required_documents: [
        {
          kind: 'surat_permohonan',
          label: 'Surat Permohonan Peminjaman',
          required: true,
          allowed_mime_types: cfg.allowed_document_mime_types,
          max_size_bytes: cfg.max_upload_size_mb * 1024 * 1024,
          stage: 'INITIAL',
        },
      ],
      version: 1,
      updated_at: cfg.updated_at,
    };
  }

  if (!existing.inherit_global) {
    return existing;
  }

  return {
    ...existing,
    min_lead_time_hours: cfg.default_min_lead_time_hours,
    max_lead_time_days: cfg.default_max_lead_time_days,
    max_duration_hours: cfg.default_max_duration_hours,
    buffer_minutes: cfg.default_buffer_minutes,
  };
}

export function isWithinOpeningHours(
  policy: RoomPolicy,
  startIso: string,
  endIso: string,
): { valid: boolean; reason?: string } {
  const startParts = extractWibDateAndTime(startIso);
  const endParts = extractWibDateAndTime(endIso);
  if (!startParts || !endParts) {
    return { valid: false, reason: 'Format waktu mulai atau selesai tidak valid.' };
  }
  if (startParts.date !== endParts.date) {
    return {
      valid: false,
      reason: 'Peminjaman harus berada pada hari yang sama dalam zona waktu WIB.',
    };
  }

  const dow = getWibDayOfWeek(startParts.date);
  const window = policy.opening_hours.find((w) => w.day_of_week === dow);
  if (!window || !window.is_open) {
    return {
      valid: false,
      reason: 'Ruangan tutup pada hari yang dipilih.',
    };
  }

  if (startParts.time < window.open_time || endParts.time > window.close_time) {
    return {
      valid: false,
      reason: `Jadwal berada di luar jam operasional ruangan (${window.open_time}–${window.close_time} WIB).`,
    };
  }

  return { valid: true };
}

export function findFixedOverlaps(
  db: AlurRuangDb,
  roomId: string,
  startIso: string,
  endIso: string,
  options?: {
    excludeCalendarEntryId?: string;
    excludeApplicationId?: string;
    bufferMinutesOverride?: number;
  },
): CalendarEntry[] {
  const policy = getEffectiveRoomPolicy(db, roomId);
  const buffer = options?.bufferMinutesOverride ?? policy.buffer_minutes;

  return db.calendarEntries.filter((entry) => {
    if (entry.room_id !== roomId) return false;
    if (entry.status !== 'CONFIRMED' && entry.status !== 'ACTIVE_BLOCK') {
      return false;
    }
    if (options?.excludeCalendarEntryId && entry.id === options.excludeCalendarEntryId) {
      return false;
    }
    if (
      options?.excludeApplicationId &&
      entry.application_id === options.excludeApplicationId
    ) {
      return false;
    }
    return intervalsOverlap(startIso, endIso, entry.start_iso, entry.end_iso, buffer);
  });
}

export function isActivePendingDemand(
  app: Application,
  nowIso?: string,
): boolean {
  if (app.request_lifecycle !== 'ACTIVE') return false;
  if (
    app.booking_status === 'CONFIRMED' ||
    app.booking_status === 'CANCELLED' ||
    app.booking_status === 'REJECTED' ||
    app.letter_status === 'REJECTED'
  ) {
    return false;
  }
  // BR15: expired pending applications exit active demand
  if (isPastEndTime(app.end_iso, nowIso)) return false;
  return true;
}

export function findActivePendingOverlaps(
  db: AlurRuangDb,
  roomId: string,
  startIso: string,
  endIso: string,
  excludeApplicationId?: string,
  nowIso?: string,
): Application[] {
  const policy = getEffectiveRoomPolicy(db, roomId);
  return db.applications.filter((app) => {
    if (app.room_id !== roomId) return false;
    if (excludeApplicationId && app.id === excludeApplicationId) return false;
    if (!isActivePendingDemand(app, nowIso)) return false;
    return intervalsOverlap(
      startIso,
      endIso,
      app.start_iso,
      app.end_iso,
      policy.buffer_minutes,
    );
  });
}

export interface SlotValidationInput {
  room_id: string;
  start_iso: string;
  end_iso: string;
  participant_count: number;
  required_amenities: string[];
  applicant_category: ApplicantCategory;
  origin_unit_id?: string;
  exclude_application_id?: string;
  skip_lead_time_check?: boolean;
  skip_past_check?: boolean;
  now_iso?: string;
}

export interface SlotValidationResult {
  feasible: boolean;
  reasons: string[];
  field_errors: Record<string, string>;
  fixed_overlaps: CalendarEntry[];
  pending_overlaps: Application[];
  room: Room | null;
  policy: RoomPolicy | null;
}

export function validateSlotAndPolicy(
  db: AlurRuangDb,
  input: SlotValidationInput,
): SlotValidationResult {
  const reasons: string[] = [];
  const field_errors: Record<string, string> = {};

  const room = db.rooms.find((r) => r.id === input.room_id) ?? null;
  if (!room) {
    reasons.push('Ruangan yang dipilih tidak ditemukan.');
    field_errors.room_id = 'Ruangan tidak ditemukan.';
    return {
      feasible: false,
      reasons,
      field_errors,
      fixed_overlaps: [],
      pending_overlaps: [],
      room: null,
      policy: null,
    };
  }

  const building = db.buildings.find((b) => b.id === room.building_id);
  if (!room.is_active || !room.is_bookable || !building || !building.is_active) {
    reasons.push('Ruangan atau gedung sedang tidak aktif atau tidak dapat dipinjam.');
    field_errors.room_id = 'Ruangan tidak aktif atau tidak tersedia untuk peminjaman.';
  }

  const policy = getEffectiveRoomPolicy(db, room.id);
  const startMs = Date.parse(input.start_iso);
  const endMs = Date.parse(input.end_iso);
  const nowMs = input.now_iso ? Date.parse(input.now_iso) : Date.now();

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
    reasons.push('Waktu selesai harus lebih akhir daripada waktu mulai.');
    field_errors.end_iso = 'Waktu selesai harus lebih akhir daripada waktu mulai.';
  } else {
    if (!input.skip_past_check && startMs <= nowMs) {
      reasons.push('Waktu mulai peminjaman tidak boleh berada di masa lalu.');
      field_errors.start_iso = 'Pilih tanggal dan waktu di masa mendatang.';
    }

    const durationHours = (endMs - startMs) / (60 * 60 * 1000);
    if (durationHours > policy.max_duration_hours) {
      reasons.push(
        `Durasi kegiatan melebihi batas maksimum ruangan (${policy.max_duration_hours} jam).`,
      );
      field_errors.end_iso = `Durasi maksimal untuk ruangan ini adalah ${policy.max_duration_hours} jam.`;
    }

    if (!input.skip_lead_time_check) {
      const leadHours = (startMs - nowMs) / (60 * 60 * 1000);
      if (leadHours < policy.min_lead_time_hours) {
        reasons.push(
          `Pengajuan minimal dilakukan ${policy.min_lead_time_hours} jam sebelum kegiatan dimulai.`,
        );
        field_errors.start_iso = `Batas waktu minimal pengajuan adalah ${policy.min_lead_time_hours} jam sebelumnya.`;
      }
      const leadDays = leadHours / 24;
      if (leadDays > policy.max_lead_time_days) {
        reasons.push(
          `Pengajuan melebihi batas maksimum ${policy.max_lead_time_days} hari ke depan.`,
        );
        field_errors.start_iso = `Peminjaman hanya dapat diajukan hingga ${policy.max_lead_time_days} hari ke depan.`;
      }
    }

    const openCheck = isWithinOpeningHours(policy, input.start_iso, input.end_iso);
    if (!openCheck.valid && openCheck.reason) {
      reasons.push(openCheck.reason);
      field_errors.start_iso = openCheck.reason;
    }
  }

  if (input.participant_count < 1 || input.participant_count > room.capacity) {
    const msg = `Jumlah peserta (${input.participant_count} orang) melebihi kapasitas ruangan (${room.capacity} orang).`;
    reasons.push(msg);
    field_errors.participant_count = msg;
  }

  const missingAmenities = input.required_amenities.filter(
    (req) => !room.amenities.includes(req),
  );
  if (missingAmenities.length > 0) {
    const msg = `Ruangan tidak memiliki fasilitas wajib: ${missingAmenities.join(', ')}.`;
    reasons.push(msg);
    field_errors.required_amenities = msg;
  }

  if (!policy.allowed_applicant_categories.includes(input.applicant_category)) {
    const msg = 'Kategori pemohon tidak termasuk kategori yang diizinkan pada ruangan ini.';
    reasons.push(msg);
    field_errors.applicant_category = msg;
  }

  if (room.facility_type === 'FACULTY' && !policy.allow_cross_faculty) {
    const origin = input.origin_unit_id?.trim() ?? '';
    if (!origin) {
      const msg =
        'Ruangan ini membatasi peminjaman untuk unit/fakultas pemilik. Pilih fakultas/unit asal pemohon.';
      reasons.push(msg);
      field_errors.origin_unit_id = msg;
    } else if (origin !== room.owner_unit_id) {
      const msg =
        'Ruangan ini tidak mengizinkan peminjaman lintas fakultas/unit asal.';
      reasons.push(msg);
      field_errors.origin_unit_id = msg;
    }
  }

  const fixedOverlaps =
    Number.isFinite(startMs) && Number.isFinite(endMs) && startMs < endMs
      ? findFixedOverlaps(db, room.id, input.start_iso, input.end_iso, {
          excludeApplicationId: input.exclude_application_id,
        })
      : [];

  if (fixedOverlaps.length > 0) {
    const msg =
      'Slot waktu yang dipilih bertabrakan dengan jadwal terkonfirmasi, blokir, atau jadwal eksternal.';
    reasons.push(msg);
    field_errors.start_iso = msg;
  }

  const pendingOverlaps =
    Number.isFinite(startMs) && Number.isFinite(endMs) && startMs < endMs
      ? findActivePendingOverlaps(
          db,
          room.id,
          input.start_iso,
          input.end_iso,
          input.exclude_application_id,
          input.now_iso,
        )
      : [];

  return {
    feasible: reasons.length === 0,
    reasons,
    field_errors,
    fixed_overlaps: fixedOverlaps,
    pending_overlaps: pendingOverlaps,
    room,
    policy,
  };
}

export interface PublicAvailabilityEntry {
  id: string;
  room_id: string;
  room_name: string;
  building_id: string;
  start_iso: string;
  end_iso: string;
  timezone: 'Asia/Jakarta';
  state: 'CONFIRMED' | 'BLOCKED' | 'PENDING';
  pending_count: number;
  label_public: string;
}

/**
 * Anonymous public availability projection: strictly NO applicant name, NIM,
 * email, event title, or internal notes.
 */
export function buildPublicAvailability(
  db: AlurRuangDb,
  params: {
    room_id?: string;
    building_id?: string;
    date_from: string;
    date_to: string;
  },
): {
  timezone: 'Asia/Jakarta';
  fetched_at: string;
  entries: PublicAvailabilityEntry[];
} {
  const fromMs = Date.parse(params.date_from);
  const toMs = Date.parse(params.date_to);
  const roomMap = new Map(db.rooms.map((r) => [r.id, r]));

  const entries: PublicAvailabilityEntry[] = [];

  // Fixed occupancy (CONFIRMED / BLOCK / EXTERNAL) — redacted to status only
  for (const cal of db.calendarEntries) {
    if (cal.status !== 'CONFIRMED' && cal.status !== 'ACTIVE_BLOCK') continue;
    const room = roomMap.get(cal.room_id);
    if (!room || !room.is_active) continue;
    if (params.room_id && cal.room_id !== params.room_id) continue;
    if (params.building_id && cal.building_id !== params.building_id) continue;
    if (
      Number.isFinite(fromMs) &&
      Number.isFinite(toMs) &&
      !intervalsOverlap(cal.start_iso, cal.end_iso, params.date_from, params.date_to, 0)
    ) {
      continue;
    }

    const isBlock = cal.source_type === 'BLOCK';
    entries.push({
      id: `pub_${cal.id}`,
      room_id: cal.room_id,
      room_name: room.name,
      building_id: cal.building_id,
      start_iso: cal.start_iso,
      end_iso: cal.end_iso,
      timezone: 'Asia/Jakarta',
      state: isBlock ? 'BLOCKED' : 'CONFIRMED',
      pending_count: 0,
      label_public: isBlock
        ? cal.reason_public || 'Tidak tersedia'
        : 'Terpesan',
    });
  }

  // Active non-expired pending demand aggregated by (room_id, start_iso, end_iso)
  const pendingClusters = new Map<
    string,
    { room: Room; start_iso: string; end_iso: string; count: number }
  >();

  for (const app of db.applications) {
    if (!isActivePendingDemand(app)) continue;
    const room = roomMap.get(app.room_id);
    if (!room || !room.is_active) continue;
    if (params.room_id && app.room_id !== params.room_id) continue;
    if (params.building_id && app.building_id !== params.building_id) continue;
    if (
      Number.isFinite(fromMs) &&
      Number.isFinite(toMs) &&
      !intervalsOverlap(app.start_iso, app.end_iso, params.date_from, params.date_to, 0)
    ) {
      continue;
    }

    const key = `${app.room_id}|${app.start_iso}|${app.end_iso}`;
    const existing = pendingClusters.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      pendingClusters.set(key, {
        room,
        start_iso: app.start_iso,
        end_iso: app.end_iso,
        count: 1,
      });
    }
  }

  let idx = 0;
  for (const cluster of pendingClusters.values()) {
    idx += 1;
    entries.push({
      id: `pub_pend_${idx}`,
      room_id: cluster.room.id,
      room_name: cluster.room.name,
      building_id: cluster.room.building_id,
      start_iso: cluster.start_iso,
      end_iso: cluster.end_iso,
      timezone: 'Asia/Jakarta',
      state: 'PENDING',
      pending_count: cluster.count,
      label_public: `Ada ${cluster.count} pengajuan bersaing`,
    });
  }

  entries.sort((a, b) => Date.parse(a.start_iso) - Date.parse(b.start_iso));

  return {
    timezone: 'Asia/Jakarta',
    fetched_at: new Date().toISOString(),
    entries,
  };
}
