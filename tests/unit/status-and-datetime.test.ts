import { describe, expect, it } from 'vitest';
import {
  getStatusPresentation,
  resolvePrimaryApplicantStatus,
} from '@/lib/ui/status-map';
import {
  formatWibDate,
  formatWibInterval,
  intervalsOverlap,
  isPastEndTime,
} from '@/lib/ui/date-time';
import type { Application } from '@/types/domain';

function createBaseApplication(
  overrides: Partial<Application> = {},
): Application {
  return {
    id: 'app-01',
    reference: 'AR-2026-0001',
    facility_type: 'PUBLIC',
    approval_route: 'PUBLIC_TWO_STAGE',
    owner_unit_id: 'unit-logas',
    owner_unit_name: 'LOGAS / ASUS',
    building_id: 'bld-gsg',
    building_name: 'Gedung Serba Guna',
    room_id: 'room-gsg-main',
    room_name: 'Aula Utama GSG',
    applicant: {
      full_name: 'Raka Pratama',
      category: 'UKM',
      organization_name: 'UKM Robotika',
      email: 'raka@example.edu',
    },
    event_name: 'Seminar Nasional Inovasi Kampus',
    event_category: 'SEMINAR',
    event_description: 'Seminar tahunan mahasiswa tentang rekayasa sistem.',
    participant_count: 120,
    required_amenities: ['Proyektor', 'Sound System'],
    start_iso: '2026-12-20T01:00:00Z', // 08:00 WIB
    end_iso: '2026-12-20T03:00:00Z', // 10:00 WIB
    flexibility: {
      time_flexible: false,
      room_flexible: false,
      candidate_room_ids: [],
    },
    consent_accepted: true,
    consent_policy_version: 'v1.0',
    active_revision_id: 'rev-1',
    active_revision_number: 1,
    version: 1,
    letter_status: 'PENDING_REVIEW',
    booking_status: 'NOT_SUBMITTED',
    conflict_state: 'NONE',
    cancellation_status: 'NONE',
    request_lifecycle: 'ACTIVE',
    allowed_actions: [],
    created_at: '2026-12-01T02:00:00Z',
    updated_at: '2026-12-01T02:00:00Z',
    ...overrides,
  };
}

describe('getStatusPresentation', () => {
  it('maps letter APPROVED strictly to info tone and Indonesian label (never green)', () => {
    const result = getStatusPresentation('letter', 'APPROVED');
    expect(result.tone).toBe('info');
    expect(result.label).toBe('Surat disetujui');
    expect(result.icon).toBe('FileCheck');
  });

  it('maps booking CONFIRMED strictly to success tone and Indonesian label', () => {
    const result = getStatusPresentation('booking', 'CONFIRMED');
    expect(result.tone).toBe('success');
    expect(result.label).toBe('Booking terkonfirmasi');
    expect(result.icon).toBe('CalendarCheck');
  });

  it('maps unknown enum values safely to neutral fallback', () => {
    const result = getStatusPresentation('booking', 'MYSTERY_STATE');
    expect(result.tone).toBe('neutral');
    expect(result.label).toBe('Status belum diketahui');
  });

  it('maps all key PRD enums cleanly', () => {
    expect(getStatusPresentation('letter', 'REVISION_REQUIRED')).toMatchObject({
      tone: 'revision',
      label: 'Surat perlu revisi',
    });
    expect(getStatusPresentation('booking', 'NOT_SUBMITTED')).toMatchObject({
      tone: 'neutral',
      label: 'Belum diajukan ke gedung',
    });
    expect(getStatusPresentation('conflict', 'POTENTIAL')).toMatchObject({
      tone: 'warning',
      label: 'Ada permintaan bersaing',
    });
    expect(getStatusPresentation('conflict', 'SLOT_UNAVAILABLE')).toMatchObject({
      tone: 'danger',
      label: 'Slot asal tidak tersedia',
    });
    expect(getStatusPresentation('cancellation', 'REQUESTED')).toMatchObject({
      tone: 'warning',
      label: 'Pembatalan menunggu keputusan',
    });
    expect(getStatusPresentation('offer', 'OPEN')).toMatchObject({
      tone: 'offer',
      label: 'Alternatif tersedia',
    });
  });
});

