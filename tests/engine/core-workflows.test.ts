import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, ApiClientError } from '@/lib/api';
import { getDbSnapshot, resetDbToSeed, subscribeDb } from '@/lib/engine/db';
import {
  SEED_ACTIVATION_TOKEN,
  SEED_CREDENTIALS,
  SEED_GUEST_CODES,
} from '@/lib/engine/seed';

async function expectApiError(
  promise: Promise<unknown>,
  expectedStatus: number,
  expectedCode?: string,
): Promise<ApiClientError> {
  try {
    await promise;
    throw new Error(`Expected ApiClientError with status ${expectedStatus}, but resolved`);
  } catch (err) {
    expect(err).toBeInstanceOf(ApiClientError);
    const apiErr = err as ApiClientError;
    expect(apiErr.status).toBe(expectedStatus);
    if (expectedCode) {
      expect(apiErr.code).toBe(expectedCode);
    }
    return apiErr;
  }
}

function futureWibDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '12';
  const day = parts.find((p) => p.type === 'day')?.value ?? '15';
  return `${y}-${m}-${day}`;
}

describe('AlurRuang Engine — Core Workflows, Auth, Concurrency & Privacy', () => {
  beforeEach(async () => {
    resetDbToSeed();
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.clear();
    }
    if (typeof document !== 'undefined') {
      document.cookie = 'alurruang_admin_session=; Path=/; Max-Age=0';
    }
  });

  it('runs the full Public 2-stage workflow with idempotency, blob preview, and LOGAS pre-stage-2 isolation', async () => {
    let notified = 0;
    const unsub = subscribeDb(() => {
      notified += 1;
    });

    // 1. Upload a real PDF blob
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a]);
    const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
    const uploaded = await api.public.uploadTemporaryFile(pdfBlob, {
      kind: 'surat_permohonan',
      label: 'Surat Permohonan Peminjaman',
      filename: 'surat-seminar-ux.pdf',
      mime_type: 'application/pdf',
    });
    expect(uploaded.upload_id).toBeTruthy();

    // 2. Submit public application with idempotency_key
    const targetDate = futureWibDate(35);
    const idempotencyKey = 'idem-public-flow-1';
    const createPayload = {
      room_id: 'room-gsg-rapat',
      applicant: {
        full_name: 'Rina Lestari',
        identity_number: '1301220099',
        category: 'UKM' as const,
        organization_name: 'UKM Desain Produk',
        email: 'rina.lestari@simulasi.kampus.id',
        phone_number: '+6281234567890',
      },
      event_name: 'Lokakarya Riset Pengguna Kampus',
      event_category: 'WORKSHOP' as const,
      event_description: 'Pelatihan riset pengguna dan pengujian prototipe bagi anggota UKM.',
      participant_count: 30,
      required_amenities: ['Proyektor', 'AC'],
      start_iso: `${targetDate}T09:00:00+07:00`,
      end_iso: `${targetDate}T11:00:00+07:00`,
      flexibility: {
        time_flexible: false,
        room_flexible: false,
        candidate_room_ids: [],
      },
      upload_ids: [uploaded.upload_id],
      consent_accepted: true,
      idempotency_key: idempotencyKey,
    };

    const created = await api.public.createApplication(createPayload);
    const duplicate = await api.public.createApplication(createPayload);

    // Idempotency: exact same application returned, no duplicate created
    expect(duplicate.application.id).toBe(created.application.id);
    expect(created.application.letter_status).toBe('PENDING_REVIEW');
    expect(created.application.booking_status).toBe('NOT_SUBMITTED');
    expect(created.application.approval_route).toBe('PUBLIC_TWO_STAGE');
    expect(created.guest_access_code.length).toBeGreaterThanOrEqual(32);
    expect(notified).toBeGreaterThan(0);

    // Guest session must be in sessionStorage, NEVER in localStorage
    expect(sessionStorage.getItem('alurruang:guest-session:v1')).toBeTruthy();
    expect(localStorage.getItem('alurruang:guest-session:v1')).toBeNull();
    const rawDbStr = localStorage.getItem('alurruang:db:v1') ?? '';
    expect(rawDbStr).not.toContain(created.guest_access_code);

    // 3. LOGAS pre-stage-2 isolation check
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });

    const logasInboxBefore = await api.admin.listApplications({});
    expect(
      logasInboxBefore.items.some((a) => a.id === created.application.id),
    ).toBe(false);

    // Direct detail & document access MUST be 403 for LOGAS pre-stage-2
    await expectApiError(api.admin.getApplication(created.application.id), 403);
    const firstDocId = created.application.documents?.[0]?.id;
    expect(firstDocId).toBeTruthy();
    await expectApiError(api.documents.requestAccess(firstDocId!), 403);
    await api.auth.logout();

    // 4. Ditmawa approves letter (ACC != CONFIRMED)
    await api.auth.login({
      email: SEED_CREDENTIALS.ditmawa.email,
      password: SEED_CREDENTIALS.ditmawa.password,
    });
    const ditmawaDetail = await api.admin.getApplication(created.application.id);
    expect(ditmawaDetail.allowed_actions).toContain('APPROVE_LETTER');

    // Ditmawa CAN preview document
    const ditmawaDocAccess = await api.documents.requestAccess(firstDocId!);
    expect(ditmawaDocAccess.access_token).toBeTruthy();
    expect(ditmawaDocAccess.mime_type).toBe('application/pdf');

    const approved = await api.admin.decideApplication(created.application.id, {
      action: 'APPROVE',
      expected_version: ditmawaDetail.version,
      checklist_confirmed: true,
      reason_public: 'Berkas permohonan telah sesuai ketentuan administratif.',
    });
    expect(approved.data.letter_status).toBe('APPROVED');
    expect(approved.data.booking_status).toBe('NOT_SUBMITTED');

    // Still NOT on calendar as confirmed
    const availAfterAcc = await api.public.getAvailability({
      room_id: 'room-gsg-rapat',
      date_from: `${targetDate}T00:00:00+07:00`,
      date_to: `${targetDate}T23:59:59+07:00`,
    });
    expect(
      availAfterAcc.entries.some((e) => e.state === 'CONFIRMED'),
    ).toBe(false);
    await api.auth.logout();

    // 5. Guest submits stage-2 to building (idempotent)
    await api.guest.exchangeAccess({
      access_code: created.guest_access_code,
      application_id: created.application.id,
    });
    const guestDetailBeforeSubmit = await api.guest.getApplication(created.application.id);
    expect(guestDetailBeforeSubmit.allowed_actions).toContain('SUBMIT_TO_BUILDING');

    const submitted1 = await api.guest.submitToBuilding({
      expected_version: guestDetailBeforeSubmit.version,
      idempotency_key: 'idem-submit-bld-1',
    });
    const submitted2 = await api.guest.submitToBuilding({
      expected_version: guestDetailBeforeSubmit.version,
      idempotency_key: 'idem-submit-bld-1',
    });
    expect(submitted1.data.booking_status).toBe('PENDING');
    expect(submitted2.data.booking_status).toBe('PENDING');
    expect(submitted2.version).toBe(submitted1.version);

    // 6. LOGAS now sees it in inbox, can read document, and confirms booking
    await api.auth.login({
      email: SEED_CREDENTIALS.logasGsg.email,
      password: SEED_CREDENTIALS.logasGsg.password,
    });
    const logasInboxAfter = await api.admin.listApplications({});
    expect(
      logasInboxAfter.items.some((a) => a.id === created.application.id),
    ).toBe(true);

    const logasDocAccess = await api.documents.requestAccess(firstDocId!);
    expect(logasDocAccess.access_token).toBeTruthy();

    const logasDetail = await api.admin.getApplication(created.application.id);
    const confirmed = await api.admin.decideApplication(created.application.id, {
      action: 'CONFIRM',
      expected_version: logasDetail.version,
      checklist_confirmed: true,
      idempotency_key: 'idem-confirm-1',
      reason_public: 'Ruang Rapat GSG dikonfirmasi untuk kegiatan tersebut.',
    });
    expect(confirmed.data.letter_status).toBe('APPROVED');
    expect(confirmed.data.booking_status).toBe('CONFIRMED');

    // Calendar now reflects confirmed slot
    const availAfterConfirm = await api.public.getAvailability({
      room_id: 'room-gsg-rapat',
      date_from: `${targetDate}T00:00:00+07:00`,
      date_to: `${targetDate}T23:59:59+07:00`,
    });
    expect(
      availAfterConfirm.entries.some((e) => e.state === 'CONFIRMED'),
    ).toBe(true);

    unsub();
  });

  it('enforces LOGAS building scope and permission to create public buildings', async () => {
    // logasGsg only has GSG & can_create_public_buildings: false
    await api.auth.login({
      email: SEED_CREDENTIALS.logasGsg.email,
      password: SEED_CREDENTIALS.logasGsg.password,
    });

    // app-05 is in Auditorium -> 403
    await expectApiError(api.admin.getApplication('app-05'), 403);

    // Cannot create public building -> 403
    await expectApiError(
      api.admin.createBuilding({
        code: 'GS-BARU',
        name: 'Gedung Serba Guna Utara',
        location: 'Kawasan Utara',
        description: 'Gedung kegiatan mahasiswa wilayah utara.',
        is_active: true,
      }),
      403,
    );

    // Coordinator CAN create public building and automatically gains scope
    await api.auth.logout();
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });
    const newBld = await api.admin.createBuilding({
      code: 'GS-UTARA',
      name: 'Gedung Serba Guna Utara',
      location: 'Kawasan Utara',
      description: 'Gedung kegiatan mahasiswa wilayah utara.',
      is_active: true,
    });
    expect(newBld.data.facility_type).toBe('PUBLIC');
    const me = await api.auth.getMe();
    expect(me.data.assignment.building_ids).toContain(newBld.data.id);
  });

  it('executes Faculty 1-stage atomic approve+confirm and rolls back completely on conflict', async () => {
    // FEB admin cannot access FIF application -> 403
    await api.auth.login({
      email: SEED_CREDENTIALS.facultyFeb.email,
      password: SEED_CREDENTIALS.facultyFeb.password,
    });
    await expectApiError(api.admin.getApplication('app-16'), 403);
    await api.auth.logout();

    // FIF admin approves app-16 (conflicting with app-17 on same Lab Multimedia FIF slot)
    await api.auth.login({
      email: SEED_CREDENTIALS.facultyFif.email,
      password: SEED_CREDENTIALS.facultyFif.password,
    });
    const app16Before = await api.admin.getApplication('app-16');
    const app17Before = await api.admin.getApplication('app-17');

    const app16Approved = await api.admin.decideApplication('app-16', {
      action: 'APPROVE_ATOMIC',
      expected_version: app16Before.version,
      checklist_confirmed: true,
      idempotency_key: 'idem-fif-atomic-16',
      reason_public: 'Disetujui dan jadwal Lab Multimedia FIF dikonfirmasi.',
    });
    expect(app16Approved.data.letter_status).toBe('APPROVED');
    expect(app16Approved.data.booking_status).toBe('CONFIRMED');

    // Now attempting APPROVE_ATOMIC on app-17 (same slot) MUST fail 409 with ZERO partial update
    const app17Refreshed = await api.admin.getApplication('app-17');
    expect(app17Refreshed.data.conflict_state).toBe('SLOT_UNAVAILABLE');
    await expectApiError(
      api.admin.decideApplication('app-17', {
        action: 'APPROVE_ATOMIC',
        expected_version: app17Refreshed.version,
        checklist_confirmed: true,
        idempotency_key: 'idem-fif-atomic-17',
      }),
      409,
    );

    const app17AfterFailed = await api.admin.getApplication('app-17');
    expect(app17AfterFailed.data.letter_status).toBe('PENDING_REVIEW');
    expect(app17AfterFailed.data.booking_status).toBe('PENDING');
    expect(app17AfterFailed.version).toBe(app17Refreshed.version);
    expect(app17Before.data.id).toBe('app-17');
  });

  it('rejects stale expected_version with 409 STALE_VERSION', async () => {
    await api.auth.login({
      email: SEED_CREDENTIALS.ditmawa.email,
      password: SEED_CREDENTIALS.ditmawa.password,
    });
    const initial = await api.admin.getApplication('app-01');

    // First reviewer approves
    await api.admin.decideApplication('app-01', {
      action: 'APPROVE',
      expected_version: initial.version,
      checklist_confirmed: true,
    });

    // Second reviewer holding stale version gets 409 STALE_VERSION
    await expectApiError(
      api.admin.decideApplication('app-01', {
        action: 'REJECT',
        expected_version: initial.version,
        reason_public: 'Ditolak oleh pemeriksa kedua.',
      }),
      409,
      'STALE_VERSION',
    );
  });

  it('enforces half-open interval & buffer rules on blocks/external schedules and forbids Ditmawa calendar writes', async () => {
    // Ditmawa cannot write calendar
    await api.auth.login({
      email: SEED_CREDENTIALS.ditmawa.email,
      password: SEED_CREDENTIALS.ditmawa.password,
    });
    const d = futureWibDate(40);
    await expectApiError(
      api.admin.createBlock({
        room_id: 'room-gsg-rapat',
        start_iso: `${d}T08:00:00+07:00`,
        end_iso: `${d}T10:00:00+07:00`,
        block_category: 'MAINTENANCE',
        reason_internal: 'Pemeriksaan AC rutin.',
      }),
      403,
    );
    await api.auth.logout();

    // LOGAS coordinator sets buffer_minutes = 0 on room-gsg-rapat, creates 08:00-10:00 block & adjacent 10:00-12:00 external
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });
    const policy = await api.admin.getRoomPolicy('room-gsg-rapat');
    await api.admin.updateRoomPolicy('room-gsg-rapat', {
      ...policy.data,
      inherit_global: false,
      buffer_minutes: 0,
      expected_version: policy.version,
    });

    const blk = await api.admin.createBlock({
      room_id: 'room-gsg-rapat',
      start_iso: `${d}T08:00:00+07:00`,
      end_iso: `${d}T10:00:00+07:00`,
      block_category: 'MAINTENANCE',
      reason_public: 'Perawatan ruang',
      reason_internal: 'Perawatan berkala sistem kelistrikan.',
    });
    expect(blk.data.source_type).toBe('BLOCK');

    // Adjacent 10:00-12:00 succeeds when buffer === 0
    const ext = await api.admin.createExternalSchedule({
      room_id: 'room-gsg-rapat',
      start_iso: `${d}T10:00:00+07:00`,
      end_iso: `${d}T12:00:00+07:00`,
      external_source_ref: 'SK-REK-2026-88',
      external_category: 'Rapat Senat',
      reason_internal: 'Jadwal rapat senat akademik terjadwal di luar portal.',
    });
    expect(ext.data.source_type).toBe('EXTERNAL');

    // Overlapping block is rejected 409
    await expectApiError(
      api.admin.createBlock({
        room_id: 'room-gsg-rapat',
        start_iso: `${d}T09:30:00+07:00`,
        end_iso: `${d}T10:30:00+07:00`,
        block_category: 'INTERNAL_EVENT',
        reason_internal: 'Bentrok perawatan.',
      }),
      409,
    );

    // Enable buffer_minutes = 15, then adjacent 12:00-14:00 MUST reject 409 because of buffer!
    const policy2 = await api.admin.getRoomPolicy('room-gsg-rapat');
    await api.admin.updateRoomPolicy('room-gsg-rapat', {
      ...policy2.data,
      inherit_global: false,
      buffer_minutes: 15,
      expected_version: policy2.version,
    });

    await expectApiError(
      api.admin.createBlock({
        room_id: 'room-gsg-rapat',
        start_iso: `${d}T12:00:00+07:00`,
        end_iso: `${d}T14:00:00+07:00`,
        block_category: 'INTERNAL_EVENT',
        reason_internal: 'Terlalu dekat dengan jadwal sebelumnya.',
      }),
      409,
    );
  });

  it('enforces cancellation lifecycle for pre-confirmed, confirmed, and past-end bookings', async () => {
    // 1. Pre-confirmed direct cancel (app-01)
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-01']! });
    const app01 = await api.guest.getApplication('app-01');
    const cancelled01 = await api.guest.cancelApplication({
      expected_version: app01.version,
      reason: 'Kegiatan ditunda ke semester berikutnya.',
    });
    expect(cancelled01.data.booking_status).toBe('CANCELLED');
    expect(cancelled01.data.request_lifecycle).toBe('CLOSED');

    // 2. Confirmed future booking (app-05): request cancellation -> stays CONFIRMED until LOGAS approves
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-05']! });
    const app05 = await api.guest.getApplication('app-05');
    const reqCancel = await api.guest.cancelApplication({
      expected_version: app05.version,
      reason: 'Narasumber utama berhalangan hadir.',
    });
    expect(reqCancel.data.cancellation_status).toBe('REQUESTED');
    expect(reqCancel.data.booking_status).toBe('CONFIRMED');
    expect(reqCancel.data.request_lifecycle).toBe('ACTIVE');

    // LOGAS approves cancellation -> slot released
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });
    const approvedCancel = await api.admin.decideApplication('app-05', {
      action: 'APPROVE_CANCELLATION',
      expected_version: reqCancel.version,
      reason_public: 'Permintaan pembatalan disetujui dan slot dikembalikan.',
    });
    expect(approvedCancel.data.cancellation_status).toBe('APPROVED');
    expect(approvedCancel.data.booking_status).toBe('CANCELLED');
    expect(approvedCancel.data.request_lifecycle).toBe('CLOSED');
    const db = getDbSnapshot();
    const calEntry = db.calendarEntries.find((c) => c.application_id === 'app-05');
    expect(calEntry?.status).toBe('CANCELLED');
    await api.auth.logout();

    // 3. Past-end confirmed booking (app-09) disallows cancellation
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-09']! });
    const app09 = await api.guest.getApplication('app-09');
    expect(app09.allowed_actions).not.toContain('REQUEST_CANCELLATION');
    await expectApiError(
      api.guest.cancelApplication({
        expected_version: app09.version,
        reason: 'Ingin membatalkan kegiatan yang sudah lewat.',
      }),
      409,
    );
  });

  it('protects tracking privacy for single/duplicate matches and enforces 429 rate limits', async () => {
    // Unique match returns minimal summary with zero PII
    const single = await api.public.lookupTracking({
      applicant_name: '  citra dewi  ',
      event_name: '  WORKSHOP FOTOGRAFI JURNALISTIK  ',
    });
    expect(single.status).toBe('SINGLE_MATCH');
    if (single.status === 'SINGLE_MATCH') {
      expect(single.summary.reference).toBeTruthy();
      expect('applicant' in single.summary).toBe(false);
      expect('id' in single.summary).toBe(false);
      expect('start_iso' in single.summary).toBe(false);
    }

    // Duplicate pair hides all records and requests private code
    const dup = await api.public.lookupTracking({
      applicant_name: 'Andi Pratama',
      event_name: 'Rapat Koordinasi Tahunan',
    });
    expect(dup.status).toBe('MULTIPLE_MATCHES');
    expect('items' in dup).toBe(false);

    // Rate limit kicks in after sliding window threshold
    let rateErr: ApiClientError | null = null;
    for (let i = 0; i < 10; i += 1) {
      try {
        await api.public.lookupTracking({
          applicant_name: 'Tidak Ada',
          event_name: `Acara Acak ${i}`,
        });
      } catch (e) {
        if (e instanceof ApiClientError && e.status === 429) {
          rateErr = e;
          break;
        }
      }
    }
    expect(rateErr).not.toBeNull();
    expect(rateErr?.retry_after).toBeGreaterThan(0);

    // Admin login rate limit on repeated failed attempts
    let loginRateErr: ApiClientError | null = null;
    for (let i = 0; i < 10; i += 1) {
      try {
        await api.auth.login({
          email: SEED_CREDENTIALS.ditmawa.email,
          password: 'WrongPassword!123',
        });
      } catch (e) {
        if (e instanceof ApiClientError && e.status === 429) {
          loginRateErr = e;
          break;
        }
      }
    }
    expect(loginRateErr).not.toBeNull();
    expect(loginRateErr?.retry_after).toBeGreaterThan(0);
  });

  it('enforces Super Admin operational bans, last-admin guards, single-use activation, and session invalidation', async () => {
    await api.auth.login({
      email: SEED_CREDENTIALS.superAdmin.email,
      password: SEED_CREDENTIALS.superAdmin.password,
    });

    // Super Admin forbidden from operational applications & private docs
    await expectApiError(api.admin.listApplications({}), 403);
    await expectApiError(api.admin.getApplication('app-01'), 403);
    await expectApiError(
      api.admin.decideApplication('app-01', {
        action: 'APPROVE',
        expected_version: 1,
        checklist_confirmed: true,
      }),
      403,
    );
    const firstSeedDoc = getDbSnapshot().applications.find((a) => a.id === 'app-01')?.documents?.[0];
    expect(firstSeedDoc).toBeTruthy();
    await expectApiError(api.documents.requestAccess(firstSeedDoc!.id), 403);

    // Guard: cannot deactivate last Super Admin
    const accounts = await api.super.listAccounts({});
    const superAcc = accounts.items.find((a) => a.role === 'SUPER_ADMIN')!;
    await expectApiError(
      api.super.deactivateAccount(superAcc.id, {
        expected_version: superAcc.version,
        reason: 'Coba nonaktifkan super admin terakhir.',
      }),
      409,
    );

    // Guard: cannot deactivate last active admin of active unit (Ditmawa)
    const ditmawaAcc = accounts.items.find((a) => a.role === 'DITMAWA')!;
    await expectApiError(
      api.super.deactivateAccount(ditmawaAcc.id, {
        expected_version: ditmawaAcc.version,
        reason: 'Coba nonaktifkan admin terakhir Ditmawa.',
      }),
      409,
    );

    // Orphan building appears in Super Admin orphan list
    const orphans = await api.super.listOrphanBuildings();
    expect(orphans.some((b) => b.id === 'bld-barat')).toBe(true);

    // Single-use activation token works once and fails second time
    await api.auth.logout();
    const activated = await api.auth.activate({
      token: SEED_ACTIVATION_TOKEN,
      new_password: 'NewActivatedPass!2026',
    });
    expect(activated.email).toBe(SEED_CREDENTIALS.logasInvited.email);

    await expectApiError(
      api.auth.activate({
        token: SEED_ACTIVATION_TOKEN,
        new_password: 'AnotherPassword!2026',
      }),
      400,
    );

    // Newly activated account can log in
    const loginRes = await api.auth.login({
      email: SEED_CREDENTIALS.logasInvited.email,
      password: 'NewActivatedPass!2026',
    });
    expect(loginRes.account.role).toBe('LOGAS');

    // Editing assignment by Super Admin invalidates existing sessions of that account
    const activatedSessionCookie = document.cookie;
    await api.auth.logout();
    await api.auth.login({
      email: SEED_CREDENTIALS.superAdmin.email,
      password: SEED_CREDENTIALS.superAdmin.password,
    });
    const refreshedAccounts = await api.super.listAccounts({});
    const invitedAcc = refreshedAccounts.items.find(
      (a) => a.email === SEED_CREDENTIALS.logasInvited.email,
    )!;
    await api.super.updateAssignment(invitedAcc.id, {
      unit_ids: ['unit-logas'],
      building_ids: ['bld-auditorium', 'bld-barat'],
      can_create_public_buildings: false,
      expected_version: invitedAcc.assignment.version,
    });
    await api.auth.logout();

    // Restore old cookie -> must be 401!
    document.cookie = activatedSessionCookie;
    await expectApiError(api.auth.getMe(), 401);
  });

  it('revokes old guest token and active guest session when admin reissues guest access', async () => {
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-01']! });
    const before = await api.guest.getApplication('app-01');
    expect(before.data.id).toBe('app-01');

    // Ditmawa reissues guest access
    await api.auth.login({
      email: SEED_CREDENTIALS.ditmawa.email,
      password: SEED_CREDENTIALS.ditmawa.password,
    });
    const reissued = await api.admin.reissueGuestAccess('app-01', {
      expected_version: before.version,
      reason: 'Pemohon kehilangan tautan akses setelah verifikasi identitas.',
      verification_method: 'VERIFIKASI_KTM_LANGSUNG',
      verified_confirmed: true,
    });
    expect(reissued.guest_access_code).not.toBe(SEED_GUEST_CODES['app-01']);
    await api.auth.logout();

    // Existing guest sessionStorage session MUST now fail with 401
    await expectApiError(api.guest.getApplication('app-01'), 401);

    // Old token fails exchange
    await expectApiError(
      api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-01']! }),
      401,
    );

    // New token succeeds
    await api.guest.exchangeAccess({ access_code: reissued.guest_access_code });
    const after = await api.guest.getApplication('app-01');
    expect(after.data.id).toBe('app-01');
  });

  it('enforces 429 rate limiting on repeated failed guest.exchangeAccess attempts', async () => {
    let rateErr: ApiClientError | null = null;
    for (let i = 0; i < 12; i += 1) {
      try {
        await api.guest.exchangeAccess({
          access_code: `deadbeef0000000000000000000000${String(i).padStart(2, '0')}`,
        });
      } catch (e) {
        if (e instanceof ApiClientError && e.status === 429) {
          rateErr = e;
          break;
        }
        expect(e).toBeInstanceOf(ApiClientError);
        expect((e as ApiClientError).status).toBe(401);
      }
    }
    expect(rateErr).not.toBeNull();
    expect(rateErr?.code).toBe('RATE_LIMITED');
    expect(rateErr?.retry_after).toBeGreaterThan(0);
  });

  it('keeps guest.listOffers read-only without notifying subscribeDb when no offer expired', async () => {
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-gsg-b']! });
    let notifyCount = 0;
    const unsub = subscribeDb(() => {
      notifyCount += 1;
    });

    const offers = await api.guest.listOffers();
    expect(offers.length).toBeGreaterThanOrEqual(1);
    expect(offers[0]?.status).toBe('OPEN');
    expect(notifyCount).toBe(0);

    unsub();
  });

  it('enforces strict role & scope authorization on getBuilding, getRoom, getRoomPolicy, and faculty createBuilding', async () => {
    // 1. DITMAWA: can read PUBLIC facilities/policy (read-only), 403 on FACULTY building/room/policy
    await api.auth.login({
      email: SEED_CREDENTIALS.ditmawa.email,
      password: SEED_CREDENTIALS.ditmawa.password,
    });
    const pubPolicy = await api.admin.getRoomPolicy('room-gsg-utama');
    expect(pubPolicy.allowed_actions).toEqual([]);
    await expectApiError(api.admin.getBuilding('bld-fif'), 403);
    await expectApiError(api.admin.getRoom('room-fif-lab'), 403);
    await expectApiError(api.admin.getRoomPolicy('room-fif-lab'), 403);
    await api.auth.logout();

    // 2. LOGAS (GSG-only): can read/write GSG room policy, 403 on unassigned Auditorium & Faculty policies
    await api.auth.login({
      email: SEED_CREDENTIALS.logasGsg.email,
      password: SEED_CREDENTIALS.logasGsg.password,
    });
    const gsgPolicy = await api.admin.getRoomPolicy('room-gsg-utama');
    expect(gsgPolicy.allowed_actions).toContain('EDIT_FACILITY');
    await expectApiError(api.admin.getRoomPolicy('room-aud-utama'), 403);
    await expectApiError(api.admin.getRoomPolicy('room-fif-lab'), 403);
    await api.auth.logout();

    // 3. FACULTY (FIF): 403 on out-of-scope unit_id in createBuilding & 403 on public/other-faculty policy
    await api.auth.login({
      email: SEED_CREDENTIALS.facultyFif.email,
      password: SEED_CREDENTIALS.facultyFif.password,
    });
    await expectApiError(
      api.admin.createBuilding({
        code: 'FEB-HACK',
        name: 'Gedung Lintas Fakultas',
        location: 'Kawasan FEB',
        description: 'Percobaan pembuatan gedung di luar fakultas penugasan.',
        unit_id: 'unit-feb',
      }),
      403,
      'FORBIDDEN_SCOPE',
    );
    await expectApiError(api.admin.getRoomPolicy('room-gsg-utama'), 403);
    await expectApiError(api.admin.getRoomPolicy('room-feb-aula'), 403);
    const fifPolicy = await api.admin.getRoomPolicy('room-fif-lab');
    expect(fifPolicy.allowed_actions).toContain('EDIT_FACILITY');
    await api.auth.logout();

    // 4. SUPER_ADMIN: read-only on getRoomPolicy (no EDIT_FACILITY)
    await api.auth.login({
      email: SEED_CREDENTIALS.superAdmin.email,
      password: SEED_CREDENTIALS.superAdmin.password,
    });
    const superPolicy = await api.admin.getRoomPolicy('room-gsg-utama');
    expect(superPolicy.allowed_actions).toEqual([]);
  });

  it('seeds representative records covering every letter, booking, cancellation, conflict, and lifecycle status', () => {
    const db = getDbSnapshot();
    const letterSet = new Set(db.applications.map((a) => a.letter_status));
    const bookingSet = new Set(db.applications.map((a) => a.booking_status));
    const cancelSet = new Set(db.applications.map((a) => a.cancellation_status));
    const conflictSet = new Set(db.applications.map((a) => a.conflict_state));
    const lifecycleSet = new Set(db.applications.map((a) => a.request_lifecycle));

    expect(Array.from(letterSet).sort()).toEqual([
      'APPROVED',
      'PENDING_REVIEW',
      'REJECTED',
      'REVISION_REQUIRED',
    ]);
    expect(Array.from(bookingSet).sort()).toEqual([
      'CANCELLED',
      'CONFIRMED',
      'NOT_SUBMITTED',
      'PENDING',
      'REJECTED',
      'REVISION_REQUIRED',
    ]);
    expect(Array.from(cancelSet).sort()).toEqual([
      'APPROVED',
      'DENIED',
      'NONE',
      'REQUESTED',
    ]);
    expect(Array.from(conflictSet).sort()).toEqual([
      'NONE',
      'POTENTIAL',
      'SLOT_UNAVAILABLE',
    ]);
    expect(Array.from(lifecycleSet).sort()).toEqual(['ACTIVE', 'CLOSED']);
  });

  it('accepts JPG and PNG uploads for foto_gedung and foto_ruangan facility photo kinds', async () => {
    const jpgFile = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'gedung.jpg', {
      type: 'image/jpeg',
    });
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'ruangan.png', {
      type: 'image/png',
    });
    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'bukan-foto.pdf', {
      type: 'application/pdf',
    });

    const buildingUpload = await api.public.uploadTemporaryFile(jpgFile, {
      kind: 'foto_gedung',
      label: 'Foto Gedung',
      filename: jpgFile.name,
      mime_type: jpgFile.type,
    });
    expect(buildingUpload.kind).toBe('foto_gedung');
    expect(buildingUpload.mime_type).toBe('image/jpeg');

    const roomUpload = await api.public.uploadTemporaryFile(pngFile, {
      kind: 'foto_ruangan',
      label: 'Foto Ruangan',
      filename: pngFile.name,
      mime_type: pngFile.type,
    });
    expect(roomUpload.kind).toBe('foto_ruangan');
    expect(roomUpload.mime_type).toBe('image/png');

    await expectApiError(
      api.public.uploadTemporaryFile(pdfFile, {
        kind: 'foto_gedung',
        label: 'Foto Gedung',
        filename: pdfFile.name,
        mime_type: pdfFile.type,
      }),
      422,
      'INVALID_FILE_TYPE',
    );
  });
});
