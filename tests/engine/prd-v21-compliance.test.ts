import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '@/lib/api';
import { getDbSnapshot, resetDbToSeed } from '@/lib/engine/db';
import { computeRecoveryImpact } from '@/lib/engine/recovery';
import { SEED_CREDENTIALS } from '@/lib/engine/seed';

describe('PRD v2.1 STACK 2026 Compliance (Engine & M1 Simulation)', () => {
  beforeEach(() => {
    resetDbToSeed();
  });

  it('imports real LOGAS/TERRAS rooms with cached photos and source provenance', async () => {
    const db = getDbSnapshot();
    const logasImported = db.rooms.filter(
      (r) => r.source_label === 'LOGAS_TERRAS_IMPORT',
    );
    expect(logasImported.length).toBeGreaterThanOrEqual(42);
    expect(
      logasImported.every(
        (r) =>
          typeof r.photo_url === 'string' &&
          r.photo_url.startsWith('/images/rooms/') &&
          r.capacity > 0,
      ),
    ).toBe(true);

    const facRes = await api.public.listFacilities({ page: 1, page_size: 100 });
    expect(
      facRes.items.some((r) => r.name.includes('Auditorium Gedung Damar')),
    ).toBe(true);
    expect(
      facRes.items.some((r) => r.name.includes('Lapangan Futsal')),
    ).toBe(true);
  });

  it('FR-02 / T05: blocks MAHASISWA_MANDIRI from official booking creation and stores consultation inquiry separately', async () => {
    const beforeApps = getDbSnapshot().applications.length;

    await expect(
      api.public.createApplication({
        room_id: 'room-gsg-utama',
        applicant: {
          full_name: 'Rafi Pratama',
          identity_number: '1301229999',
          category: 'MAHASISWA_MANDIRI',
          email: 'rafi.mandiri@simulasi.kampus.id',
        },
        event_name: 'Diskusi Terbuka Komunitas Bebas',
        event_category: 'DISKUSI' as unknown as 'RAPAT',
        event_description: 'Kegiatan perorangan tanpa naungan UKM atau himpunan.',
        participant_count: 25,
        required_amenities: [],
        start_iso: '2027-02-15T09:00:00+07:00',
        end_iso: '2027-02-15T11:00:00+07:00',
        flexibility: {
          time_flexible: false,
          room_flexible: false,
          candidate_room_ids: [],
        },
        upload_ids: [],
        consent_accepted: true,
        idempotency_key: 'idem-mandiri-block-1',
      }),
    ).rejects.toMatchObject({ status: 422 });

    expect(getDbSnapshot().applications.length).toBe(beforeApps);

    const inquiry = await api.public.submitConsultationInquiry({
      applicant_name: 'Rafi Pratama',
      identity_number: '1301229999',
      email: 'rafi.mandiri@simulasi.kampus.id',
      preferred_room_id: 'room-gsg-utama',
      topic: 'Konsultasi syarat peminjaman mahasiswa mandiri',
      notes: 'Ingin menanyakan mekanisme peminjaman ruang tanpa organisasi.',
    });

    expect(inquiry.status_label).toBe('PERMINTAAN_INFORMASI_SIMULASI');
    expect(inquiry.reference).toMatch(/^INFO-2026-/);

    const afterDb = getDbSnapshot();
    expect(afterDb.applications.length).toBe(beforeApps);
    expect(afterDb.consultationInquiries.length).toBe(1);
    expect(afterDb.auditLogs[0]?.action).toBe('CONSULTATION_INQUIRY_RECORDED');
  });

  it('FR-07 / T07: rejects LOGAS CONFIRM when letter_approved_revision_id does not match active_revision_id', async () => {
    const appId = 'app-04'; // PUBLIC_TWO_STAGE, APPROVED + PENDING at LOGAS
    const liveDb = getDbSnapshot();
    const liveApp = liveDb.applications.find((a) => a.id === appId)!;
    expect(liveApp).toBeDefined();
    liveApp.active_revision_number = 2;
    liveApp.active_revision_id = 'rev_unapproved_v2';

    await api.auth.login(SEED_CREDENTIALS.logasCoordinator);
    const detail = await api.admin.getApplication(appId);

    await expect(
      api.admin.decideApplication(appId, {
        action: 'CONFIRM',
        expected_version: detail.version,
        checklist_confirmed: true,
        reason_public: 'Mencoba konfirmasi meski revisi surat berbeda.',
        idempotency_key: 'idem-fr07-mismatch',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'REVISION_MISMATCH',
    });

    const after = await api.admin.getApplication(appId);
    expect(after.data.booking_status).toBe('PENDING');
  });

  it('FR-08: records revision_id and revision_number in auditLogs on decisions and submission', async () => {
    await api.auth.login(SEED_CREDENTIALS.ditmawa);
    const target = await api.admin.getApplication('app-01');
    await api.admin.decideApplication('app-01', {
      action: 'APPROVE',
      expected_version: target.version,
      checklist_confirmed: true,
      reason_public: 'Surat disahkan DKKA untuk uji audit revision_id.',
    });

    const db = getDbSnapshot();
    const latestAudit = db.auditLogs[0]!;
    expect(latestAudit.action).toBe('APPLICATION_APPROVE');
    expect(latestAudit.revision_id).toBe(target.data.active_revision_id);
    expect(latestAudit.revision_number).toBe(target.data.active_revision_number);
  });

  it('FR-05: recovery preview supplies neutral document review framing', () => {
    const db = getDbSnapshot();
    const app = db.applications.find((a) => a.id === 'app-gsg-b')!;
    const targetRoom = db.rooms.find((r) => r.id === 'room-aud-utama')!;
    const preview = computeRecoveryImpact(
      db,
      app,
      targetRoom,
      app.start_iso,
      app.end_iso,
    );
    expect(preview.neutral_document_notice).toMatch(/perlu peninjauan dokumen/i);
  });

  it('FR-10 M1: student simulation session stays completely isolated from admin privileges', async () => {
    const session = await api.auth.loginStudentDemo('student-sim-ukm');
    expect(session.mode_label).toBe('SIMULASI_MAHASISWA');
    expect(session.affiliation_kind).toBe('UKM');

    const currentStudent = await api.auth.getStudentDemoSession();
    expect(currentStudent?.id).toBe('student-sim-ukm');

    // Admin API remains blocked (401)
    await expect(api.auth.getMe()).rejects.toMatchObject({ status: 401 });
    await expect(
      api.admin.decideApplication('app-01', {
        action: 'APPROVE',
        expected_version: 1,
        reason_public: 'Percobaan bypass dari sesi mahasiswa.',
      }),
    ).rejects.toMatchObject({ status: 401 });

    await api.auth.logoutStudentDemo();
    expect(await api.auth.getStudentDemoSession()).toBeNull();
  });
});