describe('resolvePrimaryApplicantStatus (PRD §4.3 priority order)', () => {
  const beforeEvent = '2026-12-19T00:00:00Z';
  const afterEvent = '2026-12-20T04:00:00Z';

  it('1. prioritizes CLOSED above everything else', () => {
    const cancelled = createBaseApplication({
      request_lifecycle: 'CLOSED',
      booking_status: 'CANCELLED',
      letter_status: 'APPROVED',
      cancellation_status: 'REQUESTED',
    });
    expect(resolvePrimaryApplicantStatus(cancelled, beforeEvent)).toMatchObject({
      code: 'CLOSED_CANCELLED',
      tone: 'neutral',
      label: 'Booking dibatalkan',
    });

    const rejected = createBaseApplication({
      request_lifecycle: 'CLOSED',
      letter_status: 'REJECTED',
      booking_status: 'NOT_SUBMITTED',
    });
    expect(resolvePrimaryApplicantStatus(rejected, beforeEvent)).toMatchObject({
      code: 'CLOSED_REJECTED',
      tone: 'danger',
      label: 'Surat ditolak',
    });
  });

  it('2. prioritizes cancellation REQUESTED over CONFIRMED', () => {
    const app = createBaseApplication({
      letter_status: 'APPROVED',
      booking_status: 'CONFIRMED',
      cancellation_status: 'REQUESTED',
    });
    expect(resolvePrimaryApplicantStatus(app, beforeEvent)).toMatchObject({
      code: 'CANCELLATION_REQUESTED',
      tone: 'warning',
      label: 'Pembatalan menunggu keputusan',
    });
  });

  it('3. resolves CONFIRMED and derived past-time state', () => {
    const confirmedActive = createBaseApplication({
      letter_status: 'APPROVED',
      booking_status: 'CONFIRMED',
    });
    expect(
      resolvePrimaryApplicantStatus(confirmedActive, beforeEvent),
    ).toMatchObject({
      code: 'BOOKING_CONFIRMED',
      tone: 'success',
      label: 'Booking terkonfirmasi',
    });

    expect(
      resolvePrimaryApplicantStatus(confirmedActive, afterEvent),
    ).toMatchObject({
      code: 'BOOKING_ENDED',
      tone: 'neutral',
      label: 'Waktu peminjaman berakhir',
    });
  });

  it('4. prioritizes REVISION_REQUIRED (letter or booking) over SLOT_UNAVAILABLE', () => {
    const letterRev = createBaseApplication({
      letter_status: 'REVISION_REQUIRED',
      booking_status: 'NOT_SUBMITTED',
      conflict_state: 'SLOT_UNAVAILABLE',
    });
    expect(resolvePrimaryApplicantStatus(letterRev, beforeEvent)).toMatchObject({
      code: 'REVISION_REQUIRED',
      tone: 'revision',
      label: 'Surat perlu revisi',
    });

    const bookingRev = createBaseApplication({
      letter_status: 'APPROVED',
      booking_status: 'REVISION_REQUIRED',
      conflict_state: 'SLOT_UNAVAILABLE',
    });
    expect(resolvePrimaryApplicantStatus(bookingRev, beforeEvent)).toMatchObject(
      {
        code: 'REVISION_REQUIRED',
        tone: 'revision',
        label: 'Peminjaman perlu revisi',
      },
    );
  });

  it('5. prioritizes SLOT_UNAVAILABLE over PENDING_REVIEW and APPROVED + NOT_SUBMITTED', () => {
    const app = createBaseApplication({
      letter_status: 'PENDING_REVIEW',
      booking_status: 'NOT_SUBMITTED',
      conflict_state: 'SLOT_UNAVAILABLE',
    });
    expect(resolvePrimaryApplicantStatus(app, beforeEvent)).toMatchObject({
      code: 'SLOT_UNAVAILABLE',
      tone: 'danger',
      label: 'Slot asal tidak tersedia',
    });
  });

  it('6. prioritizes PENDING_REVIEW over booking PENDING (e.g. faculty one-stage initial)', () => {
    const facultyInitial = createBaseApplication({
      facility_type: 'FACULTY',
      approval_route: 'FACULTY_ONE_STAGE',
      letter_status: 'PENDING_REVIEW',
      booking_status: 'PENDING',
    });
    expect(
      resolvePrimaryApplicantStatus(facultyInitial, beforeEvent),
    ).toMatchObject({
      code: 'LETTER_PENDING_REVIEW',
      tone: 'warning',
      label: 'Surat sedang diperiksa',
    });
  });

  it('7. resolves APPROVED + NOT_SUBMITTED as info blue (not confirmed)', () => {
    const publicAcc = createBaseApplication({
      letter_status: 'APPROVED',
      booking_status: 'NOT_SUBMITTED',
    });
    expect(resolvePrimaryApplicantStatus(publicAcc, beforeEvent)).toMatchObject({
      code: 'LETTER_APPROVED_AWAITING_BUILDING_SUBMIT',
      tone: 'info',
      label: 'Surat disahkan DKKA — belum diajukan ke ASUS',
    });
  });

  it('8. resolves booking PENDING after building submit', () => {
    const buildingPending = createBaseApplication({
      letter_status: 'APPROVED',
      booking_status: 'PENDING',
    });
    expect(
      resolvePrimaryApplicantStatus(buildingPending, beforeEvent),
    ).toMatchObject({
      code: 'BOOKING_PENDING',
      tone: 'warning',
      label: 'Menunggu konfirmasi ASUS/LOGAS',
    });
  });
});

