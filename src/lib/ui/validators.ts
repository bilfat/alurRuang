// Form validation schemas following PRD §15.
// Note: These are client-side MVP defaults; server policy remains authoritative.

import { z } from 'zod';

const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const applicantSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, 'Nama pemohon minimal 2 karakter.')
      .max(120, 'Nama pemohon maksimal 120 karakter.'),
    identity_number: z
      .string()
      .trim()
      .max(40, 'Nomor identitas maksimal 40 karakter.')
      .optional()
      .or(z.literal('')),
    category: z.enum(
      ['UKM', 'ORMAWA', 'MAHASISWA_MANDIRI', 'MAHASISWA', 'UNIT_INTERNAL'],
      {
        message: 'Pilih kategori pemohon yang valid.',
      },
    ),
    origin_unit_id: z
      .string()
      .trim()
      .max(64, 'Identitas unit asal tidak valid.')
      .optional()
      .or(z.literal('')),
    organization_name: z
      .string()
      .trim()
      .max(160, 'Nama organisasi/unit maksimal 160 karakter.')
      .optional()
      .or(z.literal('')),
    email: z
      .string()
      .trim()
      .email('Format alamat email tidak valid.')
      .max(254, 'Alamat email maksimal 254 karakter.'),
    phone_number: z
      .string()
      .trim()
      .max(25, 'Nomor kontak maksimal 25 karakter.')
      .regex(/^[+0-9\s()-]*$/, 'Nomor kontak hanya boleh memuat angka, spasi, +, -, atau tanda kurung.')
      .optional()
      .or(z.literal('')),
  })
  .superRefine((val, ctx) => {
    if (
      (val.category === 'UKM' ||
        val.category === 'ORMAWA' ||
        val.category === 'UNIT_INTERNAL') &&
      (!val.organization_name || val.organization_name.trim().length < 2)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['organization_name'],
        message: 'Nama organisasi atau unit wajib diisi untuk kategori ini.',
      });
    }
  });

export const eventSchema = z
  .object({
    room_id: z.string().trim().min(1, 'Pilih ruangan atau fasilitas terlebih dahulu.'),
    event_name: z
      .string()
      .trim()
      .min(3, 'Nama kegiatan minimal 3 karakter.')
      .max(160, 'Nama kegiatan maksimal 160 karakter.'),
    event_category: z.enum(
      ['SEMINAR', 'WORKSHOP', 'LOMBA', 'RAPAT', 'KEGIATAN_MAHASISWA', 'LAINNYA'],
      { message: 'Pilih jenis kegiatan yang sesuai.' },
    ),
    event_description: z
      .string()
      .trim()
      .min(10, 'Tujuan dan deskripsi kegiatan minimal 10 karakter.')
      .max(2000, 'Tujuan dan deskripsi kegiatan maksimal 2000 karakter.'),
    participant_count: z.coerce
      .number({ message: 'Jumlah peserta harus berupa angka.' })
      .int('Jumlah peserta harus berupa bilangan bulat.')
      .min(1, 'Jumlah peserta minimal 1 orang.'),
    required_amenities: z.array(z.string().trim().min(1)).default([]),
    start_iso: z
      .string()
      .trim()
      .regex(ISO_DATETIME_REGEX, 'Waktu mulai harus berupa tanggal dan jam yang valid.'),
    end_iso: z
      .string()
      .trim()
      .regex(ISO_DATETIME_REGEX, 'Waktu selesai harus berupa tanggal dan jam yang valid.'),
    notes: z
      .string()
      .trim()
      .max(1000, 'Catatan tambahan maksimal 1000 karakter.')
      .optional()
      .or(z.literal('')),
    time_flexible: z.boolean().default(false),
    earliest_start_iso: z.string().trim().optional().nullable(),
    latest_end_iso: z.string().trim().optional().nullable(),
    room_flexible: z.boolean().default(false),
    candidate_room_ids: z.array(z.string().trim()).default([]),
    consent_accepted: z.boolean().refine((v) => v === true, {
      message: 'Anda wajib menyetujui pernyataan privasi dan ketentuan penggunaan.',
    }),
  })
  .superRefine((val, ctx) => {
    const startMs = Date.parse(val.start_iso);
    const endMs = Date.parse(val.end_iso);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
      ctx.addIssue({
        code: 'custom',
        path: ['end_iso'],
        message: 'Waktu selesai harus lebih akhir daripada waktu mulai.',
      });
    }

    if (val.time_flexible) {
      const earliestMs = val.earliest_start_iso
        ? Date.parse(val.earliest_start_iso)
        : Number.NaN;
      const latestMs = val.latest_end_iso
        ? Date.parse(val.latest_end_iso)
        : Number.NaN;
      if (!Number.isFinite(earliestMs) || !Number.isFinite(latestMs) || earliestMs >= latestMs) {
        ctx.addIssue({
          code: 'custom',
          path: ['latest_end_iso'],
          message: 'Rentang fleksibilitas waktu tidak valid.',
        });
      }
    }
  });

