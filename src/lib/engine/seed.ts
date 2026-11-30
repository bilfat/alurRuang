// Deterministic synthetic seed dataset covering all 24 statuses, 12 workflows,
// 5-event GSG conflict scenario, orphan building, inactive room, duplicate tracking pair,
// past-end confirmed booking, open/expired offers, blocks, external schedules, and audit logs.
// PRD Ref: §8, §16.4; Design Ref: §8
// NOTE: Zero PRD markers allowed in any visible title, description, or public reason.

import type {
  AdminAccount,
  AlternativeOffer,
  Application,
  ApplicationDocument,
  ApplicationRevision,
  AuditLogEntry,
  Building,
  CalendarEntry,
  DecisionRecord,
  GlobalConfig,
  Room,
  RoomPolicy,
  Unit,
} from '@/types/domain';
import type { AlurRuangDb } from './db';
import { DB_SCHEMA_VERSION } from './db';
import {
  hashPasswordSync,
  hashTokenSync,
  type ActivationTokenRecord,
  type AdminCredentialRecord,
  type GuestTokenRecord,
} from './auth';
import { DEFAULT_OPENING_HOURS } from './availability';
import {
  createImportedLogasCatalog,
  LOGAS_COMPAT_BUILDING_PHOTOS,
  LOGAS_COMPAT_ROOM_PHOTOS,
} from './logas-catalog';

/**
 * Deterministic test credentials (documented ONLY in docs/seed-credentials.md,
 * NEVER rendered in UI).
 */
export const SEED_CREDENTIALS = {
  superAdmin: {
    email: 'superadmin@simulasi.alurruang.id',
    password: 'AlurRuang#Super2026',
  },
  ditmawa: {
    email: 'ditmawa@simulasi.alurruang.id',
    password: 'AlurRuang#Ditmawa2026',
  },
  logasCoordinator: {
    email: 'logas.koordinator@simulasi.alurruang.id',
    password: 'AlurRuang#Logas2026',
  },
  logasGsg: {
    email: 'logas.gsg@simulasi.alurruang.id',
    password: 'AlurRuang#Gsg2026',
  },
  facultyFif: {
    email: 'fakultas.fif@simulasi.alurruang.id',
    password: 'AlurRuang#Fif2026',
  },
  facultyFeb: {
    email: 'fakultas.feb@simulasi.alurruang.id',
    password: 'AlurRuang#Feb2026',
  },
  logasInvited: {
    email: 'logas.baru@simulasi.alurruang.id',
    password: '',
  },
} as const;

export const SEED_ACTIVATION_TOKEN =
  '9a4f7c2e1b8d6053c9e2a1f4b7d80562e3c1a9f0';

/**
 * Deterministic 128-bit (32 hex chars) private guest access codes for seeded applications.
 * Stored ONLY as SHA-256 hashes inside the engine DB.
 */
export const SEED_GUEST_CODES: Record<string, string> = {
  'app-01': 'a1b2c3d4e5f60718293a4b5c6d7e8f01',
  'app-02': 'a1b2c3d4e5f60718293a4b5c6d7e8f02',
  'app-03': 'a1b2c3d4e5f60718293a4b5c6d7e8f03',
  'app-04': 'a1b2c3d4e5f60718293a4b5c6d7e8f04',
  'app-05': 'a1b2c3d4e5f60718293a4b5c6d7e8f05',
  'app-06': 'a1b2c3d4e5f60718293a4b5c6d7e8f06',
  'app-07': 'a1b2c3d4e5f60718293a4b5c6d7e8f07',
  'app-08': 'a1b2c3d4e5f60718293a4b5c6d7e8f08',
  'app-09': 'a1b2c3d4e5f60718293a4b5c6d7e8f09',
  'app-gsg-a': 'b1c2d3e4f5061728394a5b6c7d8e9f01',
  'app-gsg-b': 'b1c2d3e4f5061728394a5b6c7d8e9f02',
  'app-gsg-c': 'b1c2d3e4f5061728394a5b6c7d8e9f03',
  'app-gsg-d': 'b1c2d3e4f5061728394a5b6c7d8e9f04',
  'app-gsg-e': 'b1c2d3e4f5061728394a5b6c7d8e9f05',
  'app-15': 'c1d2e3f405162738495a6b7c8d9e0f01',
  'app-16': 'c1d2e3f405162738495a6b7c8d9e0f02',
  'app-17': 'c1d2e3f405162738495a6b7c8d9e0f03',
  'app-18': 'c1d2e3f405162738495a6b7c8d9e0f04',
  'app-19': 'd1e2f30415263748596a7b8c9d0e1f01',
  'app-20': 'd1e2f30415263748596a7b8c9d0e1f02',
  'app-21': 'd1e2f30415263748596a7b8c9d0e1f03',
  'app-22': 'd1e2f30415263748596a7b8c9d0e1f04',
  'app-23': 'd1e2f30415263748596a7b8c9d0e1f05',
};

function wibDateOffset(daysOffset: number): string {
  const target = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '12';
  const d = parts.find((p) => p.type === 'day')?.value ?? '15';
  return `${y}-${m}-${d}`;
}

function wibIso(daysOffset: number, timeHm: string): string {
  return `${wibDateOffset(daysOffset)}T${timeHm}:00+07:00`;
}

function isoHoursOffset(hoursOffset: number): string {
  return new Date(Date.now() + hoursOffset * 60 * 60 * 1000).toISOString();
}