describe('date-time helpers (Asia/Jakarta WIB & half-open interval math)', () => {
  it('treats adjacent intervals 08:00–10:00 and 10:00–12:00 WIB as non-overlapping when bufferMinutes = 0', () => {
    const aStart = '2026-12-20T08:00:00+07:00';
    const aEnd = '2026-12-20T10:00:00+07:00';
    const bStart = '2026-12-20T10:00:00+07:00';
    const bEnd = '2026-12-20T12:00:00+07:00';

    expect(intervalsOverlap(aStart, aEnd, bStart, bEnd, 0)).toBe(false);
    expect(intervalsOverlap(aStart, aEnd, bStart, bEnd)).toBe(false);
  });

  it('treats adjacent intervals 08:00–10:00 and 10:00–12:00 WIB as overlapping when bufferMinutes = 15', () => {
    const aStart = '2026-12-20T08:00:00+07:00';
    const aEnd = '2026-12-20T10:00:00+07:00';
    const bStart = '2026-12-20T10:00:00+07:00';
    const bEnd = '2026-12-20T12:00:00+07:00';

    expect(intervalsOverlap(aStart, aEnd, bStart, bEnd, 15)).toBe(true);
  });

  it('returns true when intervals genuinely overlap regardless of buffer', () => {
    expect(
      intervalsOverlap(
        '2026-12-20T08:00:00+07:00',
        '2026-12-20T10:30:00+07:00',
        '2026-12-20T10:00:00+07:00',
        '2026-12-20T12:00:00+07:00',
        0,
      ),
    ).toBe(true);
  });

  it('checks isPastEndTime accurately when endIso <= nowIso in WIB', () => {
    const endIso = '2026-12-20T10:00:00+07:00';
    expect(isPastEndTime(endIso, '2026-12-20T03:00:00Z')).toBe(true); // exact equality (10:00 WIB === 03:00 UTC)
    expect(isPastEndTime(endIso, '2026-12-20T10:01:00+07:00')).toBe(true);
    expect(isPastEndTime(endIso, '2026-12-20T09:59:59+07:00')).toBe(false);
  });

  it('formats WIB date and interval using DD MMM YYYY, HH.mm–HH.mm WIB', () => {
    expect(formatWibDate('2026-12-20T01:00:00Z')).toBe('20 Des 2026');
    expect(
      formatWibInterval('2026-12-20T01:00:00Z', '2026-12-20T03:00:00Z'),
    ).toBe('20 Des 2026, 08.00–10.00 WIB');
  });
});