export const buildingSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode gedung minimal 2 karakter.')
    .max(32, 'Kode gedung maksimal 32 karakter.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Kode gedung hanya boleh memuat huruf, angka, tanda hubung, atau garis bawah.'),
  name: z
    .string()
    .trim()
    .min(3, 'Nama gedung minimal 3 karakter.')
    .max(140, 'Nama gedung maksimal 140 karakter.'),
  location: z
    .string()
    .trim()
    .min(3, 'Lokasi gedung minimal 3 karakter.')
    .max(200, 'Lokasi gedung maksimal 200 karakter.'),
  description: z
    .string()
    .trim()
    .min(10, 'Deskripsi gedung minimal 10 karakter.')
    .max(1500, 'Deskripsi gedung maksimal 1500 karakter.'),
  photo_url: z.string().trim().optional().nullable(),
  photo_alt: z.string().trim().max(180, 'Teks alternatif foto maksimal 180 karakter.').optional().nullable(),
  is_active: z.boolean().default(true),
});

export const roomSchema = z.object({
  building_id: z.string().trim().min(1, 'Gedung wajib dipilih.'),
  code: z
    .string()
    .trim()
    .min(2, 'Kode ruangan minimal 2 karakter.')
    .max(32, 'Kode ruangan maksimal 32 karakter.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Kode ruangan hanya boleh memuat huruf, angka, tanda hubung, atau garis bawah.'),
  name: z
    .string()
    .trim()
    .min(3, 'Nama ruangan minimal 3 karakter.')
    .max(140, 'Nama ruangan maksimal 140 karakter.'),
  capacity: z.coerce
    .number({ message: 'Kapasitas harus berupa angka.' })
    .int('Kapasitas harus berupa bilangan bulat.')
    .min(1, 'Kapasitas minimal 1 orang.')
    .max(50000, 'Kapasitas melebihi batas wajar.'),
  amenities: z.array(z.string().trim().min(1)).default([]),
  floor: z.string().trim().max(40, 'Informasi lantai maksimal 40 karakter.').optional().or(z.literal('')),
  location_detail: z.string().trim().max(200, 'Detail lokasi maksimal 200 karakter.').optional().or(z.literal('')),
  description: z
    .string()
    .trim()
    .min(10, 'Deskripsi ruangan minimal 10 karakter.')
    .max(1500, 'Deskripsi ruangan maksimal 1500 karakter.'),
  photo_url: z.string().trim().optional().nullable(),
  photo_alt: z.string().trim().max(180, 'Teks alternatif foto maksimal 180 karakter.').optional().nullable(),
  is_bookable: z.boolean().default(true),
  is_active: z.boolean().default(true),
});

const openingHourWindowSchema = z
  .object({
    day_of_week: z.union([
      z.literal(0),
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.literal(6),
    ]),
    is_open: z.boolean(),
    open_time: z.string().regex(TIME_HH_MM_REGEX, 'Format jam buka harus HH:mm.'),
    close_time: z.string().regex(TIME_HH_MM_REGEX, 'Format jam tutup harus HH:mm.'),
  })
  .superRefine((val, ctx) => {
    if (val.is_open && val.open_time >= val.close_time) {
      ctx.addIssue({
        code: 'custom',
        path: ['close_time'],
        message: 'Jam tutup harus lebih akhir daripada jam buka.',
      });
    }
  });

export const roomPolicySchema = z.object({
  inherit_global: z.boolean().default(false),
  opening_hours: z.array(openingHourWindowSchema).length(7, 'Jam operasional wajib mencakup 7 hari.'),
  min_lead_time_hours: z.coerce
    .number()
    .int('Lead time minimum harus bilangan bulat.')
    .min(0, 'Lead time minimum tidak boleh negatif.'),
  max_lead_time_days: z.coerce
    .number()
    .int('Batas pengajuan maksimum harus bilangan bulat.')
    .min(1, 'Batas pengajuan maksimum minimal 1 hari.'),
  max_duration_hours: z.coerce
    .number()
    .min(0.5, 'Durasi maksimum minimal 0,5 jam.')
    .max(24, 'Durasi maksimum dalam satu hari tidak melebihi 24 jam.'),
  buffer_minutes: z.coerce
    .number()
    .int('Jeda antar kegiatan harus bilangan bulat.')
    .min(0, 'Jeda antar kegiatan tidak boleh negatif.')
    .max(240, 'Jeda antar kegiatan maksimal 240 menit.'),
  allowed_applicant_categories: z
    .array(z.enum(['UKM', 'ORMAWA', 'MAHASISWA', 'UNIT_INTERNAL']))
    .min(1, 'Pilih minimal satu kategori pemohon yang diizinkan.'),
  allow_cross_faculty: z.boolean().default(false),
  requires_ditmawa_proof_on_acc: z.boolean().default(false),
});