export function createSeedDb(): AlurRuangDb {
  const baseCreated = isoHoursOffset(-72);
  const nowIso = new Date().toISOString();

  const globalConfig: GlobalConfig = {
    id: 'cfg-global',
    default_min_lead_time_hours: 2,
    default_max_lead_time_days: 120,
    default_max_duration_hours: 12,
    default_buffer_minutes: 0,
    default_offer_expiry_hours: 24,
    max_upload_size_mb: 10,
    allowed_document_mime_types: ['application/pdf'],
    consent_policy_version: '2026.1',
    privacy_notice_version: '2026.1',
    enable_public_tracking_summary: true,
    material_change_resets_letter: true,
    official_contact_label:
      'Layanan Peminjaman Ruang Kampus (Ditmawa & LOGAS/ASUS)',
    amenities_catalog: [
      'Proyektor',
      'Sound System',
      'AC',
      'Wi-Fi',
      'Panggung',
      'Papan Tulis',
      'Kursi Lipat',
      'Komputer Lab',
      'Kamera Konferensi',
    ],
    event_categories: [
      { code: 'SEMINAR', label: 'Seminar & Kuliah Umum' },
      { code: 'WORKSHOP', label: 'Pelatihan & Lokakarya' },
      { code: 'LOMBA', label: 'Kompetisi & Lomba' },
      { code: 'RAPAT', label: 'Rapat Koordinasi' },
      { code: 'KEGIATAN_MAHASISWA', label: 'Kegiatan Kemahasiswaan' },
      { code: 'LAINNYA', label: 'Kegiatan Lainnya' },
    ],
    version: 1,
    effective_at: baseCreated,
    updated_at: baseCreated,
  };

  // --- 4 Units ---
  const units: Unit[] = [
    {
      id: 'unit-ditmawa',
      code: 'UNIT-DITMAWA',
      name: 'Direktorat Kemahasiswaan (Ditmawa)',
      type: 'DITMAWA',
      description: 'Unit peninjau administrasi surat peminjaman fasilitas umum.',
      is_active: true,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'unit-logas',
      code: 'UNIT-LOGAS',
      name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      type: 'LOGAS',
      description: 'Pengelola gedung, ruangan, dan jadwal fasilitas umum kampus.',
      is_active: true,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'unit-fif',
      code: 'UNIT-FIF',
      name: 'Fakultas Informatika',
      type: 'FACULTY',
      description: 'Pengelola surat dan ruangan milik Fakultas Informatika.',
      is_active: true,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'unit-feb',
      code: 'UNIT-FEB',
      name: 'Fakultas Ekonomi dan Bisnis',
      type: 'FACULTY',
      description: 'Pengelola surat dan ruangan milik Fakultas Ekonomi dan Bisnis.',
      is_active: true,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
  ];

  // --- 5 Buildings (incl. 1 orphan public building without assigned admin) ---
  const buildings: Building[] = [
    {
      id: 'bld-gsg',
      slug: 'gedung-serba-guna',
      code: 'GSG',
      name: 'Gedung Serba Guna',
      owner_unit_id: 'unit-logas',
      owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      facility_type: 'PUBLIC',
      location: 'Kawasan Pusat Kampus, Sektor Utara',
      description:
        'Gedung serbaguna berkapasitas besar untuk seminar nasional, pameran karya, dan rapat koordinasi lintas organisasi.',
      photo_url: null,
      photo_alt: 'Denah skematis Gedung Serba Guna',
      is_active: true,
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'bld-auditorium',
      slug: 'gedung-auditorium',
      code: 'AUD',
      name: 'Gedung Auditorium',
      owner_unit_id: 'unit-logas',
      owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      facility_type: 'PUBLIC',
      location: 'Kawasan Pusat Kampus, Sektor Timur',
      description:
        'Gedung auditorium dengan tata akustik baik dan ruang seminar pendukung untuk kuliah umum serta lokakarya.',
      photo_url: null,
      photo_alt: 'Denah skematis Gedung Auditorium',
      is_active: true,
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'bld-barat',
      slug: 'gedung-serbaguna-barat',
      code: 'GSB',
      name: 'Gedung Serbaguna Barat',
      owner_unit_id: 'unit-logas',
      owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      facility_type: 'PUBLIC',
      location: 'Kawasan Barat Kampus',
      description:
        'Gedung fasilitas umum baru di kawasan barat yang menunggu penugasan petugas pengelola gedung.',
      photo_url: null,
      photo_alt: 'Denah skematis Gedung Serbaguna Barat',
      is_active: true,
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'bld-fif',
      slug: 'gedung-fakultas-informatika',
      code: 'FIF-G1',
      name: 'Gedung Fakultas Informatika',
      owner_unit_id: 'unit-fif',
      owner_unit_name: 'Fakultas Informatika',
      facility_type: 'FACULTY',
      location: 'Kawasan Akademik Blok A',
      description:
        'Gedung utama Fakultas Informatika dengan laboratorium multimedia, ruang diskusi, dan ruang studio.',
      photo_url: null,
      photo_alt: 'Denah skematis Gedung Fakultas Informatika',
      is_active: true,
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'bld-feb',
      slug: 'gedung-fakultas-ekonomi-bisnis',
      code: 'FEB-G1',
      name: 'Gedung Fakultas Ekonomi & Bisnis',
      owner_unit_id: 'unit-feb',
      owner_unit_name: 'Fakultas Ekonomi dan Bisnis',
      facility_type: 'FACULTY',
      location: 'Kawasan Akademik Blok B',
      description:
        'Gedung utama Fakultas Ekonomi dan Bisnis dengan aula mini dan ruang seminar akademik.',
      photo_url: null,
      photo_alt: 'Denah skematis Gedung Fakultas Ekonomi dan Bisnis',
      is_active: true,
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
  ];

  // --- 9 Rooms (incl. 1 draft/inactive room in FIF) ---
  const rooms: Room[] = [
    {
      id: 'room-gsg-utama',
      slug: 'aula-utama-gsg',
      code: 'GSG-01',
      name: 'Aula Utama GSG',
      building_id: 'bld-gsg',
      building_name: 'Gedung Serba Guna',
      owner_unit_id: 'unit-logas',
      owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      facility_type: 'PUBLIC',
      approval_route: 'PUBLIC_TWO_STAGE',
      floor: 'Lantai 1',
      location_detail: 'Sayap Tengah Gedung Serba Guna',
      description:
        'Aula utama berkapasitas 500 orang dilengkapi panggung, proyektor layar lebar, dan tata suara penuh.',
      capacity: 500,
      amenities: ['Proyektor', 'Sound System', 'AC', 'Panggung', 'Wi-Fi', 'Kursi Lipat'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Aula Utama GSG',
      is_bookable: true,
      is_active: true,
      policy_summary: 'Jalur umum dua tahap (Ditmawa lalu pengelola gedung LOGAS/ASUS).',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'room-gsg-rapat',
      slug: 'ruang-rapat-gsg',
      code: 'GSG-02',
      name: 'Ruang Rapat GSG',
      building_id: 'bld-gsg',
      building_name: 'Gedung Serba Guna',
      owner_unit_id: 'unit-logas',
      owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      facility_type: 'PUBLIC',
      approval_route: 'PUBLIC_TWO_STAGE',
      floor: 'Lantai 2',
      location_detail: 'Sayap Timur Gedung Serba Guna',
      description:
        'Ruang rapat berkapasitas 40 orang untuk koordinasi panitia, pelatihan kecil, dan diskusi organisasi.',
      capacity: 40,
      amenities: ['Proyektor', 'AC', 'Wi-Fi', 'Papan Tulis'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Ruang Rapat GSG',
      is_bookable: true,
      is_active: true,
      policy_summary: 'Jalur umum dua tahap (Ditmawa lalu pengelola gedung LOGAS/ASUS).',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'room-aud-utama',
      slug: 'auditorium-utama',
      code: 'AUD-01',
      name: 'Auditorium Utama',
      building_id: 'bld-auditorium',
      building_name: 'Gedung Auditorium',
      owner_unit_id: 'unit-logas',
      owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      facility_type: 'PUBLIC',
      approval_route: 'PUBLIC_TWO_STAGE',
      floor: 'Lantai 1',
      location_detail: 'Ruang Utama Gedung Auditorium',
      description:
        'Auditorium bertingkat berkapasitas 300 orang dengan sistem audio profesional dan panggung presentasi.',
      capacity: 300,
      amenities: ['Proyektor', 'Sound System', 'AC', 'Panggung', 'Wi-Fi'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Auditorium Utama',
      is_bookable: true,
      is_active: true,
      policy_summary: 'Jalur umum dua tahap (Ditmawa lalu pengelola gedung LOGAS/ASUS).',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'room-aud-sem-a',
      slug: 'ruang-seminar-auditorium-a',
      code: 'AUD-02',
      name: 'Ruang Seminar Auditorium A',
      building_id: 'bld-auditorium',
      building_name: 'Gedung Auditorium',
      owner_unit_id: 'unit-logas',
      owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      facility_type: 'PUBLIC',
      approval_route: 'PUBLIC_TWO_STAGE',
      floor: 'Lantai 2',
      location_detail: 'Koridor Utara Gedung Auditorium',
      description:
        'Ruang seminar modular berkapasitas 80 orang cocok untuk lokakarya, presentasi, dan forum mahasiswa.',
      capacity: 80,
      amenities: ['Proyektor', 'Sound System', 'AC', 'Wi-Fi', 'Papan Tulis'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Ruang Seminar Auditorium A',
      is_bookable: true,
      is_active: true,
      policy_summary: 'Jalur umum dua tahap (Ditmawa lalu pengelola gedung LOGAS/ASUS).',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'room-fif-lab',
      slug: 'lab-multimedia-fif',
      code: 'FIF-101',
      name: 'Lab Multimedia FIF',
      building_id: 'bld-fif',
      building_name: 'Gedung Fakultas Informatika',
      owner_unit_id: 'unit-fif',
      owner_unit_name: 'Fakultas Informatika',
      facility_type: 'FACULTY',
      approval_route: 'FACULTY_ONE_STAGE',
      floor: 'Lantai 1',
      location_detail: 'Sayap Selatan Gedung FIF',
      description:
        'Laboratorium multimedia berkapasitas 45 orang dengan perangkat komputer, proyektor, dan jaringan berkecepatan tinggi.',
      capacity: 45,
      amenities: ['Proyektor', 'AC', 'Wi-Fi', 'Komputer Lab', 'Sound System'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Lab Multimedia FIF',
      is_bookable: true,
      is_active: true,
      policy_summary: 'Jalur fakultas satu tahap langsung ke Kemahasiswaan FIF.',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'room-fif-diskusi',
      slug: 'ruang-diskusi-fif',
      code: 'FIF-202',
      name: 'Ruang Diskusi FIF',
      building_id: 'bld-fif',
      building_name: 'Gedung Fakultas Informatika',
      owner_unit_id: 'unit-fif',
      owner_unit_name: 'Fakultas Informatika',
      facility_type: 'FACULTY',
      approval_route: 'FACULTY_ONE_STAGE',
      floor: 'Lantai 2',
      location_detail: 'Koridor Timur Gedung FIF',
      description:
        'Ruang kolaborasi berkapasitas 30 orang untuk diskusi kelompok, lokakarya kecil, dan sidang internal himpunan.',
      capacity: 30,
      amenities: ['Proyektor', 'AC', 'Wi-Fi', 'Papan Tulis'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Ruang Diskusi FIF',
      is_bookable: true,
      is_active: true,
      policy_summary: 'Jalur fakultas satu tahap langsung ke Kemahasiswaan FIF.',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'room-fif-studio',
      slug: 'ruang-studio-fif',
      code: 'FIF-301',
      name: 'Ruang Studio FIF',
      building_id: 'bld-fif',
      building_name: 'Gedung Fakultas Informatika',
      owner_unit_id: 'unit-fif',
      owner_unit_name: 'Fakultas Informatika',
      facility_type: 'FACULTY',
      approval_route: 'FACULTY_ONE_STAGE',
      floor: 'Lantai 3',
      location_detail: 'Sayap Barat Gedung FIF',
      description:
        'Ruang studio produksi konten yang saat ini berstatus draf dan belum dibuka untuk peminjaman publik.',
      capacity: 25,
      amenities: ['AC', 'Wi-Fi', 'Kamera Konferensi'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Ruang Studio FIF',
      is_bookable: false,
      is_active: false,
      policy_summary: 'Belum dipublikasikan.',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'room-feb-aula',
      slug: 'aula-mini-feb',
      code: 'FEB-101',
      name: 'Aula Mini FEB',
      building_id: 'bld-feb',
      building_name: 'Gedung Fakultas Ekonomi & Bisnis',
      owner_unit_id: 'unit-feb',
      owner_unit_name: 'Fakultas Ekonomi dan Bisnis',
      facility_type: 'FACULTY',
      approval_route: 'FACULTY_ONE_STAGE',
      floor: 'Lantai 1',
      location_detail: 'Lobi Utama Gedung FEB',
      description:
        'Aula mini berkapasitas 120 orang untuk seminar kewirausahaan, kuliah tamu, dan forum bisnis mahasiswa.',
      capacity: 120,
      amenities: ['Proyektor', 'Sound System', 'AC', 'Wi-Fi', 'Panggung'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Aula Mini FEB',
      is_bookable: true,
      is_active: true,
      policy_summary: 'Jalur fakultas satu tahap langsung ke Kemahasiswaan FEB.',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
    {
      id: 'room-feb-seminar',
      slug: 'ruang-seminar-feb',
      code: 'FEB-201',
      name: 'Ruang Seminar FEB',
      building_id: 'bld-feb',
      building_name: 'Gedung Fakultas Ekonomi & Bisnis',
      owner_unit_id: 'unit-feb',
      owner_unit_name: 'Fakultas Ekonomi dan Bisnis',
      facility_type: 'FACULTY',
      approval_route: 'FACULTY_ONE_STAGE',
      floor: 'Lantai 2',
      location_detail: 'Koridor Selatan Gedung FEB',
      description:
        'Ruang seminar berkapasitas 60 orang untuk bedah kasus bisnis, pelatihan, dan pertemuan organisasi.',
      capacity: 60,
      amenities: ['Proyektor', 'AC', 'Wi-Fi', 'Papan Tulis'],
      photo_url: null,
      photo_alt: 'Ilustrasi denah Ruang Seminar FEB',
      is_bookable: true,
      is_active: true,
      policy_summary: 'Jalur fakultas satu tahap langsung ke Kemahasiswaan FEB.',
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
    },
  ];

  // --- Room Policies ---
  const importedLogas = createImportedLogasCatalog(baseCreated);

  for (const bld of buildings) {
    const compatPhoto = LOGAS_COMPAT_BUILDING_PHOTOS[bld.id];
    if (compatPhoto && !bld.photo_url) {
      bld.photo_url = compatPhoto.photo_url;
      bld.photo_alt = compatPhoto.photo_alt;
      bld.source_label = bld.id === 'bld-barat' ? 'SYNTHETIC' : 'LOGAS_TERRAS_IMPORT';
    }
  }
  buildings.push(...importedLogas.buildings);

  for (const rm of rooms) {
    const compatPhoto = LOGAS_COMPAT_ROOM_PHOTOS[rm.id];
    if (compatPhoto && !rm.photo_url) {
      rm.photo_url = compatPhoto.photo_url;
      rm.photo_alt = compatPhoto.photo_alt;
      rm.source_label = 'LOGAS_TERRAS_IMPORT';
    }
  }
  rooms.push(...importedLogas.rooms);

  const importedPublicBuildingIds = importedLogas.buildings.map((b) => b.id);

  const roomPolicies: RoomPolicy[] = rooms.map((room) => ({
    room_id: room.id,
    inherit_global: true,
    opening_hours: DEFAULT_OPENING_HOURS.map((w) => ({ ...w })),
    min_lead_time_hours: globalConfig.default_min_lead_time_hours,
    max_lead_time_days: globalConfig.default_max_lead_time_days,
    max_duration_hours: globalConfig.default_max_duration_hours,
    buffer_minutes: 0,
    allowed_applicant_categories: ['UKM', 'ORMAWA', 'MAHASISWA', 'UNIT_INTERNAL'],
    allow_cross_faculty: true,
    requires_ditmawa_proof_on_acc: false,
    required_documents: [
      {
        kind: 'surat_permohonan',
        label: 'Surat Permohonan Peminjaman',
        description: 'Berkas surat permohonan resmi dalam format PDF.',
        required: true,
        allowed_mime_types: ['application/pdf'],
        max_size_bytes: 10 * 1024 * 1024,
        stage: 'INITIAL',
      },
      {
        kind: 'proposal',
        label: 'Proposal atau Kerangka Acara',
        description: 'Dokumen opsional yang menjelaskan susunan dan tujuan kegiatan.',
        required: false,
        allowed_mime_types: ['application/pdf'],
        max_size_bytes: 10 * 1024 * 1024,
        stage: 'INITIAL',
      },
    ],
    version: 1,
    updated_at: baseCreated,
  }));

  // --- 6 Active Admin Accounts + 1 Invited Account ---
  const adminAccounts: AdminAccount[] = [
    {
      id: 'acc-super-1',
      full_name: 'Raka Pradana',
      email: SEED_CREDENTIALS.superAdmin.email,
      role: 'SUPER_ADMIN',
      is_active: true,
      activation_pending: false,
      assignment: {
        id: 'asg-super-1',
        admin_account_id: 'acc-super-1',
        role: 'SUPER_ADMIN',
        unit_ids: [],
        building_ids: [],
        can_create_public_buildings: false,
        version: 1,
        updated_at: baseCreated,
      },
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
      last_login_at: isoHoursOffset(-4),
    },
    {
      id: 'acc-ditmawa-1',
      full_name: 'Siti Rahmawati',
      email: SEED_CREDENTIALS.ditmawa.email,
      role: 'DITMAWA',
      is_active: true,
      activation_pending: false,
      assignment: {
        id: 'asg-ditmawa-1',
        admin_account_id: 'acc-ditmawa-1',
        role: 'DITMAWA',
        unit_ids: ['unit-ditmawa'],
        building_ids: [],
        can_create_public_buildings: false,
        version: 1,
        updated_at: baseCreated,
      },
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
      last_login_at: isoHoursOffset(-3),
    },
    {
      id: 'acc-logas-coord',
      full_name: 'Budi Santoso',
      email: SEED_CREDENTIALS.logasCoordinator.email,
      role: 'LOGAS',
      is_active: true,
      activation_pending: false,
      assignment: {
        id: 'asg-logas-coord',
        admin_account_id: 'acc-logas-coord',
        role: 'LOGAS',
        unit_ids: ['unit-logas'],
        building_ids: ['bld-gsg', 'bld-auditorium', ...importedPublicBuildingIds],
        can_create_public_buildings: true,
        version: 1,
        updated_at: baseCreated,
      },
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
      last_login_at: isoHoursOffset(-2),
    },
    {
      id: 'acc-logas-gsg',
      full_name: 'Dedi Kurniawan',
      email: SEED_CREDENTIALS.logasGsg.email,
      role: 'LOGAS',
      is_active: true,
      activation_pending: false,
      assignment: {
        id: 'asg-logas-gsg',
        admin_account_id: 'acc-logas-gsg',
        role: 'LOGAS',
        unit_ids: ['unit-logas'],
        building_ids: ['bld-gsg'],
        can_create_public_buildings: false,
        version: 1,
        updated_at: baseCreated,
      },
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
      last_login_at: isoHoursOffset(-5),
    },
    {
      id: 'acc-faculty-fif',
      full_name: 'Nadia Kusuma',
      email: SEED_CREDENTIALS.facultyFif.email,
      role: 'FACULTY',
      is_active: true,
      activation_pending: false,
      assignment: {
        id: 'asg-faculty-fif',
        admin_account_id: 'acc-faculty-fif',
        role: 'FACULTY',
        unit_ids: ['unit-fif'],
        building_ids: ['bld-fif'],
        can_create_public_buildings: false,
        version: 1,
        updated_at: baseCreated,
      },
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
      last_login_at: isoHoursOffset(-1),
    },
    {
      id: 'acc-faculty-feb',
      full_name: 'Hendra Wijaya',
      email: SEED_CREDENTIALS.facultyFeb.email,
      role: 'FACULTY',
      is_active: true,
      activation_pending: false,
      assignment: {
        id: 'asg-faculty-feb',
        admin_account_id: 'acc-faculty-feb',
        role: 'FACULTY',
        unit_ids: ['unit-feb'],
        building_ids: ['bld-feb'],
        can_create_public_buildings: false,
        version: 1,
        updated_at: baseCreated,
      },
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
      last_login_at: isoHoursOffset(-6),
    },
    {
      id: 'acc-logas-invited',
      full_name: 'Fajar Nugroho',
      email: SEED_CREDENTIALS.logasInvited.email,
      role: 'LOGAS',
      is_active: false,
      activation_pending: true,
      assignment: {
        id: 'asg-logas-invited',
        admin_account_id: 'acc-logas-invited',
        role: 'LOGAS',
        unit_ids: ['unit-logas'],
        building_ids: ['bld-auditorium'],
        can_create_public_buildings: false,
        version: 1,
        updated_at: baseCreated,
      },
      version: 1,
      created_at: baseCreated,
      updated_at: baseCreated,
      last_login_at: null,
    },
  ];

  const makeCred = (
    accountId: string,
    salt: string,
    plainPassword: string,
  ): AdminCredentialRecord => ({
    account_id: accountId,
    salt,
    password_hash: hashPasswordSync(plainPassword, salt),
    updated_at: baseCreated,
  });

  const adminCredentials: AdminCredentialRecord[] = [
    makeCred('acc-super-1', 'salt-super-2026', SEED_CREDENTIALS.superAdmin.password),
    makeCred('acc-ditmawa-1', 'salt-ditmawa-2026', SEED_CREDENTIALS.ditmawa.password),
    makeCred(
      'acc-logas-coord',
      'salt-logas-coord-2026',
      SEED_CREDENTIALS.logasCoordinator.password,
    ),
    makeCred('acc-logas-gsg', 'salt-logas-gsg-2026', SEED_CREDENTIALS.logasGsg.password),
    makeCred(
      'acc-faculty-fif',
      'salt-fac-fif-2026',
      SEED_CREDENTIALS.facultyFif.password,
    ),
    makeCred(
      'acc-faculty-feb',
      'salt-fac-feb-2026',
      SEED_CREDENTIALS.facultyFeb.password,
    ),
  ];

  const activationTokens: ActivationTokenRecord[] = [
    {
      id: 'act-seed-invited',
      account_id: 'acc-logas-invited',
      token_hash: hashTokenSync(SEED_ACTIVATION_TOKEN),
      created_at: baseCreated,
      expires_at: isoHoursOffset(72),
      used_at: null,
    },
  ];

  // --- Helper to build coherent synthetic applications with revisions & docs ---
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  interface SeedAppSpec {
    id: string;
    reference: string;
    room_id: string;
    applicant_name: string;
    applicant_category: Application['applicant']['category'];
    organization_name?: string;
    email: string;
    identity_number?: string;
    event_name: string;
    event_category: Application['event_category'];
    event_description: string;
    participant_count: number;
    required_amenities: string[];
    days_offset: number;
    start_hm: string;
    end_hm: string;
    letter_status: Application['letter_status'];
    booking_status: Application['booking_status'];
    cancellation_status?: Application['cancellation_status'];
    request_lifecycle?: Application['request_lifecycle'];
    requested_revision_fields?: string[];
    latest_public_reason?: string | null;
    flexibility?: Partial<Application['flexibility']>;
    decisions?: Array<Omit<DecisionRecord, 'id' | 'application_id' | 'revision_id'>>;
    created_hours_ago: number;
  }

  const buildSeedApp = (spec: SeedAppSpec): Application => {
    const room = roomMap.get(spec.room_id)!;
    const startIso = wibIso(spec.days_offset, spec.start_hm);
    const endIso = wibIso(spec.days_offset, spec.end_hm);
    const createdAt = isoHoursOffset(-spec.created_hours_ago);
    const revId = `rev_${spec.id}_1`;

    const flexibility: Application['flexibility'] = {
      time_flexible: spec.flexibility?.time_flexible ?? false,
      earliest_start_iso: spec.flexibility?.earliest_start_iso ?? null,
      latest_end_iso: spec.flexibility?.latest_end_iso ?? null,
      room_flexible: spec.flexibility?.room_flexible ?? false,
      candidate_room_ids: spec.flexibility?.candidate_room_ids ?? [],
    };

    const revision: ApplicationRevision = {
      id: revId,
      application_id: spec.id,
      revision_number: 1,
      room_id: room.id,
      room_name: room.name,
      building_id: room.building_id,
      building_name: room.building_name ?? '',
      owner_unit_id: room.owner_unit_id,
      facility_type: room.facility_type,
      start_iso: startIso,
      end_iso: endIso,
      event_name: spec.event_name,
      event_category: spec.event_category,
      event_description: spec.event_description,
      participant_count: spec.participant_count,
      required_amenities: spec.required_amenities,
      flexibility,
      created_at: createdAt,
    };

    const docs: ApplicationDocument[] = [
      {
        id: `doc_${spec.id}_surat`,
        application_id: spec.id,
        revision_id: revId,
        kind: 'surat_permohonan',
        label: 'Surat Permohonan Peminjaman',
        filename: `surat-permohonan-${spec.reference.toLowerCase()}.pdf`,
        mime_type: 'application/pdf',
        size_bytes: 148200,
        version: 1,
        is_active: true,
        uploaded_at: createdAt,
        uploaded_by_label: spec.applicant_name,
      },
      {
        id: `doc_${spec.id}_proposal`,
        application_id: spec.id,
        revision_id: revId,
        kind: 'proposal',
        label: 'Proposal Kegiatan',
        filename: `proposal-${spec.reference.toLowerCase()}.pdf`,
        mime_type: 'application/pdf',
        size_bytes: 284100,
        version: 1,
        is_active: true,
        uploaded_at: createdAt,
        uploaded_by_label: spec.applicant_name,
      },
    ];

    const decisions: DecisionRecord[] = (spec.decisions ?? []).map((d, idx) => ({
      ...d,
      id: `dec_${spec.id}_${idx + 1}`,
      application_id: spec.id,
      revision_id: revId,
    }));

    return {
      id: spec.id,
      reference: spec.reference,
      facility_type: room.facility_type,
      approval_route: room.approval_route,
      owner_unit_id: room.owner_unit_id,
      owner_unit_name: room.owner_unit_name ?? '',
      building_id: room.building_id,
      building_name: room.building_name ?? '',
      room_id: room.id,
      room_name: room.name,
      applicant: {
        full_name: spec.applicant_name,
        identity_number: spec.identity_number ?? '1301220101',
        category: spec.applicant_category,
        organization_name: spec.organization_name,
        email: spec.email,
        phone_number: '+6281200001122',
      },
      event_name: spec.event_name,
      event_category: spec.event_category,
      event_description: spec.event_description,
      participant_count: spec.participant_count,
      required_amenities: spec.required_amenities,
      start_iso: startIso,
      end_iso: endIso,
      flexibility,
      consent_accepted: true,
      consent_policy_version: globalConfig.consent_policy_version,
      active_revision_id: revId,
      active_revision_number: 1,
      version: 1,
      letter_status: spec.letter_status,
      booking_status: spec.booking_status,
      conflict_state: 'NONE',
      cancellation_status: spec.cancellation_status ?? 'NONE',
      request_lifecycle: spec.request_lifecycle ?? 'ACTIVE',
      letter_approved_revision_id:
        spec.letter_status === 'APPROVED' ? revId : null,
      submitted_to_building_at:
        room.approval_route === 'PUBLIC_TWO_STAGE' &&
        spec.booking_status !== 'NOT_SUBMITTED'
          ? isoHoursOffset(-Math.max(1, spec.created_hours_ago - 4))
          : null,
      confirmed_at:
        spec.booking_status === 'CONFIRMED'
          ? isoHoursOffset(-Math.max(1, spec.created_hours_ago - 6))
          : null,
      requested_revision_fields: spec.requested_revision_fields ?? [],
      latest_public_reason: spec.latest_public_reason ?? null,
      allowed_actions: [],
      revisions: [revision],
      documents: docs,
      decisions,
      created_at: createdAt,
      updated_at: createdAt,
    };
  };

  // --- 20 Synthetic Applications Covering All 24 Statuses & 12 Workflows ---
  const applications: Application[] = [
    // 1. Public PENDING_REVIEW + NOT_SUBMITTED (ready for Ditmawa)
    buildSeedApp({
      id: 'app-01',
      reference: 'AR-2026-0101',
      room_id: 'room-gsg-utama',
      applicant_name: 'Citra Dewi',
      applicant_category: 'UKM',
      organization_name: 'UKM Fotografi Lensa Kampus',
      email: 'citra.dewi@simulasi.kampus.id',
      event_name: 'Workshop Fotografi Jurnalistik',
      event_category: 'WORKSHOP',
      event_description:
        'Pelatihan teknik fotografi dokumenter dan penulisan narasi visual bagi mahasiswa baru.',
      participant_count: 150,
      required_amenities: ['Proyektor', 'Sound System'],
      days_offset: 10,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'PENDING_REVIEW',
      booking_status: 'NOT_SUBMITTED',
      created_hours_ago: 18,
    }),

    // 2. Public REVISION_REQUIRED + NOT_SUBMITTED
    buildSeedApp({
      id: 'app-02',
      reference: 'AR-2026-0102',
      room_id: 'room-gsg-rapat',
      applicant_name: 'Dimas Saputra',
      applicant_category: 'ORMAWA',
      organization_name: 'Badan Eksekutif Mahasiswa',
      email: 'dimas.saputra@simulasi.kampus.id',
      event_name: 'Forum Aspirasi Organisasi Kemahasiswaan',
      event_category: 'RAPAT',
      event_description:
        'Diskusi agenda kerja semester dan koordinasi lintas unit kegiatan mahasiswa.',
      participant_count: 35,
      required_amenities: ['Proyektor', 'AC'],
      days_offset: 11,
      start_hm: '13:00',
      end_hm: '15:00',
      letter_status: 'REVISION_REQUIRED',
      booking_status: 'NOT_SUBMITTED',
      requested_revision_fields: ['event_description', 'surat_permohonan'],
      latest_public_reason:
        'Mohon lengkapi rincian susunan acara dan daftar pembicara pada deskripsi kegiatan.',
      decisions: [
        {
          stage: 'LETTER',
          action: 'REQUEST_REVISION',
          result: 'REVISION_REQUIRED',
          reason_public:
            'Mohon lengkapi rincian susunan acara dan daftar pembicara pada deskripsi kegiatan.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-10),
        },
      ],
      created_hours_ago: 28,
    }),

    // 3. Public APPROVED + NOT_SUBMITTED (ready for stage-2 building submit)
    buildSeedApp({
      id: 'app-03',
      reference: 'AR-2026-0103',
      room_id: 'room-aud-utama',
      applicant_name: 'Nabila Putri',
      applicant_category: 'UKM',
      organization_name: 'UKM Paduan Suara Harmoni',
      email: 'nabila.putri@simulasi.kampus.id',
      event_name: 'Resital Musik dan Paduan Suara Tahunan',
      event_category: 'KEGIATAN_MAHASISWA',
      event_description:
        'Pertunjukan karya paduan suara dan musik akustik mahasiswa terbuka bagi sivitas kampus.',
      participant_count: 240,
      required_amenities: ['Sound System', 'Panggung', 'AC'],
      days_offset: 12,
      start_hm: '16:00',
      end_hm: '19:00',
      letter_status: 'APPROVED',
      booking_status: 'NOT_SUBMITTED',
      latest_public_reason:
        'Surat permohonan disetujui. Silakan lanjutkan pengajuan ke pengelola gedung.',
      decisions: [
        {
          stage: 'LETTER',
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public:
            'Surat permohonan disetujui. Silakan lanjutkan pengajuan ke pengelola gedung.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-8),
        },
      ],
      created_hours_ago: 32,
    }),

    // 4. Public APPROVED + PENDING in GSG (ready for LOGAS confirmation or recovery test)
    buildSeedApp({
      id: 'app-04',
      reference: 'AR-2026-0104',
      room_id: 'room-gsg-rapat',
      applicant_name: 'Bayu Pratama',
      applicant_category: 'ORMAWA',
      organization_name: 'Dewan Perwakilan Mahasiswa',
      email: 'bayu.pratama@simulasi.kampus.id',
      event_name: 'Rapat Pleno Evaluasi Program Kerja',
      event_category: 'RAPAT',
      event_description:
        'Rapat pleno tengah semester bersama perwakilan himpunan dan unit kegiatan mahasiswa.',
      participant_count: 25,
      required_amenities: ['Proyektor', 'AC'],
      days_offset: 13,
      start_hm: '09:00',
      end_hm: '11:00',
      letter_status: 'APPROVED',
      booking_status: 'PENDING',
      decisions: [
        {
          stage: 'LETTER',
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public: 'Berkas surat lengkap dan memenuhi ketentuan administratif.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-14),
        },
      ],
      created_hours_ago: 36,
    }),

    // 5. Public APPROVED + CONFIRMED in Auditorium (ready for proof & cancellation request)
    buildSeedApp({
      id: 'app-05',
      reference: 'AR-2026-0105',
      room_id: 'room-aud-utama',
      applicant_name: 'Rizky Ramadhan',
      applicant_category: 'UKM',
      organization_name: 'UKM Robotika Nusantara',
      email: 'rizky.ramadhan@simulasi.kampus.id',
      event_name: 'Kuliah Umum Otomasi Industri dan Robotika',
      event_category: 'SEMINAR',
      event_description:
        'Seminar teknologi otomasi menghadirkan praktisi rekayasa perangkat keras dan kendali.',
      participant_count: 210,
      required_amenities: ['Proyektor', 'Sound System', 'AC'],
      days_offset: 14,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'APPROVED',
      booking_status: 'CONFIRMED',
      decisions: [
        {
          stage: 'BOOKING',
          action: 'CONFIRM',
          result: 'CONFIRMED',
          reason_public: 'Jadwal Auditorium Utama telah dikonfirmasi.',
          actor_id: 'acc-logas-coord',
          actor_label: 'Budi Santoso',
          actor_role: 'LOGAS',
          timestamp: isoHoursOffset(-12),
        },
        {
          stage: 'LETTER',
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public: 'Surat permohonan disetujui Ditmawa.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-24),
        },
      ],
      created_hours_ago: 48,
    }),

    // 6. Public APPROVED + CONFIRMED + CANCELLATION_REQUESTED in GSG
    buildSeedApp({
      id: 'app-06',
      reference: 'AR-2026-0106',
      room_id: 'room-gsg-rapat',
      applicant_name: 'Salsa Oktaviani',
      applicant_category: 'UKM',
      organization_name: 'UKM Penalaran Ilmiah',
      email: 'salsa.oktaviani@simulasi.kampus.id',
      event_name: 'Diskusi Persiapan Pekan Karya Tulis',
      event_category: 'RAPAT',
      event_description:
        'Pertemuan koordinasi juri dan pembimbing lomba karya tulis ilmiah tingkat mahasiswa.',
      participant_count: 28,
      required_amenities: ['Proyektor', 'AC'],
      days_offset: 16,
      start_hm: '13:00',
      end_hm: '15:00',
      letter_status: 'APPROVED',
      booking_status: 'CONFIRMED',
      cancellation_status: 'REQUESTED',
      latest_public_reason:
        'Kegiatan dijadwalkan ulang secara daring karena agenda ujian praktikum bersamaan.',
      decisions: [
        {
          stage: 'CANCELLATION',
          action: 'GUEST_REQUEST_CANCELLATION',
          result: 'CANCELLATION_REQUESTED',
          reason_public:
            'Kegiatan dijadwalkan ulang secara daring karena agenda ujian praktikum bersamaan.',
          actor_label: 'Salsa Oktaviani',
          actor_role: 'PUBLIC',
          timestamp: isoHoursOffset(-3),
        },
        {
          stage: 'BOOKING',
          action: 'CONFIRM',
          result: 'CONFIRMED',
          reason_public: 'Booking Ruang Rapat GSG dikonfirmasi.',
          actor_id: 'acc-logas-gsg',
          actor_label: 'Dedi Kurniawan',
          actor_role: 'LOGAS',
          timestamp: isoHoursOffset(-20),
        },
      ],
      created_hours_ago: 52,
    }),

    // 7. Public REJECTED (CLOSED) by Ditmawa
    buildSeedApp({
      id: 'app-07',
      reference: 'AR-2026-0107',
      room_id: 'room-aud-sem-a',
      applicant_name: 'Bagus Prakoso',
      applicant_category: 'MAHASISWA',
      email: 'bagus.prakoso@simulasi.kampus.id',
      event_name: 'Bazar Komersial Produk Eksternal',
      event_category: 'LAINNYA',
      event_description:
        'Pameran penjualan produk komersial umum tanpa pendampingan organisasi kemahasiswaan.',
      participant_count: 65,
      required_amenities: ['AC'],
      days_offset: 17,
      start_hm: '10:00',
      end_hm: '14:00',
      letter_status: 'REJECTED',
      booking_status: 'NOT_SUBMITTED',
      request_lifecycle: 'CLOSED',
      latest_public_reason:
        'Kegiatan bersifat komersial penuh di luar ruang lingkup peminjaman kegiatan kemahasiswaan.',
      decisions: [
        {
          stage: 'LETTER',
          action: 'REJECT',
          result: 'REJECTED',
          reason_public:
            'Kegiatan bersifat komersial penuh di luar ruang lingkup peminjaman kegiatan kemahasiswaan.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-16),
        },
      ],
      created_hours_ago: 40,
    }),

    // 8. Public APPROVED (historical) + Booking REJECTED (CLOSED) by LOGAS
    buildSeedApp({
      id: 'app-08',
      reference: 'AR-2026-0108',
      room_id: 'room-gsg-rapat',
      applicant_name: 'Tari Anggraini',
      applicant_category: 'UKM',
      organization_name: 'UKM Seni Tari Tradisional',
      email: 'tari.anggraini@simulasi.kampus.id',
      event_name: 'Latihan Gabungan Musik Perkusi',
      event_category: 'KEGIATAN_MAHASISWA',
      event_description:
        'Latihan instrumen perkusi bervolume tinggi untuk persiapan pentas budaya.',
      participant_count: 30,
      required_amenities: ['AC'],
      days_offset: 19,
      start_hm: '14:00',
      end_hm: '16:00',
      letter_status: 'APPROVED',
      booking_status: 'REJECTED',
      request_lifecycle: 'CLOSED',
      latest_public_reason:
        'Ruang Rapat GSG tidak memiliki peredam akustik untuk latihan perkusi. Silakan ajukan di Aula Utama.',
      decisions: [
        {
          stage: 'BOOKING',
          action: 'REJECT',
          result: 'REJECTED',
          reason_public:
            'Ruang Rapat GSG tidak memiliki peredam akustik untuk latihan perkusi. Silakan ajukan di Aula Utama.',
          actor_id: 'acc-logas-gsg',
          actor_label: 'Dedi Kurniawan',
          actor_role: 'LOGAS',
          timestamp: isoHoursOffset(-9),
        },
        {
          stage: 'LETTER',
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public: 'Surat kegiatan mahasiswa disetujui secara administratif.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-30),
        },
      ],
      created_hours_ago: 60,
    }),

    // 9. Public CONFIRMED on PAST DATE (-7 days) -> derived "Waktu peminjaman berakhir"
    buildSeedApp({
      id: 'app-09',
      reference: 'AR-2026-0109',
      room_id: 'room-aud-utama',
      applicant_name: 'Farhan Hakim',
      applicant_category: 'ORMAWA',
      organization_name: 'Himpunan Mahasiswa Elektro',
      email: 'farhan.hakim@simulasi.kampus.id',
      event_name: 'Simposium Energi Terbarukan Kampus',
      event_category: 'SEMINAR',
      event_description:
        'Simposium panel mengenai sistem penyimpanan energi surya skala mikro.',
      participant_count: 190,
      required_amenities: ['Proyektor', 'Sound System'],
      days_offset: -7,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'APPROVED',
      booking_status: 'CONFIRMED',
      decisions: [
        {
          stage: 'BOOKING',
          action: 'CONFIRM',
          result: 'CONFIRMED',
          reason_public: 'Jadwal Auditorium Utama dikonfirmasi.',
          actor_id: 'acc-logas-coord',
          actor_label: 'Budi Santoso',
          actor_role: 'LOGAS',
          timestamp: isoHoursOffset(-220),
        },
      ],
      created_hours_ago: 260,
    }),

    // 10–14. 5-Event GSG Conflict Scenario (+21 days, 09:00–12:00 WIB)
    // Event A: CONFIRMED (Fixed Obstacle)
    buildSeedApp({
      id: 'app-gsg-a',
      reference: 'AR-2026-0201',
      room_id: 'room-gsg-utama',
      applicant_name: 'Gilang Mahendra',
      applicant_category: 'ORMAWA',
      organization_name: 'Badan Eksekutif Mahasiswa',
      email: 'gilang.mahendra@simulasi.kampus.id',
      event_name: 'Festival Inovasi Teknologi Mahasiswa',
      event_category: 'KEGIATAN_MAHASISWA',
      event_description:
        'Pameran proyek inovasi teknologi dan diskusi panel bersama komunitas industri.',
      participant_count: 350,
      required_amenities: ['Proyektor', 'Sound System', 'Panggung'],
      days_offset: 21,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'APPROVED',
      booking_status: 'CONFIRMED',
      decisions: [
        {
          stage: 'BOOKING',
          action: 'CONFIRM',
          result: 'CONFIRMED',
          reason_public: 'Aula Utama GSG telah dikonfirmasi untuk kegiatan ini.',
          actor_id: 'acc-logas-coord',
          actor_label: 'Budi Santoso',
          actor_role: 'LOGAS',
          timestamp: isoHoursOffset(-15),
        },
      ],
      created_hours_ago: 50,
    }),

    // Event B: APPROVED + PENDING, room-flexible (220 cap -> optimizer moves to Auditorium Utama)
    buildSeedApp({
      id: 'app-gsg-b',
      reference: 'AR-2026-0202',
      room_id: 'room-gsg-utama',
      applicant_name: 'Larasati Wulandari',
      applicant_category: 'UKM',
      organization_name: 'UKM Kewirausahaan Muda',
      email: 'larasati.wulandari@simulasi.kampus.id',
      event_name: 'Seminar Nasional Kewirausahaan Digital',
      event_category: 'SEMINAR',
      event_description:
        'Seminar pengembangan rintisan usaha berbasis produk digital bagi mahasiswa.',
      participant_count: 220,
      required_amenities: ['Proyektor', 'Sound System'],
      days_offset: 21,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'APPROVED',
      booking_status: 'PENDING',
      flexibility: {
        time_flexible: false,
        room_flexible: true,
        candidate_room_ids: ['room-aud-utama', 'room-aud-sem-a'],
      },
      decisions: [
        {
          stage: 'LETTER',
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public: 'Surat permohonan seminar disetujui Ditmawa.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-18),
        },
      ],
      created_hours_ago: 44,
    }),

    // Event C: APPROVED + PENDING, time-flexible (400 cap, rigid GSG -> optimizer shifts to 12:00–15:00)
    buildSeedApp({
      id: 'app-gsg-c',
      reference: 'AR-2026-0203',
      room_id: 'room-gsg-utama',
      applicant_name: 'Reza Alamsyah',
      applicant_category: 'ORMAWA',
      organization_name: 'Forum Komunikasi UKM',
      email: 'reza.alamsyah@simulasi.kampus.id',
      event_name: 'Pelatihan Kepemimpinan Organisasi',
      event_category: 'WORKSHOP',
      event_description:
        'Pelatihan manajemen organisasi dan tata kelola kegiatan untuk pengurus baru UKM.',
      participant_count: 400,
      required_amenities: ['Proyektor', 'Sound System'],
      days_offset: 21,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'APPROVED',
      booking_status: 'PENDING',
      flexibility: {
        time_flexible: true,
        earliest_start_iso: wibIso(21, '08:00'),
        latest_end_iso: wibIso(21, '17:00'),
        room_flexible: false,
        candidate_room_ids: [],
      },
      decisions: [
        {
          stage: 'LETTER',
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public: 'Surat permohonan pelatihan disetujui Ditmawa.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-17),
        },
      ],
      created_hours_ago: 42,
    }),

    // Event D: APPROVED + PENDING, rigid room & time, 480 cap -> unallocated with explicit reason
    buildSeedApp({
      id: 'app-gsg-d',
      reference: 'AR-2026-0204',
      room_id: 'room-gsg-utama',
      applicant_name: 'Yusuf Hidayat',
      applicant_category: 'ORMAWA',
      organization_name: 'Aliansi Himpunan Mahasiswa',
      email: 'yusuf.hidayat@simulasi.kampus.id',
      event_name: 'Konferensi Akbar Himpunan Kampus',
      event_category: 'SEMINAR',
      event_description:
        'Pertemuan akbar seluruh perwakilan himpunan mahasiswa dengan kapasitas maksimal aula.',
      participant_count: 480,
      required_amenities: ['Proyektor', 'Sound System', 'Panggung'],
      days_offset: 21,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'APPROVED',
      booking_status: 'PENDING',
      flexibility: {
        time_flexible: false,
        room_flexible: false,
        candidate_room_ids: [],
      },
      decisions: [
        {
          stage: 'LETTER',
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public: 'Surat konferensi disetujui Ditmawa.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-16),
        },
      ],
      created_hours_ago: 40,
    }),

    // Event E: PENDING_REVIEW + NOT_SUBMITTED (pre-stage-2 -> anonymous aggregate only in LOGAS!)
    buildSeedApp({
      id: 'app-gsg-e',
      reference: 'AR-2026-0205',
      room_id: 'room-gsg-utama',
      applicant_name: 'Maya Kartika',
      applicant_category: 'UKM',
      organization_name: 'UKM Seni Rupa dan Desain',
      email: 'maya.kartika@simulasi.kampus.id',
      event_name: 'Pameran Karya Seni dan Desain',
      event_category: 'KEGIATAN_MAHASISWA',
      event_description:
        'Pameran instalasi visual dan ilustrasi karya mahasiswa lintas angkatan.',
      participant_count: 300,
      required_amenities: ['AC', 'Wi-Fi'],
      days_offset: 21,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'PENDING_REVIEW',
      booking_status: 'NOT_SUBMITTED',
      created_hours_ago: 12,
    }),

    // 15. Faculty FIF PENDING_REVIEW + PENDING (clean slot ready for 1-stage atomic approve)
    buildSeedApp({
      id: 'app-15',
      reference: 'AR-2026-0301',
      room_id: 'room-fif-diskusi',
      applicant_name: 'Kevin Wijaya',
      applicant_category: 'ORMAWA',
      organization_name: 'Himpunan Mahasiswa Informatika',
      email: 'kevin.wijaya@simulasi.kampus.id',
      event_name: 'Klinik Pemrograman Kompetitif',
      event_category: 'WORKSHOP',
      event_description:
        'Sesi pembahasan algoritma struktur data dan latihan pemrograman kompetitif.',
      participant_count: 24,
      required_amenities: ['Proyektor', 'Wi-Fi'],
      days_offset: 14,
      start_hm: '13:00',
      end_hm: '15:00',
      letter_status: 'PENDING_REVIEW',
      booking_status: 'PENDING',
      created_hours_ago: 14,
    }),

    // 16 & 17. Conflicting Faculty FIF pair on Lab Multimedia FIF (+15 days 13:00–15:00)
    buildSeedApp({
      id: 'app-16',
      reference: 'AR-2026-0302',
      room_id: 'room-fif-lab',
      applicant_name: 'Alya Nurhaliza',
      applicant_category: 'ORMAWA',
      organization_name: 'Komunitas Keamanan Siber FIF',
      email: 'alya.nurhaliza@simulasi.kampus.id',
      event_name: 'Lokakarya Pengujian Keamanan Aplikasi Web',
      event_category: 'WORKSHOP',
      event_description:
        'Praktik langsung audit keamanan aplikasi web menggunakan lingkungan simulasi lab.',
      participant_count: 38,
      required_amenities: ['Proyektor', 'Komputer Lab', 'Wi-Fi'],
      days_offset: 15,
      start_hm: '13:00',
      end_hm: '15:00',
      letter_status: 'PENDING_REVIEW',
      booking_status: 'PENDING',
      flexibility: {
        time_flexible: true,
        earliest_start_iso: wibIso(15, '09:00'),
        latest_end_iso: wibIso(15, '18:00'),
        room_flexible: false,
        candidate_room_ids: [],
      },
      created_hours_ago: 22,
    }),

    buildSeedApp({
      id: 'app-17',
      reference: 'AR-2026-0303',
      room_id: 'room-fif-lab',
      applicant_name: 'Taufik Ramadhan',
      applicant_category: 'MAHASISWA',
      organization_name: 'Kelompok Studi Rekayasa Data',
      email: 'taufik.ramadhan@simulasi.kampus.id',
      event_name: 'Diskusi Arsitektur Basis Data Terdistribusi',
      event_category: 'SEMINAR',
      event_description:
        'Pembahasan studi kasus replikasi dan partisi basis data bersama dosen tamu.',
      participant_count: 25,
      required_amenities: ['Proyektor', 'Wi-Fi'],
      days_offset: 15,
      start_hm: '13:00',
      end_hm: '15:00',
      letter_status: 'PENDING_REVIEW',
      booking_status: 'PENDING',
      flexibility: {
        time_flexible: false,
        room_flexible: true,
        candidate_room_ids: ['room-fif-diskusi'],
      },
      created_hours_ago: 20,
    }),

    // 18. Faculty FEB CONFIRMED (tests FIF vs FEB isolation)
    buildSeedApp({
      id: 'app-18',
      reference: 'AR-2026-0304',
      room_id: 'room-feb-aula',
      applicant_name: 'Intan Permata',
      applicant_category: 'ORMAWA',
      organization_name: 'Himpunan Mahasiswa Manajemen',
      email: 'intan.permata@simulasi.kampus.id',
      event_name: 'Bedah Kasus Strategi Bisnis Berkelanjutan',
      event_category: 'SEMINAR',
      event_description:
        'Forum studi kasus manajemen bisnis berkelanjutan bersama praktisi industri.',
      participant_count: 95,
      required_amenities: ['Proyektor', 'Sound System', 'AC'],
      days_offset: 16,
      start_hm: '09:00',
      end_hm: '12:00',
      letter_status: 'APPROVED',
      booking_status: 'CONFIRMED',
      decisions: [
        {
          stage: 'FACULTY_ATOMIC',
          action: 'APPROVE_ATOMIC',
          result: 'APPROVED_AND_CONFIRMED',
          reason_public:
            'Surat disetujui dan jadwal Aula Mini FEB dikonfirmasi.',
          actor_id: 'acc-faculty-feb',
          actor_label: 'Hendra Wijaya',
          actor_role: 'FACULTY',
          timestamp: isoHoursOffset(-11),
        },
      ],
      created_hours_ago: 38,
    }),

    // 19 & 20. Duplicate Applicant Name + Event Name pair (privacy protection on /lacak)
    buildSeedApp({
      id: 'app-19',
      reference: 'AR-2026-0401',
      room_id: 'room-aud-sem-a',
      applicant_name: 'Andi Pratama',
      applicant_category: 'ORMAWA',
      organization_name: 'Panitia Kegiatan Bersama',
      email: 'andi.pratama.1@simulasi.kampus.id',
      event_name: 'Rapat Koordinasi Tahunan',
      event_category: 'RAPAT',
      event_description:
        'Rapat koordinasi tahap pertama penyusunan kalender kegiatan tahunan.',
      participant_count: 45,
      required_amenities: ['Proyektor', 'AC'],
      days_offset: 23,
      start_hm: '09:00',
      end_hm: '11:00',
      letter_status: 'PENDING_REVIEW',
      booking_status: 'NOT_SUBMITTED',
      created_hours_ago: 8,
    }),

    buildSeedApp({
      id: 'app-20',
      reference: 'AR-2026-0402',
      room_id: 'room-feb-seminar',
      applicant_name: 'Andi Pratama',
      applicant_category: 'ORMAWA',
      organization_name: 'Panitia Kegiatan Fakultas',
      email: 'andi.pratama.2@simulasi.kampus.id',
      event_name: 'Rapat Koordinasi Tahunan',
      event_category: 'RAPAT',
      event_description:
        'Rapat koordinasi penyusunan agenda kompetisi akademik tingkat fakultas.',
      participant_count: 40,
      required_amenities: ['Proyektor', 'AC'],
      days_offset: 24,
      start_hm: '13:00',
      end_hm: '15:00',
      letter_status: 'PENDING_REVIEW',
      booking_status: 'PENDING',
      created_hours_ago: 6,
    }),

    // 21. Public APPROVED + Booking REVISION_REQUIRED (operational revision from LOGAS)
    buildSeedApp({
      id: 'app-21',
      reference: 'AR-2026-0403',
      room_id: 'room-gsg-rapat',
      applicant_name: 'Naufal Azhari',
      applicant_category: 'UKM',
      organization_name: 'UKM Debat Bahasa',
      email: 'naufal.azhari@simulasi.kampus.id',
      event_name: 'Latihan Terbuka Debat Parlemen',
      event_category: 'KEGIATAN_MAHASISWA',
      event_description:
        'Sesi latihan debat terbuka antar tim mahasiswa dengan pembagian ruang diskusi.',
      participant_count: 32,
      required_amenities: ['Proyektor', 'AC'],
      days_offset: 25,
      start_hm: '10:00',
      end_hm: '12:00',
      letter_status: 'APPROVED',
      booking_status: 'REVISION_REQUIRED',
      requested_revision_fields: ['notes'],
      latest_public_reason:
        'Mohon cantumkan penanggung jawab teknis tata letak kursi dan waktu persiapan ruangan.',
      decisions: [
        {
          stage: 'BOOKING',
          action: 'REQUEST_REVISION',
          result: 'REVISION_REQUIRED',
          reason_public:
            'Mohon cantumkan penanggung jawab teknis tata letak kursi dan waktu persiapan ruangan.',
          actor_id: 'acc-logas-gsg',
          actor_label: 'Dedi Kurniawan',
          actor_role: 'LOGAS',
          timestamp: isoHoursOffset(-5),
        },
        {
          stage: 'LETTER',
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public: 'Surat permohonan kegiatan disetujui Ditmawa.',
          actor_id: 'acc-ditmawa-1',
          actor_label: 'Siti Rahmawati',
          actor_role: 'DITMAWA',
          timestamp: isoHoursOffset(-22),
        },
      ],
      created_hours_ago: 34,
    }),

    // 22. Public APPROVED + Booking CANCELLED + Cancellation APPROVED (CLOSED)
    buildSeedApp({
      id: 'app-22',
      reference: 'AR-2026-0404',
      room_id: 'room-aud-utama',
      applicant_name: 'Putri Handayani',
      applicant_category: 'ORMAWA',
      organization_name: 'Himpunan Mahasiswa Desain Komunikasi',
      email: 'putri.handayani@simulasi.kampus.id',
      event_name: 'Talkshow Portofolio Kreatif Mahasiswa',
      event_category: 'SEMINAR',
      event_description:
        'Sesi berbagi pengalaman kurasi karya portofolio bersama alumni praktisi desain.',
      participant_count: 160,
      required_amenities: ['Proyektor', 'Sound System'],
      days_offset: 26,
      start_hm: '09:00',
      end_hm: '11:00',
      letter_status: 'APPROVED',
      booking_status: 'CANCELLED',
      cancellation_status: 'APPROVED',
      request_lifecycle: 'CLOSED',
      latest_public_reason:
        'Permintaan pembatalan disetujui oleh pengelola gedung dan slot telah dikembalikan.',
      decisions: [
        {
          stage: 'CANCELLATION',
          action: 'APPROVE_CANCELLATION',
          result: 'APPROVE_CANCELLATION',
          reason_public:
            'Permintaan pembatalan disetujui oleh pengelola gedung dan slot telah dikembalikan.',
          actor_id: 'acc-logas-coord',
          actor_label: 'Budi Santoso',
          actor_role: 'LOGAS',
          timestamp: isoHoursOffset(-4),
        },
        {
          stage: 'BOOKING',
          action: 'CONFIRM',
          result: 'CONFIRMED',
          reason_public: 'Jadwal Auditorium Utama dikonfirmasi.',
          actor_id: 'acc-logas-coord',
          actor_label: 'Budi Santoso',
          actor_role: 'LOGAS',
          timestamp: isoHoursOffset(-26),
        },
      ],
      created_hours_ago: 56,
    }),

    // 23. Faculty FIF CONFIRMED + Cancellation DENIED (remains CONFIRMED & ACTIVE)
    buildSeedApp({
      id: 'app-23',
      reference: 'AR-2026-0405',
      room_id: 'room-fif-diskusi',
      applicant_name: 'Rendra Kusuma',
      applicant_category: 'ORMAWA',
      organization_name: 'Himpunan Mahasiswa Informatika',
      email: 'rendra.kusuma@simulasi.kampus.id',
      event_name: 'Rapat Evaluasi Praktikum Semester',
      event_category: 'RAPAT',
      event_description:
        'Pertemuan koordinasi asisten laboratorium dan perwakilan mahasiswa terkait praktikum.',
      participant_count: 22,
      required_amenities: ['Proyektor', 'Wi-Fi'],
      days_offset: 27,
      start_hm: '13:00',
      end_hm: '15:00',
      letter_status: 'APPROVED',
      booking_status: 'CONFIRMED',
      cancellation_status: 'DENIED',
      request_lifecycle: 'ACTIVE',
      latest_public_reason:
        'Permintaan pembatalan ditolak karena agenda telah masuk jadwal evaluasi resmi fakultas.',
      decisions: [
        {
          stage: 'CANCELLATION',
          action: 'DENY_CANCELLATION',
          result: 'DENY_CANCELLATION',
          reason_public:
            'Permintaan pembatalan ditolak karena agenda telah masuk jadwal evaluasi resmi fakultas.',
          actor_id: 'acc-faculty-fif',
          actor_label: 'Nadia Kusuma',
          actor_role: 'FACULTY',
          timestamp: isoHoursOffset(-3),
        },
        {
          stage: 'FACULTY_ATOMIC',
          action: 'APPROVE_ATOMIC',
          result: 'APPROVED_AND_CONFIRMED',
          reason_public:
            'Surat disetujui dan Ruang Diskusi FIF telah dikonfirmasi.',
          actor_id: 'acc-faculty-fif',
          actor_label: 'Nadia Kusuma',
          actor_role: 'FACULTY',
          timestamp: isoHoursOffset(-20),
        },
      ],
      created_hours_ago: 46,
    }),
  ];

  // --- Guest Tokens (128-bit hashed) ---
  const guestTokens: GuestTokenRecord[] = applications.map((app) => ({
    application_id: app.id,
    token_hash: hashTokenSync(SEED_GUEST_CODES[app.id] ?? `fallback-${app.id}`),
    generation: 1,
    created_at: app.created_at,
    expires_at: isoHoursOffset(24 * 90),
    revoked: false,
  }));

  // --- Calendar Entries: Confirmed bookings + Maintenance Blocks + External Schedules ---
  const calendarEntries: CalendarEntry[] = [];

  for (const app of applications) {
    if (app.booking_status === 'CONFIRMED') {
      calendarEntries.push({
        id: `cal_${app.id}`,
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
        created_by_label: app.decisions?.[0]?.actor_label ?? 'Pengelola Fasilitas',
        version: 1,
        created_at: app.confirmed_at ?? app.created_at,
        updated_at: app.confirmed_at ?? app.created_at,
      });
    }
  }

  // Maintenance Block on Aula Utama GSG
  calendarEntries.push({
    id: 'cal-block-gsg-1',
    room_id: 'room-gsg-utama',
    room_name: 'Aula Utama GSG',
    building_id: 'bld-gsg',
    owner_unit_id: 'unit-logas',
    source_type: 'BLOCK',
    start_iso: wibIso(18, '08:00'),
    end_iso: wibIso(18, '11:00'),
    status: 'ACTIVE_BLOCK',
    title_public: 'Pemeliharaan berkala',
    title_internal: 'Perawatan tata suara dan pencahayaan panggung GSG',
    reason_public: 'Pemeliharaan rutin fasilitas',
    reason_internal: 'Kalibrasi sistem audio dan lampu panggung oleh teknisi gedung.',
    block_category: 'MAINTENANCE',
    application_id: null,
    application_ref: null,
    created_by_label: 'Budi Santoso',
    version: 1,
    created_at: baseCreated,
    updated_at: baseCreated,
  });

  // External Academic Schedule on Lab Multimedia FIF
  calendarEntries.push({
    id: 'cal-ext-fif-1',
    room_id: 'room-fif-lab',
    room_name: 'Lab Multimedia FIF',
    building_id: 'bld-fif',
    owner_unit_id: 'unit-fif',
    source_type: 'EXTERNAL',
    start_iso: wibIso(16, '08:00'),
    end_iso: wibIso(16, '10:00'),
    status: 'CONFIRMED',
    title_public: 'Terpesan',
    title_internal: 'Praktikum Grafika Komputer (Jadwal Akademik)',
    reason_internal: 'Jadwal praktikum reguler tercatat di sistem jadwal kuliah fakultas.',
    external_source_ref: 'JADWAL-AKD-FIF-2026-04',
    external_category: 'Praktikum Akademik',
    application_id: null,
    application_ref: null,
    created_by_label: 'Nadia Kusuma',
    version: 1,
    created_at: baseCreated,
    updated_at: baseCreated,
  });

  // Internal Block on Ruang Seminar FEB
  calendarEntries.push({
    id: 'cal-block-feb-1',
    room_id: 'room-feb-seminar',
    room_name: 'Ruang Seminar FEB',
    building_id: 'bld-feb',
    owner_unit_id: 'unit-feb',
    source_type: 'BLOCK',
    start_iso: wibIso(17, '13:00'),
    end_iso: wibIso(17, '15:00'),
    status: 'ACTIVE_BLOCK',
    title_public: 'Kegiatan internal fakultas',
    title_internal: 'Rapat Dosen Tetap FEB',
    reason_public: 'Digunakan untuk kegiatan internal fakultas',
    reason_internal: 'Rapat evaluasi kurikulum semester berjalan.',
    block_category: 'INTERNAL_EVENT',
    application_id: null,
    application_ref: null,
    created_by_label: 'Hendra Wijaya',
    version: 1,
    created_at: baseCreated,
    updated_at: baseCreated,
  });

  // --- Offers: 1 OPEN offer + 1 EXPIRED offer ---
  const offers: AlternativeOffer[] = [
    {
      id: 'off-gsg-b-open',
      application_id: 'app-gsg-b',
      application_ref: 'AR-2026-0202',
      created_by_label: 'Budi Santoso',
      created_by_role: 'LOGAS',
      status: 'OPEN',
      options: [
        {
          id: 'opt-gsg-b-1',
          room_id: 'room-aud-utama',
          room_name: 'Auditorium Utama',
          building_id: 'bld-auditorium',
          building_name: 'Gedung Auditorium',
          owner_unit_id: 'unit-logas',
          owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
          facility_type: 'PUBLIC',
          start_iso: wibIso(21, '09:00'),
          end_iso: wibIso(21, '12:00'),
          approval_impact: 'RESET_LETTER_AND_BOOKING',
          document_impacts: [
            {
              document_id: 'doc_app-gsg-b_surat',
              filename: 'surat-permohonan-ar-2026-0202.pdf',
              kind: 'surat_permohonan',
              impact: 'REVIEW',
              note: 'Periksa kembali nama ruangan tujuan pada surat permohonan.',
            },
            {
              document_id: 'doc_app-gsg-b_proposal',
              filename: 'proposal-ar-2026-0202.pdf',
              kind: 'proposal',
              impact: 'KEEP',
              note: 'Proposal kegiatan tetap dapat digunakan.',
            },
          ],
          summary_note:
            'Kapasitas 300 orang dan jadwal tetap sama pada Auditorium Utama.',
        },
      ],
      note_public:
        'Aula Utama GSG sudah terisi pada jam tersebut. Auditorium Utama tersedia pada waktu yang sama.',
      expires_at: isoHoursOffset(24),
      version: 1,
      created_at: isoHoursOffset(-2),
      updated_at: isoHoursOffset(-2),
    },
    {
      id: 'off-gsg-c-expired',
      application_id: 'app-gsg-c',
      application_ref: 'AR-2026-0203',
      created_by_label: 'Budi Santoso',
      created_by_role: 'LOGAS',
      status: 'EXPIRED',
      options: [
        {
          id: 'opt-gsg-c-1',
          room_id: 'room-gsg-utama',
          room_name: 'Aula Utama GSG',
          building_id: 'bld-gsg',
          building_name: 'Gedung Serba Guna',
          owner_unit_id: 'unit-logas',
          owner_unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
          facility_type: 'PUBLIC',
          start_iso: wibIso(21, '13:00'),
          end_iso: wibIso(21, '16:00'),
          approval_impact: 'RESET_LETTER_AND_BOOKING',
          document_impacts: [],
          summary_note: 'Pergeseran jadwal siang pada Aula Utama GSG.',
        },
      ],
      note_public: 'Penawaran sesi siang sebelumnya telah melewati masa berlaku.',
      expires_at: isoHoursOffset(-6),
      version: 1,
      created_at: isoHoursOffset(-30),
      updated_at: isoHoursOffset(-6),
    },
  ];

  // --- Initial Redacted Audit Logs ---
  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-seed-1',
      timestamp: isoHoursOffset(-15),
      actor_id: 'acc-logas-coord',
      actor_label: 'Budi Santoso',
      actor_role: 'LOGAS',
      action: 'APPLICATION_CONFIRM',
      entity_type: 'APPLICATION',
      entity_ref: 'AR-2026-0201',
      unit_id: 'unit-logas',
      unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      outcome: 'SUCCESS',
      reason: 'Aula Utama GSG telah dikonfirmasi.',
      redacted_diff: {
        booking_status: { before: 'PENDING', after: 'CONFIRMED' },
      },
      correlation_id: 'CORR-SEED-0001',
    },
    {
      id: 'aud-seed-2',
      timestamp: isoHoursOffset(-11),
      actor_id: 'acc-faculty-feb',
      actor_label: 'Hendra Wijaya',
      actor_role: 'FACULTY',
      action: 'APPLICATION_APPROVE_ATOMIC',
      entity_type: 'APPLICATION',
      entity_ref: 'AR-2026-0304',
      unit_id: 'unit-feb',
      unit_name: 'Fakultas Ekonomi dan Bisnis',
      outcome: 'SUCCESS',
      reason: 'Persetujuan surat dan konfirmasi booking Aula Mini FEB.',
      redacted_diff: {
        letter_status: { before: 'PENDING_REVIEW', after: 'APPROVED' },
        booking_status: { before: 'PENDING', after: 'CONFIRMED' },
      },
      correlation_id: 'CORR-SEED-0002',
    },
    {
      id: 'aud-seed-3',
      timestamp: isoHoursOffset(-24),
      actor_id: 'acc-super-1',
      actor_label: 'Raka Pradana',
      actor_role: 'SUPER_ADMIN',
      action: 'ACCOUNT_ACTIVATION_ISSUED',
      entity_type: 'ADMIN_ACCOUNT',
      entity_ref: 'acc-logas-invited',
      unit_id: 'unit-logas',
      unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      outcome: 'SUCCESS',
      reason: 'Tautan aktivasi sekali pakai diterbitkan untuk petugas gedung baru.',
      redacted_diff: {
        activation_pending: { before: false, after: true },
      },
      correlation_id: 'CORR-SEED-0003',
    },
    {
      id: 'aud-seed-4',
      timestamp: isoHoursOffset(-36),
      actor_id: 'acc-logas-coord',
      actor_label: 'Budi Santoso',
      actor_role: 'LOGAS',
      action: 'CALENDAR_BLOCK_CREATED',
      entity_type: 'CALENDAR_ENTRY',
      entity_ref: 'cal-block-gsg-1',
      unit_id: 'unit-logas',
      unit_name: 'Unit Logistik & Aset (LOGAS/ASUS)',
      outcome: 'SUCCESS',
      reason: 'Pemeliharaan rutin fasilitas',
      correlation_id: 'CORR-SEED-0004',
    },
  ];

  return {
    schema_version: DB_SCHEMA_VERSION,
    updated_at: nowIso,
    units,
    buildings,
    rooms,
    roomPolicies,
    applications,
    calendarEntries,
    conflictGroups: [],
    optimizationJobs: [],
    offers,
    adminAccounts,
    adminCredentials,
    adminSessions: [],
    guestTokens,
    activationTokens,
    auditLogs,
    globalConfig,
    tempUploads: [],
    idempotencyRecords: [],
    rateLimits: [],
    historicalUnitExposures: [],
    consultationInquiries: [],
    sequenceCounters: {
      applicationRef: 405,
    },
  };
}
