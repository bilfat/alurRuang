// Deterministic 30-minute WIB grid constraint solver with lexicographic branch-and-bound
// and asynchronous job lifecycle (QUEUED -> RUNNING -> SUCCEEDED / NO_SOLUTION / FAILED / STALE).
// PRD Ref: B08, L11, F11, M32, §16.2–§16.4; Design Ref: §5.2 #5

import type {
  AdminAccount,
  Application,
  OptimizationAssignment,
  OptimizationJob,
  Room,
  UnallocatedRequest,
} from '@/types/domain';
import type { AlurRuangDb } from './db';
import {
  ApiClientError,
  generateId,
  isTestEnvironment,
} from '@/lib/api/client';
import {
  extractWibDateAndTime,
  intervalsOverlap,
  toWibIso,
} from '@/lib/ui/date-time';
import { appendAuditLog } from './audit';
import {
  findFixedOverlaps,
  getEffectiveRoomPolicy,
  getWibDayOfWeek,
  isWithinOpeningHours,
} from './availability';
import { mutateDb } from './db';
import { hasQaFault } from './test-hooks';

const GRID_STEP_MINUTES = 30;
const MAX_SEARCH_NODES = 40_000;

interface CandidateSlot {
  room: Room;
  building_name: string;
  start_iso: string;
  end_iso: string;
  start_ms: number;
  end_ms: number;
  buffer_minutes: number;
  room_changed: boolean;
  time_changed: boolean;
  disruption_score: number;
  constraint_notes: string[];
}

function hmToMinutes(hm: string): number {
  const [hStr, mStr] = hm.split(':');
  return Number(hStr ?? 0) * 60 + Number(mStr ?? 0);
}