export const blockSchema = z
  .object({
    room_id: z.string().trim().min(1, 'Ruangan wajib dipilih.'),
    start_iso: z
      .string()
      .trim()
      .regex(ISO_DATETIME_REGEX, 'Waktu mulai blokir tidak valid.'),
    end_iso: z
      .string()
      .trim()
      .regex(ISO_DATETIME_REGEX, 'Waktu selesai blokir tidak valid.'),
    block_category: z.enum(['MAINTENANCE', 'KULIAH', 'INTERNAL_EVENT', 'OTHER'], {
      message: 'Pilih kategori blokir jadwal.',
    }),
    reason_public: z
      .string()
      .trim()
      .max(200, 'Alasan publik maksimal 200 karakter.')
      .optional()
      .or(z.literal('')),
    reason_internal: z
      .string()
      .trim()
      .min(5, 'Alasan internal minimal 5 karakter.')
      .max(1000, 'Alasan internal maksimal 1000 karakter.'),
  })
  .superRefine((val, ctx) => {
    const startMs = Date.parse(val.start_iso);
    const endMs = Date.parse(val.end_iso);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
      ctx.addIssue({
        code: 'custom',
        path: ['end_iso'],
        message: 'Waktu selesai blokir harus lebih akhir daripada waktu mulai.',
      });
    }
  });

export const externalScheduleSchema = z
  .object({
    room_id: z.string().trim().min(1, 'Ruangan wajib dipilih.'),
    start_iso: z
      .string()
      .trim()
      .regex(ISO_DATETIME_REGEX, 'Waktu mulai jadwal eksternal tidak valid.'),
    end_iso: z
      .string()
      .trim()
      .regex(ISO_DATETIME_REGEX, 'Waktu selesai jadwal eksternal tidak valid.'),
    external_source_ref: z
      .string()
      .trim()
      .min(3, 'Referensi sumber jadwal eksternal minimal 3 karakter.')
      .max(120, 'Referensi sumber maksimal 120 karakter.'),
    external_category: z
      .string()
      .trim()
      .min(2, 'Kategori jadwal eksternal wajib diisi.')
      .max(80, 'Kategori maksimal 80 karakter.'),
    reason_internal: z
      .string()
      .trim()
      .min(5, 'Keterangan jadwal internal minimal 5 karakter.')
      .max(1000, 'Keterangan maksimal 1000 karakter.'),
  })
  .superRefine((val, ctx) => {
    const startMs = Date.parse(val.start_iso);
    const endMs = Date.parse(val.end_iso);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
      ctx.addIssue({
        code: 'custom',
        path: ['end_iso'],
        message: 'Waktu selesai harus lebih akhir daripada waktu mulai.',
      });
    }
  });

export const decisionSchema = z
  .object({
    action: z.enum([
      'APPROVE',
      'CONFIRM',
      'APPROVE_ATOMIC',
      'REQUEST_REVISION',
      'REJECT',
      'APPROVE_CANCELLATION',
      'DENY_CANCELLATION',
      'CANCEL_OPERATIONAL',
    ]),
    reason_public: z
      .string()
      .trim()
      .max(1000, 'Catatan publik maksimal 1000 karakter.')
      .optional()
      .or(z.literal('')),
    reason_internal: z
      .string()
      .trim()
      .max(1000, 'Catatan internal maksimal 1000 karakter.')
      .optional()
      .or(z.literal('')),
    requested_revision_fields: z.array(z.string().trim().min(1)).default([]),
    checklist_confirmed: z.boolean().default(false),
    expected_version: z.number().int().min(1),
  })
  .superRefine((val, ctx) => {
    const requiresReason =
      val.action === 'REQUEST_REVISION' ||
      val.action === 'REJECT' ||
      val.action === 'DENY_CANCELLATION' ||
      val.action === 'CANCEL_OPERATIONAL';

    if (requiresReason && (!val.reason_public || val.reason_public.trim().length < 5)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason_public'],
        message: 'Alasan keputusan untuk pemohon minimal 5 karakter.',
      });
    }

    if (
      val.action === 'REQUEST_REVISION' &&
      val.requested_revision_fields.length === 0
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['requested_revision_fields'],
        message: 'Pilih minimal satu bagian atau dokumen yang perlu direvisi.',
      });
    }

    const requiresChecklist =
      val.action === 'APPROVE' ||
      val.action === 'CONFIRM' ||
      val.action === 'APPROVE_ATOMIC';

    if (requiresChecklist && !val.checklist_confirmed) {
      ctx.addIssue({
        code: 'custom',
        path: ['checklist_confirmed'],
        message: 'Konfirmasikan pemeriksaan kelengkapan sebelum menyetujui.',
      });
    }
  });

export type ApplicantFormValues = z.infer<typeof applicantSchema>;
export type EventFormValues = z.infer<typeof eventSchema>;
export type BuildingFormValues = z.infer<typeof buildingSchema>;
export type RoomFormValues = z.infer<typeof roomSchema>;
export type RoomPolicyFormValues = z.infer<typeof roomPolicySchema>;
export type BlockFormValues = z.infer<typeof blockSchema>;
export type ExternalScheduleFormValues = z.infer<typeof externalScheduleSchema>;
export type DecisionFormValues = z.infer<typeof decisionSchema>;
