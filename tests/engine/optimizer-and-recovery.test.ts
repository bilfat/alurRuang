import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, ApiClientError } from '@/lib/api';
import { getDbSnapshot, resetDbToSeed } from '@/lib/engine/db';
import { SEED_CREDENTIALS, SEED_GUEST_CODES } from '@/lib/engine/seed';
import { registerQaHooks } from '@/lib/engine/test-hooks';

async function waitForJobTerminal(jobId: string) {
  for (let i = 0; i < 40; i += 1) {
    const job = await api.admin.getOptimizationJob(jobId);
    if (
      job.status === 'SUCCEEDED' ||
      job.status === 'NO_SOLUTION' ||
      job.status === 'FAILED' ||
      job.status === 'STALE'
    ) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Optimization job ${jobId} did not reach terminal state in time`);
}

describe('AlurRuang Engine — Deterministic Optimizer, Cross-Unit Recovery & QA Hooks', () => {
  beforeEach(() => {
    registerQaHooks();
    window.__alurRuangQA?.clearFaults();
    window.__alurRuangQA?.setEmptyCatalog(false);
    resetDbToSeed();
    sessionStorage.clear();
    document.cookie = 'alurruang_admin_session=; Path=/; Max-Age=0';
  });

  it('solves the 5-event GSG conflict deterministically, isolates pre-stage-2 E, and guards stale input_version', async () => {
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });

    const conflicts = await api.admin.listConflicts({});
    const gsgConflict = conflicts.items.find((c) => c.room_id === 'room-gsg-utama');
    expect(gsgConflict).toBeDefined();

    const detail = await api.admin.getConflict(gsgConflict!.id);

    // Event E (pre-stage-2) must ONLY appear as anonymous aggregate count, never in accessible requests
    expect(detail.data.pre_submit_aggregate_count).toBeGreaterThanOrEqual(1);
    expect(
      detail.data.accessible_request_ids.includes('app-gsg-e'),
    ).toBe(false);
    expect(
      detail.accessible_requests.some((r) => r.id === 'app-gsg-e'),
    ).toBe(false);

    // Actionable requests should contain B, C, D
    expect(detail.data.accessible_request_ids).toContain('app-gsg-b');
    expect(detail.data.accessible_request_ids).toContain('app-gsg-c');
    expect(detail.data.accessible_request_ids).toContain('app-gsg-d');

    // Run deterministic optimizer
    const startedJob = await api.admin.createOptimizationJob({
      conflict_group_id: detail.data.id,
    });
    expect(['QUEUED', 'RUNNING']).toContain(startedJob.status);

    const finished = await waitForJobTerminal(startedJob.id);
    expect(finished.status).toBe('SUCCEEDED');
    expect(['OPTIMAL', 'FEASIBLE']).toContain(finished.solver_status);

    // Event B (room-flexible, 220 cap) -> allocated to Auditorium Utama (300 cap) at same time
    const assignB = finished.result_assignments.find(
      (a) => a.application_id === 'app-gsg-b',
    );
    expect(assignB).toBeDefined();
    expect(assignB?.proposed_room_id).toBe('room-aud-utama');
    expect(assignB?.room_changed).toBe(true);
    expect(assignB?.time_changed).toBe(false);

    // Event C (time-flexible, rigid room GSG) -> allocated to Aula Utama GSG at shifted time
    const assignC = finished.result_assignments.find(
      (a) => a.application_id === 'app-gsg-c',
    );
    expect(assignC).toBeDefined();
    expect(assignC?.proposed_room_id).toBe('room-gsg-utama');
    expect(assignC?.room_changed).toBe(false);
    expect(assignC?.time_changed).toBe(true);

    // Event D (rigid room & time, 480 cap) -> unallocated with specific reason
    const unallocD = finished.unallocated.find(
      (u) => u.application_id === 'app-gsg-d',
    );
    expect(unallocD).toBeDefined();
    expect(unallocD?.reasons.length).toBeGreaterThan(0);

    // Event E (pre-stage-2) must NOT appear in assignments OR unallocated
    expect(
      finished.result_assignments.some((a) => a.application_id === 'app-gsg-e'),
    ).toBe(false);
    expect(
      finished.unallocated.some((u) => u.application_id === 'app-gsg-e'),
    ).toBe(false);

    // Event A (confirmed fixed obstacle) must never be moved
    const dbAfterOpt = getDbSnapshot();
    const appA = dbAfterOpt.applications.find((a) => a.id === 'app-gsg-a')!;
    expect(appA.booking_status).toBe('CONFIRMED');
    expect(appA.room_id).toBe('room-gsg-utama');

    // Sending offer with valid input_version succeeds
    const offer = await api.admin.createOffer({
      application_id: 'app-gsg-c',
      optimization_job_id: finished.id,
      expected_input_version: finished.input_version,
      options: [
        {
          room_id: assignC!.proposed_room_id,
          start_iso: assignC!.proposed_start_iso,
          end_iso: assignC!.proposed_end_iso,
          summary_note: 'Pergeseran jam ke slot kosong Aula Utama GSG.',
        },
      ],
      note_public: 'Silakan tinjau alternatif jadwal siang di Aula Utama GSG.',
    });
    expect(offer.data.status).toBe('OPEN');

    // Mutate conflict group (create block on Aula Utama GSG overlapping window) -> increments input_version
    const gsgDate = assignC!.proposed_start_iso.slice(0, 10);
    await api.admin.createBlock({
      room_id: 'room-gsg-utama',
      start_iso: `${gsgDate}T15:30:00+07:00`,
      end_iso: `${gsgDate}T16:30:00+07:00`,
      block_category: 'MAINTENANCE',
      reason_internal: 'Pemeriksaan panggung sore.',
    });

    // Using stale input_version must fail with 409
    let staleErr: ApiClientError | null = null;
    try {
      await api.admin.createOffer({
        application_id: 'app-gsg-b',
        optimization_job_id: finished.id,
        expected_input_version: finished.input_version,
        options: [
          {
            room_id: assignB!.proposed_room_id,
            start_iso: assignB!.proposed_start_iso,
            end_iso: assignB!.proposed_end_iso,
          },
        ],
      });
    } catch (e) {
      staleErr = e as ApiClientError;
    }
    expect(staleErr).toBeInstanceOf(ApiClientError);
    expect(staleErr?.status).toBe(409);
  });

  it('previews and executes cross-unit recovery (Public -> Faculty), resetting approval and revoking old unit document access', async () => {
    // Use app-04 (Public APPROVED + PENDING in Ruang Rapat GSG, 25 participants)
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-04']! });
    const appBefore = await api.guest.getApplication('app-04');
    const docId = appBefore.data.documents?.[0]?.id;
    expect(docId).toBeTruthy();

    // Target: Faculty FIF (Lab Multimedia FIF, 45 cap) on a clean future date
    const targetDate = appBefore.data.start_iso.slice(0, 10);
    const preview = await api.guest.previewRecovery({
      target_room_id: 'room-fif-lab',
      target_start_iso: `${targetDate}T13:00:00+07:00`,
      target_end_iso: `${targetDate}T15:00:00+07:00`,
    });

    expect(preview.feasible).toBe(true);
    expect(preview.approval_impact).toBe('REROUTE_OWNER');
    expect(preview.route_transition).toBe('REROUTE_FACULTY');
    expect(preview.document_impacts.length).toBeGreaterThan(0);

    // Apply recovery
    const recovered = await api.guest.applyRecovery({
      target_room_id: 'room-fif-lab',
      target_start_iso: `${targetDate}T13:00:00+07:00`,
      target_end_iso: `${targetDate}T15:00:00+07:00`,
      recovery_reason: 'Memindahkan lokasi ke Lab Multimedia FIF yang sesuai kebutuhan.',
      expected_version: appBefore.version,
      confirmed_impact: true,
    });

    expect(recovered.data.facility_type).toBe('FACULTY');
    expect(recovered.data.approval_route).toBe('FACULTY_ONE_STAGE');
    expect(recovered.data.owner_unit_id).toBe('unit-fif');
    expect(recovered.data.letter_status).toBe('PENDING_REVIEW');
    expect(recovered.data.booking_status).toBe('PENDING');
    expect(recovered.data.active_revision_number).toBe(
      appBefore.data.active_revision_number + 1,
    );
    // Historical decisions & revisions are preserved
    expect((recovered.data.revisions?.length ?? 0)).toBeGreaterThanOrEqual(2);
    expect((recovered.data.decisions?.length ?? 0)).toBeGreaterThan(0);

    // Clear guest session, check OLD unit (LOGAS & Ditmawa) no longer has access to detail or private documents
    api.guest.clearSession();
    await api.auth.login({
      email: SEED_CREDENTIALS.logasGsg.email,
      password: SEED_CREDENTIALS.logasGsg.password,
    });
    await expect(api.admin.getApplication('app-04')).rejects.toMatchObject({
      status: 403,
    });
    await expect(api.documents.requestAccess(docId!)).rejects.toMatchObject({
      status: 403,
    });
    // Old unit retains redacted historical audit/history
    const oldUnitHistory = await api.admin.listHistory({});
    expect(oldUnitHistory.items.some((h) => h.application_ref === appBefore.data.reference)).toBe(true);
    await api.auth.logout();

    // NEW unit (FIF) CAN see application and access documents
    await api.auth.login({
      email: SEED_CREDENTIALS.facultyFif.email,
      password: SEED_CREDENTIALS.facultyFif.password,
    });
    const fifDetail = await api.admin.getApplication('app-04');
    expect(fifDetail.data.owner_unit_id).toBe('unit-fif');
    const fifDoc = await api.documents.requestAccess(docId!);
    expect(fifDoc.access_token).toBeTruthy();
  });

  it('supports applicant revision flow and material change approval reset', async () => {
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-02']! });
    const app02 = await api.guest.getApplication('app-02');
    expect(app02.data.letter_status).toBe('REVISION_REQUIRED');

    const revised = await api.guest.reviseApplication({
      expected_version: app02.version,
      event_description:
        'Deskripsi kegiatan yang telah diperbarui lengkap dengan susunan acara dan target peserta.',
      change_summary: 'Melengkapi deskripsi kegiatan sesuai catatan Ditmawa.',
    });
    expect(revised.data.letter_status).toBe('PENDING_REVIEW');
    expect(revised.data.booking_status).toBe('NOT_SUBMITTED');
    expect(revised.data.active_revision_number).toBe(
      app02.data.active_revision_number + 1,
    );
  });

  it('rejects accepting an expired offer with 409 OFFER_STALE while keeping original application intact', async () => {
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-gsg-c']! });
    const appBefore = await api.guest.getApplication('app-gsg-c');
    const offers = await api.guest.listOffers();
    const expiredOffer = offers.find((o) => o.id === 'off-gsg-c-expired');
    expect(expiredOffer?.status).toBe('EXPIRED');

    const opt = expiredOffer!.options[0]!;
    await expect(
      api.guest.applyRecovery({
        target_room_id: opt.room_id,
        target_start_iso: opt.start_iso,
        target_end_iso: opt.end_iso,
        offer_id: expiredOffer!.id,
        option_id: opt.id,
        expected_version: appBefore.version,
        confirmed_impact: true,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'OFFER_STALE' });

    const appAfter = await api.guest.getApplication('app-gsg-c');
    expect(appAfter.version).toBe(appBefore.version);
    expect(appAfter.data.start_iso).toBe(appBefore.data.start_iso);
  });

  it('supports QA fault hooks (submit_timeout, optimizer_unknown, optimizer_failed, service_unavailable, empty catalog)', async () => {
    // 1. Empty catalog
    window.__alurRuangQA!.setEmptyCatalog(true);
    const emptyList = await api.public.listFacilities({});
    expect(emptyList.total).toBe(0);
    expect(emptyList.items).toHaveLength(0);
    window.__alurRuangQA!.setEmptyCatalog(false);
    const fullList = await api.public.listFacilities({});
    expect(fullList.total).toBeGreaterThan(0);

    // 2. Service unavailable
    window.__alurRuangQA!.setFault('service_unavailable');
    await expect(
      api.public.getAvailability({
        room_id: 'room-gsg-utama',
        date_from: '2026-12-01T00:00:00+07:00',
        date_to: '2026-12-02T00:00:00+07:00',
      }),
    ).rejects.toMatchObject({ status: 500 });
    window.__alurRuangQA!.clearFaults();

    // 3. Submit timeout leaves no record created
    const countBefore = getDbSnapshot().applications.length;
    window.__alurRuangQA!.setFault('submit_timeout');
    await expect(
      api.public.createApplication({
        room_id: 'room-gsg-rapat',
        applicant: {
          full_name: 'Uji Timeout',
          category: 'MAHASISWA',
          email: 'timeout@simulasi.kampus.id',
        },
        event_name: 'Diskusi Uji Timeout',
        event_category: 'RAPAT',
        event_description: 'Menguji kondisi jaringan lambat saat pengiriman formulir.',
        participant_count: 10,
        required_amenities: [],
        start_iso: '2027-01-10T09:00:00+07:00',
        end_iso: '2027-01-10T11:00:00+07:00',
        flexibility: {
          time_flexible: false,
          room_flexible: false,
          candidate_room_ids: [],
        },
        upload_ids: [],
        consent_accepted: true,
        idempotency_key: 'idem-timeout-test',
      }),
    ).rejects.toMatchObject({ status: 500 });
    expect(getDbSnapshot().applications.length).toBe(countBefore);
    window.__alurRuangQA!.clearFaults();

    // 4. Optimizer UNKNOWN vs FAILED
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });
    const conflicts = await api.admin.listConflicts({});
    const gsgConflict = conflicts.items.find((c) => c.room_id === 'room-gsg-utama')!;

    window.__alurRuangQA!.setFault('optimizer_unknown');
    const jobUnknown = await api.admin.createOptimizationJob({
      conflict_group_id: gsgConflict.id,
    });
    const resUnknown = await waitForJobTerminal(jobUnknown.id);
    expect(resUnknown.status).toBe('NO_SOLUTION');
    expect(resUnknown.solver_status).toBe('UNKNOWN');
    window.__alurRuangQA!.clearFaults();

    window.__alurRuangQA!.setFault('optimizer_failed');
    const jobFailed = await api.admin.createOptimizationJob({
      conflict_group_id: gsgConflict.id,
    });
    const resFailed = await waitForJobTerminal(jobFailed.id);
    expect(resFailed.status).toBe('FAILED');
    window.__alurRuangQA!.clearFaults();
  });

  it('contains zero PRD markers in seeded user-facing text', () => {
    const db = getDbSnapshot();
    const prdMarkerRegex =
      /\b(?:P(?:0[1-9]|1[0-6])|A0[1-4]|X0[1-3]|D0[1-6]|L(?:0[1-9]|1[0-2])|F(?:0[1-9]|1[0-2])|S0[1-7]|M(?:0[1-9]|[1-2]\d|3[0-8])|B(?:0[1-9]|1[0-2]))\b/;

    const userFacingTexts: string[] = [
      ...db.units.flatMap((u) => [u.name, u.description ?? '']),
      ...db.buildings.flatMap((b) => [b.name, b.location, b.description]),
      ...db.rooms.flatMap((r) => [r.name, r.description, r.policy_summary ?? '']),
      ...db.applications.flatMap((a) => [
        a.event_name,
        a.event_description,
        a.latest_public_reason ?? '',
        ...(a.decisions ?? []).map((d) => d.reason_public),
      ]),
      ...db.offers.flatMap((o) => [
        o.note_public ?? '',
        ...o.options.map((opt) => opt.summary_note ?? ''),
      ]),
      ...db.calendarEntries.flatMap((c) => [
        c.title_public ?? '',
        c.reason_public ?? '',
      ]),
    ];

    for (const text of userFacingTexts) {
      expect(text, `Found PRD marker in: "${text}"`).not.toMatch(prdMarkerRegex);
    }
  });

  it('does not leak LOGAS historical exposure when a pre-stage-2 public application reroutes cross-unit', async () => {
    // app-02 is PUBLIC REVISION_REQUIRED + NOT_SUBMITTED (never submitted to LOGAS building)
    await api.guest.exchangeAccess({ access_code: SEED_GUEST_CODES['app-02']! });
    const app02 = await api.guest.getApplication('app-02');
    expect(app02.data.booking_status).toBe('NOT_SUBMITTED');
    const app02Date = app02.data.start_iso.slice(0, 10);

    await api.guest.applyRecovery({
      target_room_id: 'room-fif-lab',
      target_start_iso: `${app02Date}T13:00:00+07:00`,
      target_end_iso: `${app02Date}T15:00:00+07:00`,
      recovery_reason: 'Pindah ke fasilitas fakultas sebelum submit tahap gedung.',
      expected_version: app02.version,
      confirmed_impact: true,
    });
    api.guest.clearSession();

    // LOGAS must NOT see app-02 in listHistory because it was never submitted to building
    await api.auth.login({
      email: SEED_CREDENTIALS.logasGsg.email,
      password: SEED_CREDENTIALS.logasGsg.password,
    });
    const logasHistory = await api.admin.listHistory({});
    expect(
      logasHistory.items.some((h) => h.application_ref === app02.data.reference),
    ).toBe(false);
    await api.auth.logout();

    // Ditmawa CAN still see redacted historical record
    await api.auth.login({
      email: SEED_CREDENTIALS.ditmawa.email,
      password: SEED_CREDENTIALS.ditmawa.password,
    });
    const ditmawaHistory = await api.admin.listHistory({});
    expect(
      ditmawaHistory.items.some((h) => h.application_ref === app02.data.reference),
    ).toBe(true);
  });

  it('enforces room policy max_duration_hours inside deterministic optimizer candidates', async () => {
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });

    // Cap Auditorium Utama max_duration_hours to 2h; Event B needs 3h (09:00-12:00)
    const audPolicy = await api.admin.getRoomPolicy('room-aud-utama');
    await api.admin.updateRoomPolicy('room-aud-utama', {
      ...audPolicy.data,
      inherit_global: false,
      max_duration_hours: 2,
      expected_version: audPolicy.version,
    });

    const conflicts = await api.admin.listConflicts({});
    const gsgConflict = conflicts.items.find((c) => c.room_id === 'room-gsg-utama')!;

    const job = await api.admin.createOptimizationJob({
      conflict_group_id: gsgConflict.id,
      request_ids: ['app-gsg-b'],
    });
    const finished = await waitForJobTerminal(job.id);

    expect(
      finished.result_assignments.some((a) => a.application_id === 'app-gsg-b'),
    ).toBe(false);
    const unallocB = finished.unallocated.find(
      (u) => u.application_id === 'app-gsg-b',
    );
    expect(unallocB).toBeDefined();
    expect(
      unallocB?.reasons.some((r) => r.toLowerCase().includes('durasi')),
    ).toBe(true);
  });

  it('marks prior optimization jobs STALE when conflict group is resolved/removed and rejects createOffer with 409 STALE_VERSION', async () => {
    // Use FIF conflict group (app-16 & app-17 on Lab Multimedia FIF)
    await api.auth.login({
      email: SEED_CREDENTIALS.facultyFif.email,
      password: SEED_CREDENTIALS.facultyFif.password,
    });

    const conflicts = await api.admin.listConflicts({});
    const fifConflict = conflicts.items.find((c) => c.room_id === 'room-fif-lab')!;
    expect(fifConflict).toBeDefined();

    const started = await api.admin.createOptimizationJob({
      conflict_group_id: fifConflict.id,
    });
    const finished = await waitForJobTerminal(started.id);
    expect(finished.status).toBe('SUCCEEDED');

    const assign17 = finished.result_assignments.find(
      (a) => a.application_id === 'app-17',
    );
    expect(assign17).toBeDefined();

    // Resolve the conflict completely by rejecting app-16 -> conflict group disappears!
    const app16 = await api.admin.getApplication('app-16');
    await api.admin.decideApplication('app-16', {
      action: 'REJECT',
      expected_version: app16.version,
      reason_public: 'Kegiatan dipindahkan ke pekan berikutnya oleh penyelenggara.',
    });

    // Prior optimization job must now be STALE
    const refreshedJob = await api.admin.getOptimizationJob(finished.id);
    expect(refreshedJob.status).toBe('STALE');

    // createOffer referencing that resolved conflict's job/input_version MUST fail with 409 STALE_VERSION
    await expect(
      api.admin.createOffer({
        application_id: 'app-17',
        optimization_job_id: finished.id,
        expected_input_version: finished.input_version,
        options: [
          {
            room_id: assign17!.proposed_room_id,
            start_iso: assign17!.proposed_start_iso,
            end_iso: assign17!.proposed_end_iso,
          },
        ],
      }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_VERSION' });

    const persistedJob = await api.admin.getOptimizationJob(finished.id);
    expect(persistedJob.status).toBe('STALE');

    // Post-resolution: ConflictGroup is gone, yet out-of-scope admins MUST still get 403 FORBIDDEN_SCOPE
    expect(
      getDbSnapshot().conflictGroups.find((g) => g.id === fifConflict.id),
    ).toBeUndefined();
    await api.auth.logout();

    await api.auth.login({
      email: SEED_CREDENTIALS.facultyFeb.email,
      password: SEED_CREDENTIALS.facultyFeb.password,
    });
    await expect(
      api.admin.getOptimizationJob(finished.id),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN_SCOPE' });
    await api.auth.logout();

    await api.auth.login({
      email: SEED_CREDENTIALS.logasGsg.email,
      password: SEED_CREDENTIALS.logasGsg.password,
    });
    await expect(
      api.admin.getOptimizationJob(finished.id),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN_SCOPE' });
  });
});