function minutesToHm(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getScopeRooms(db: AlurRuangDb, actor: AdminAccount): Room[] {
  return db.rooms.filter((room) => {
    if (!room.is_active || !room.is_bookable) return false;
    const bld = db.buildings.find((b) => b.id === room.building_id);
    if (!bld || !bld.is_active) return false;

    if (actor.role === 'LOGAS') {
      return (
        room.facility_type === 'PUBLIC' &&
        actor.assignment.building_ids.includes(room.building_id)
      );
    }
    if (actor.role === 'FACULTY') {
      return (
        room.facility_type === 'FACULTY' &&
        actor.assignment.unit_ids.includes(room.owner_unit_id)
      );
    }
    return false;
  });
}

function generateCandidatesForRequest(
  db: AlurRuangDb,
  app: Application,
  scopeRooms: Room[],
  allowedCandidateRoomFilter?: string[],
): { candidates: CandidateSlot[]; failureReasons: string[] } {
  const startMsOrig = Date.parse(app.start_iso);
  const endMsOrig = Date.parse(app.end_iso);
  const durationMinutes = Math.round((endMsOrig - startMsOrig) / 60_000);
  const origParts = extractWibDateAndTime(app.start_iso);
  const dayYmd = origParts?.date ?? app.start_iso.slice(0, 10);

  const buildingMap = new Map(db.buildings.map((b) => [b.id, b]));

  // Determine candidate rooms respecting room_flexible + candidate_room_ids + scope
  let candidateRooms: Room[];
  if (!app.flexibility.room_flexible) {
    candidateRooms = scopeRooms.filter((r) => r.id === app.room_id);
  } else {
    const requestedCandidates = app.flexibility.candidate_room_ids;
    candidateRooms = scopeRooms.filter((r) => {
      if (
        allowedCandidateRoomFilter &&
        allowedCandidateRoomFilter.length > 0 &&
        !allowedCandidateRoomFilter.includes(r.id)
      ) {
        return false;
      }
      if (requestedCandidates.length > 0) {
        return r.id === app.room_id || requestedCandidates.includes(r.id);
      }
      return true;
    });
  }

  const reasons = new Set<string>();
  const candidates: CandidateSlot[] = [];

  if (candidateRooms.length === 0) {
    reasons.add('Tidak ada ruangan kandidat dalam cakupan kewenangan pengelola.');
    return { candidates, failureReasons: Array.from(reasons) };
  }

  let capacityMatchedRoomCount = 0;
  let amenityMatchedRoomCount = 0;
  let policyMatchedRoomCount = 0;
  let durationMatchedRoomCount = 0;
  let fixedOverlapHits = 0;
  const missingAmenitiesUnion = new Set<string>();
  const maxDurationLimits = new Set<number>();

  for (const room of candidateRooms) {
    if (room.capacity < app.participant_count) {
      continue;
    }
    capacityMatchedRoomCount += 1;

    const missing = app.required_amenities.filter(
      (a) => !room.amenities.includes(a),
    );
    if (missing.length > 0) {
      for (const m of missing) missingAmenitiesUnion.add(m);
      continue;
    }
    amenityMatchedRoomCount += 1;

    const policy = getEffectiveRoomPolicy(db, room.id);
    if (!policy.allowed_applicant_categories.includes(app.applicant.category)) {
      continue;
    }
    if (
      room.facility_type === 'FACULTY' &&
      !policy.allow_cross_faculty &&
      app.applicant.origin_unit_id !== room.owner_unit_id
    ) {
      reasons.add(
        'Sebagian ruangan kandidat membatasi peminjaman khusus untuk fakultas pemilik.',
      );
      continue;
    }
    policyMatchedRoomCount += 1;

    const durationHours = durationMinutes / 60;
    if (durationHours > policy.max_duration_hours) {
      maxDurationLimits.add(policy.max_duration_hours);
      continue;
    }
    durationMatchedRoomCount += 1;

    const dow = getWibDayOfWeek(dayYmd);
    const openWindow = policy.opening_hours.find((w) => w.day_of_week === dow);
    if (!openWindow || !openWindow.is_open) continue;

    // Build candidate time intervals on 30-min grid
    const timePairs: Array<{ start_iso: string; end_iso: string }> = [];

    if (!app.flexibility.time_flexible) {
      timePairs.push({ start_iso: app.start_iso, end_iso: app.end_iso });
    } else {
      const openMin = hmToMinutes(openWindow.open_time);
      const closeMin = hmToMinutes(openWindow.close_time);

      const earliestParts = app.flexibility.earliest_start_iso
        ? extractWibDateAndTime(app.flexibility.earliest_start_iso)
        : null;
      const latestParts = app.flexibility.latest_end_iso
        ? extractWibDateAndTime(app.flexibility.latest_end_iso)
        : null;

      const earliestMin = Math.max(
        openMin,
        earliestParts && earliestParts.date === dayYmd
          ? hmToMinutes(earliestParts.time)
          : openMin,
      );
      const latestMin = Math.min(
        closeMin,
        latestParts && latestParts.date === dayYmd
          ? hmToMinutes(latestParts.time)
          : closeMin,
      );

      for (
        let startMin = earliestMin;
        startMin + durationMinutes <= latestMin;
        startMin += GRID_STEP_MINUTES
      ) {
        const sIso = toWibIso(dayYmd, minutesToHm(startMin));
        const eIso = toWibIso(dayYmd, minutesToHm(startMin + durationMinutes));
        timePairs.push({ start_iso: sIso, end_iso: eIso });
      }
    }

    for (const pair of timePairs) {
      const openCheck = isWithinOpeningHours(policy, pair.start_iso, pair.end_iso);
      if (!openCheck.valid) continue;

      const fixed = findFixedOverlaps(db, room.id, pair.start_iso, pair.end_iso, {
        excludeApplicationId: app.id,
      });
      if (fixed.length > 0) {
        fixedOverlapHits += 1;
        continue;
      }

      const candStartMs = Date.parse(pair.start_iso);
      const candEndMs = Date.parse(pair.end_iso);
      const roomChanged = room.id !== app.room_id;
      const buildingChanged = room.building_id !== app.building_id;
      const timeShiftSteps = Math.abs(candStartMs - startMsOrig) / (30 * 60_000);
      const timeChanged = timeShiftSteps > 0;

      const disruptionScore =
        (roomChanged ? 100 : 0) +
        (buildingChanged ? 50 : 0) +
        Math.round(timeShiftSteps * 10);

      const notes: string[] = [
        `Kapasitas terpenuhi (${app.participant_count}/${room.capacity} orang)`,
        'Jam operasional dan ketersediaan slot tetap tervalidasi',
      ];
      if (app.required_amenities.length > 0) {
        notes.push(
          `Fasilitas wajib terpenuhi (${app.required_amenities.join(', ')})`,
        );
      }

      candidates.push({
        room,
        building_name:
          buildingMap.get(room.building_id)?.name ?? room.building_name ?? '',
        start_iso: pair.start_iso,
        end_iso: pair.end_iso,
        start_ms: candStartMs,
        end_ms: candEndMs,
        buffer_minutes: policy.buffer_minutes,
        room_changed: roomChanged,
        time_changed: timeChanged,
        disruption_score: disruptionScore,
        constraint_notes: notes,
      });
    }
  }

  // Deterministic ordering by lowest disruption, then room code, then start time
  candidates.sort((a, b) => {
    if (a.disruption_score !== b.disruption_score) {
      return a.disruption_score - b.disruption_score;
    }
    if (a.room.code !== b.room.code) {
      return a.room.code.localeCompare(b.room.code);
    }
    return a.start_ms - b.start_ms;
  });

  if (candidates.length === 0) {
    if (!app.flexibility.room_flexible && !app.flexibility.time_flexible) {
      reasons.add(
        'Ruangan dan jadwal terkunci tanpa fleksibilitas, sedangkan slot asal sudah terisi oleh jadwal tetap.',
      );
    }
    if (capacityMatchedRoomCount === 0) {
      reasons.add(
        `Kapasitas ruangan kandidat tidak mencukupi (membutuhkan ${app.participant_count} orang).`,
      );
    } else if (amenityMatchedRoomCount === 0 && missingAmenitiesUnion.size > 0) {
      reasons.add(
        `Ruangan kandidat tidak memenuhi fasilitas wajib (${Array.from(missingAmenitiesUnion).join(', ')}).`,
      );
    } else if (policyMatchedRoomCount === 0) {
      reasons.add(
        'Kategori pemohon tidak diizinkan pada seluruh ruangan kandidat dalam cakupan.',
      );
    } else {
      if (maxDurationLimits.size > 0) {
        const durationLabel = (durationMinutes / 60)
          .toFixed(1)
          .replace(/\.0$/, '');
        const limitLabel = ` (batas maksimum ${Math.max(...maxDurationLimits)} jam)`;
        reasons.add(
          `Durasi kegiatan (${durationLabel} jam) melebihi batas durasi maksimum ruangan kandidat${limitLabel}.`,
        );
      }
      if (durationMatchedRoomCount > 0 && fixedOverlapHits > 0) {
        reasons.add(
          'Seluruh kandidat waktu dalam batas fleksibilitas bertabrakan dengan jadwal tetap atau jeda antar kegiatan.',
        );
      } else if (durationMatchedRoomCount > 0 && reasons.size === 0) {
        reasons.add(
          'Tidak ditemukan slot kosong pada jam operasional dalam batas fleksibilitas yang ditentukan.',
        );
      }
    }
  }

  return { candidates, failureReasons: Array.from(reasons) };
}

function candidatesConflict(a: CandidateSlot, b: CandidateSlot): boolean {
  if (a.room.id !== b.room.id) return false;
  const buffer = Math.max(a.buffer_minutes, b.buffer_minutes);
  return intervalsOverlap(a.start_iso, a.end_iso, b.start_iso, b.end_iso, buffer);
}

interface SolveOutput {
  solver_status: OptimizationJob['solver_status'];
  job_status: 'SUCCEEDED' | 'NO_SOLUTION';
  assignments: OptimizationAssignment[];
  unallocated: UnallocatedRequest[];
}

const PRIORITY_WEIGHT_BY_CATEGORY: Record<Application['applicant']['category'], number> = {
  UNIT_INTERNAL: 4,
  ORMAWA: 3,
  UKM: 2,
  MAHASISWA: 1,
  MAHASISWA_MANDIRI: 1,
};

function runDeterministicSolver(
  db: AlurRuangDb,
  actionableApps: Application[],
  scopeRooms: Room[],
  candidateRoomFilter?: string[],
  priorityPolicy = false,
): SolveOutput {
  // Deterministic request ordering (most constrained first helps branch-and-bound prune fast)
  const prepared = actionableApps
    .slice()
    .sort(
      (a, b) =>
        Date.parse(a.created_at) - Date.parse(b.created_at) ||
        a.id.localeCompare(b.id),
    )
    .map((app) => {
      const { candidates, failureReasons } = generateCandidatesForRequest(
        db,
        app,
        scopeRooms,
        candidateRoomFilter,
      );
      const priorityWeight = priorityPolicy
        ? PRIORITY_WEIGHT_BY_CATEGORY[app.applicant.category]
        : 1;
      return { app, candidates, failureReasons, priorityWeight };
    });

  const solvables = prepared.filter((p) => p.candidates.length > 0);
  const impossible = prepared.filter((p) => p.candidates.length === 0);

  // Order solvables by fewest candidates first for fast pruning
  solvables.sort(
    (a, b) =>
      a.candidates.length - b.candidates.length ||
      a.app.id.localeCompare(b.app.id),
  );

  // Precompute suffix upper bounds for pruning
  const suffixMaxPriority = new Array<number>(solvables.length + 1).fill(0);
  for (let i = solvables.length - 1; i >= 0; i -= 1) {
    suffixMaxPriority[i] =
      (suffixMaxPriority[i + 1] ?? 0) + (solvables[i]?.priorityWeight ?? 1);
  }

  let bestAllocatedCount = 0;
  let bestPriorityScore = 0;
  let bestDisruption = Number.POSITIVE_INFINITY;
  let bestSelection = new Map<string, CandidateSlot>();
  let nodesVisited = 0;
  let hitNodeLimit = false;

  const currentSelection = new Map<string, CandidateSlot>();
  const currentSlots: CandidateSlot[] = [];

  function dfs(
    index: number,
    allocatedCount: number,
    priorityScore: number,
    disruptionSum: number,
  ): void {
    nodesVisited += 1;
    if (nodesVisited > MAX_SEARCH_NODES) {
      hitNodeLimit = true;
      return;
    }

    const remainingCount = solvables.length - index;
    const remainingPriority = suffixMaxPriority[index] ?? 0;

    // Upper-bound pruning on objective (1): maximize allocated count (and priority score)
    if (allocatedCount + remainingCount < bestAllocatedCount) return;
    if (
      allocatedCount + remainingCount === bestAllocatedCount &&
      priorityScore + remainingPriority < bestPriorityScore
    ) {
      return;
    }
    if (
      allocatedCount + remainingCount === bestAllocatedCount &&
      priorityScore + remainingPriority === bestPriorityScore &&
      disruptionSum >= bestDisruption
    ) {
      return;
    }

    if (index === solvables.length) {
      const better =
        allocatedCount > bestAllocatedCount ||
        (allocatedCount === bestAllocatedCount &&
          priorityScore > bestPriorityScore) ||
        (allocatedCount === bestAllocatedCount &&
          priorityScore === bestPriorityScore &&
          disruptionSum < bestDisruption);
      if (better) {
        bestAllocatedCount = allocatedCount;
        bestPriorityScore = priorityScore;
        bestDisruption = disruptionSum;
        bestSelection = new Map(currentSelection);
      }
      return;
    }

    const item = solvables[index];
    if (!item) return;

    // Try each feasible non-overlapping candidate first
    for (const cand of item.candidates) {
      let overlaps = false;
      for (const chosen of currentSlots) {
        if (candidatesConflict(cand, chosen)) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      currentSelection.set(item.app.id, cand);
      currentSlots.push(cand);
      dfs(
        index + 1,
        allocatedCount + 1,
        priorityScore + item.priorityWeight,
        disruptionSum + cand.disruption_score,
      );
      currentSlots.pop();
      currentSelection.delete(item.app.id);

      if (hitNodeLimit) return;
    }

    // Also allow leaving this request unallocated so other requests can be packed
    dfs(index + 1, allocatedCount, priorityScore, disruptionSum);
  }

  dfs(0, 0, 0, 0);

  const assignments: OptimizationAssignment[] = [];
  const unallocated: UnallocatedRequest[] = [];

  for (const item of prepared) {
    const chosen = bestSelection.get(item.app.id);
    if (chosen) {
      assignments.push({
        application_id: item.app.id,
        application_ref: item.app.reference,
        event_name: item.app.event_name,
        original_room_id: item.app.room_id,
        original_room_name: item.app.room_name,
        original_start_iso: item.app.start_iso,
        original_end_iso: item.app.end_iso,
        proposed_room_id: chosen.room.id,
        proposed_room_name: chosen.room.name,
        proposed_building_id: chosen.room.building_id,
        proposed_building_name: chosen.building_name,
        proposed_start_iso: chosen.start_iso,
        proposed_end_iso: chosen.end_iso,
        room_changed: chosen.room_changed,
        time_changed: chosen.time_changed,
        disruption_score: chosen.disruption_score,
        constraint_notes: chosen.constraint_notes,
      });
    } else {
      const reasons =
        item.failureReasons.length > 0
          ? item.failureReasons
          : [
              'Seluruh kandidat ruang dan waktu bertabrakan dengan alokasi kegiatan lain yang lebih optimal.',
            ];
      unallocated.push({
        application_id: item.app.id,
        application_ref: item.app.reference,
        event_name: item.app.event_name,
        reasons,
      });
    }
  }

  if (impossible.length === prepared.length || assignments.length === 0) {
    return {
      solver_status: hitNodeLimit ? 'UNKNOWN' : 'INFEASIBLE',
      job_status: 'NO_SOLUTION',
      assignments: [],
      unallocated,
    };
  }

  return {
    solver_status: hitNodeLimit ? 'FEASIBLE' : 'OPTIMAL',
    job_status: 'SUCCEEDED',
    assignments,
    unallocated,
  };
}

export interface StartOptimizationPayload {
  conflict_group_id: string;
  request_ids?: string[];
  candidate_room_ids?: string[];
  priority_policy?: boolean;
}

export function startOptimizationJob(
  db: AlurRuangDb,
  actor: AdminAccount,
  payload: StartOptimizationPayload,
): OptimizationJob {
  if (actor.role !== 'LOGAS' && actor.role !== 'FACULTY') {
    throw new ApiClientError({
      status: 403,
      code: 'FORBIDDEN_ROLE',
      message:
        'Hanya Admin LOGAS/ASUS dan Admin Fakultas yang berwenang menjalankan optimizer.',
    });
  }

  const group = db.conflictGroups.find(
    (g) => g.id === payload.conflict_group_id,
  );
  if (!group) {
    throw new ApiClientError({
      status: 404,
      code: 'CONFLICT_NOT_FOUND',
      message: 'Kelompok konflik jadwal tidak ditemukan.',
    });
  }

  if (
    actor.role === 'LOGAS' &&
    (group.facility_type !== 'PUBLIC' ||
      !actor.assignment.building_ids.includes(group.building_id))
  ) {
    throw new ApiClientError({
      status: 403,
      code: 'FORBIDDEN_SCOPE',
      message: 'Kelompok konflik berada di luar gedung yang ditugaskan kepada Anda.',
    });
  }
  if (
    actor.role === 'FACULTY' &&
    (group.facility_type !== 'FACULTY' ||
      !actor.assignment.unit_ids.includes(group.owner_unit_id))
  ) {
    throw new ApiClientError({
      status: 403,
      code: 'FORBIDDEN_SCOPE',
      message: 'Kelompok konflik berada di luar fakultas yang ditugaskan kepada Anda.',
    });
  }

  const now = new Date().toISOString();
  const jobId = generateId('opt');
  const warnings: string[] = [];
  if (actor.role === 'LOGAS' && group.pre_submit_aggregate_count > 0) {
    warnings.push(
      `Terdapat ${group.pre_submit_aggregate_count} pengajuan pra-submit tahap gedung pada slot ini yang tidak disertakan dalam optimasi.`,
    );
  }

  const job: OptimizationJob = {
    id: jobId,
    conflict_group_id: group.id,
    building_id: group.building_id,
    scope_unit_id: group.owner_unit_id,
    status: 'QUEUED',
    solver_status: 'UNKNOWN',
    input_version: group.version,
    policy_summary:
      'Objektif leksikografis: (1) maksimalkan jumlah kegiatan teralokasi sesuai batasan keras, (2) minimalkan perubahan ruangan dan pergeseran waktu pada grid 30 menit WIB.',
    result_assignments: [],
    unallocated: [],
    warnings,
    created_by_label: actor.full_name,
    created_at: now,
    completed_at: null,
  };

  db.optimizationJobs.unshift(job);

  appendAuditLog(db, {
    actor_id: actor.id,
    actor_label: actor.full_name,
    actor_role: actor.role,
    action: 'OPTIMIZATION_JOB_CREATED',
    entity_type: 'OPTIMIZATION_JOB',
    entity_ref: job.id,
    unit_id: group.owner_unit_id,
    outcome: 'SUCCESS',
    redacted_diff: {
      conflict_group_id: { after: group.id },
      input_version: { after: group.version },
    },
  });

  // Schedule realistic async job progression: QUEUED -> RUNNING -> terminal
  const queuedDelay = isTestEnvironment() ? 20 : 350;
  const runningDelay = isTestEnvironment() ? 35 : 950;

  setTimeout(() => {
    try {
      mutateDb((liveDb) => {
        const liveJob = liveDb.optimizationJobs.find((j) => j.id === jobId);
        if (!liveJob || liveJob.status !== 'QUEUED') return;
        liveJob.status = 'RUNNING';
      });
    } catch {
      // Ignore if DB was reset mid-flight
    }

    setTimeout(() => {
      try {
        mutateDb((liveDb) => {
          const liveJob = liveDb.optimizationJobs.find((j) => j.id === jobId);
          if (!liveJob || liveJob.status !== 'RUNNING') return;

          const doneAt = new Date().toISOString();

          // Programmatic QA fault simulation (never shown in UI)
          if (hasQaFault('optimizer_failed')) {
            liveJob.status = 'FAILED';
            liveJob.solver_status = 'UNKNOWN';
            liveJob.warnings = [
              ...liveJob.warnings,
              'Layanan solver mengalami kegagalan proses internal. Gunakan alternatif manual atau coba jalankan ulang.',
            ];
            liveJob.completed_at = doneAt;
            return;
          }

          if (hasQaFault('optimizer_unknown')) {
            liveJob.status = 'NO_SOLUTION';
            liveJob.solver_status = 'UNKNOWN';
            liveJob.warnings = [
              ...liveJob.warnings,
              'Batas waktu pencarian solver tercapai sebelum solusi ditemukan (status tidak pasti, bukan bukti tidak ada solusi).',
            ];
            liveJob.completed_at = doneAt;
            return;
          }

          const liveGroup = liveDb.conflictGroups.find(
            (g) => g.id === liveJob.conflict_group_id,
          );
          if (!liveGroup || liveGroup.version !== liveJob.input_version) {
            liveJob.status = 'STALE';
            liveJob.warnings = [
              ...liveJob.warnings,
              'Data jadwal berubah saat optimasi berjalan. Jalankan optimasi ulang pada versi terbaru.',
            ];
            liveJob.completed_at = doneAt;
            return;
          }

          const liveActor = liveDb.adminAccounts.find((a) => a.id === actor.id);
          if (!liveActor || !liveActor.is_active) {
            liveJob.status = 'FAILED';
            liveJob.completed_at = doneAt;
            return;
          }

          // Strictly ONLY actionable authorized requests (excludes LOGAS pre-stage-2!)
          const allowedIds = new Set(liveGroup.accessible_request_ids);
          const selectedIds =
            payload.request_ids && payload.request_ids.length > 0
              ? payload.request_ids.filter((id) => allowedIds.has(id))
              : liveGroup.accessible_request_ids;

          const actionableApps = liveDb.applications.filter((a) =>
            selectedIds.includes(a.id),
          );
          const scopeRooms = getScopeRooms(liveDb, liveActor);

          const solved = runDeterministicSolver(
            liveDb,
            actionableApps,
            scopeRooms,
            payload.candidate_room_ids,
            payload.priority_policy ?? false,
          );

          liveJob.status = solved.job_status;
          liveJob.solver_status = solved.solver_status;
          liveJob.result_assignments = solved.assignments;
          liveJob.unallocated = solved.unallocated;
          liveJob.completed_at = doneAt;
        });
      } catch {
        // Ignore if DB was reset mid-flight
      }
    }, runningDelay);
  }, queuedDelay);

  return job;
}
