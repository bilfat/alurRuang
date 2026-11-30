'use client';

// Shared applicant-portal storage keys, safe sessionStorage helpers, and Indonesian display labels.
// Privacy: strictly uses sessionStorage for transient receipt & tracking lookup state — NEVER localStorage.
// PRD Ref: P05–P14, B02, B11; Design Ref: §10, §16.2, §16.3

import type {
  ApplicantCategory,
  ApprovalRoute,
  EventCategory,
  FacilityType,
} from '@/types/domain';
import type { TrackingLookupResponse } from '@/lib/api';

export const RECEIPT_STORAGE_KEY = 'alurruang:receipt:v1';
export const TRACKING_STORAGE_KEY = 'alurruang:tracking-result:v1';

export interface StoredReceiptPayload {
  application_id: string;
  reference: string;
  event_name: string;
  room_name: string;
  building_name: string;
  owner_unit_name: string;
  facility_type: FacilityType;
  approval_route: ApprovalRoute;
  start_iso: string;
  end_iso: string;
  guest_access_code: string;
  warning_pending_overlap_count: number;
  created_at: string;
}

export interface StoredTrackingPayload {
  response: TrackingLookupResponse;
  looked_up_at: string;
}

function hasSessionStorage(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage !== null;
  } catch {
    return false;
  }
}

export function writeReceiptStorage(payload: StoredReceiptPayload): void {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.setItem(RECEIPT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore restricted sessionStorage errors
  }
}

export function readReceiptStorage(): StoredReceiptPayload | null {
  if (!hasSessionStorage()) return null;
  try {
    const raw = sessionStorage.getItem(RECEIPT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredReceiptPayload>;
    if (!parsed.application_id || !parsed.reference || !parsed.guest_access_code) {
      return null;
    }
    return parsed as StoredReceiptPayload;
  } catch {
    return null;
  }
}

export function clearReceiptStorage(): void {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.removeItem(RECEIPT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function writeTrackingStorage(payload: StoredTrackingPayload): void {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.setItem(TRACKING_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore
  }
}

export function readTrackingStorage(): StoredTrackingPayload | null {
  if (!hasSessionStorage()) return null;
  try {
    const raw = sessionStorage.getItem(TRACKING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTrackingPayload>;
    if (!parsed.response || !parsed.response.status) return null;
    return parsed as StoredTrackingPayload;
  } catch {
    return null;
  }
}

export function clearTrackingStorage(): void {
  if (!hasSessionStorage()) return;
  try {
    sessionStorage.removeItem(TRACKING_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export const APPLICANT_CATEGORY_LABELS: Record<ApplicantCategory, string> = {
  UKM: 'Unit Kegiatan Mahasiswa (UKM)',
  ORMAWA: 'Organisasi Kemahasiswaan (Ormawa / Hima)',
  MAHASISWA_MANDIRI: 'Mahasiswa Mandiri (Tanpa Afiliasi Organisasi/Fakultas)',
  MAHASISWA: 'Mahasiswa (Berafiliasi Unit/Organisasi)',
  UNIT_INTERNAL: 'Unit Internal Kampus',
};

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  SEMINAR: 'Seminar & Kuliah Umum',
  WORKSHOP: 'Pelatihan & Lokakarya',
  LOMBA: 'Kompetisi & Lomba',
  RAPAT: 'Rapat Koordinasi',
  KEGIATAN_MAHASISWA: 'Kegiatan Kemahasiswaan',
  LAINNYA: 'Kegiatan Lainnya',
};

export const REVISION_FIELD_LABELS: Record<string, string> = {
  event_name: 'Nama Kegiatan',
  event_description: 'Tujuan & Deskripsi Kegiatan',
  participant_count: 'Jumlah Peserta',
  required_amenities: 'Fasilitas Wajib',
  notes: 'Catatan Tambahan',
  schedule: 'Jadwal / Ruangan (gunakan Pemulihan)',
  surat_permohonan: 'Surat Permohonan Peminjaman',
  proposal: 'Proposal Kegiatan',
  dokumen_pendukung: 'Dokumen Pendukung',
  layout_ruangan: 'Denah / Layout Penggunaan Ruangan',
  surat_izin_keramaian: 'Surat Rekomendasi Keamanan / Keramaian',
};

export function getRevisionFieldLabel(fieldKey: string): string {
  return REVISION_FIELD_LABELS[fieldKey] ?? fieldKey.replace(/_/g, ' ');
}

export function getApprovalRouteLabel(route: ApprovalRoute): string {
  return route === 'PUBLIC_TWO_STAGE'
    ? 'Jalur Umum (2 Tahap: DKKA/Ditmawa → ASUS/Pengelola Gedung)'
    : 'Jalur Fakultas (1 Tahap: Kemahasiswaan Fakultas)';
}

export function getFacilityTypeLabel(type: FacilityType): string {
  return type === 'PUBLIC' ? 'Fasilitas Umum' : 'Fasilitas Fakultas';
}

export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
