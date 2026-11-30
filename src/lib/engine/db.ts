// Local stateful persistence engine (localStorage v1 + BroadcastChannel multi-tab sync).
// PRD Ref: §18; Design Ref: §5.2 #2

import type {
  AdminAccount,
  AlternativeOffer,
  Application,
  AuditLogEntry,
  Building,
  CalendarEntry,
  ConflictGroup,
  ConsultationInquiry,
  GlobalConfig,
  OptimizationJob,
  Room,
  RoomPolicy,
  Unit,
} from '@/types/domain';
import type {
  ActivationTokenRecord,
  AdminCredentialRecord,
  AdminSessionRecord,
  GuestTokenRecord,
  RateLimitBucket,
} from './auth';
import {
  clearAdminSessionCookie,
  clearGuestSessionStorage,
} from './auth';
import { warmSeedDocumentBlobs } from './blob-store';
import { createSeedDb } from './seed';
import { recalculateConflicts } from './state-machine';

export const DB_STORAGE_KEY = 'alurruang:db:v1';
export const DB_SCHEMA_VERSION = 2;
export const SYNC_CHANNEL_NAME = 'alurruang-sync';

export interface TempUploadRecord {
  upload_id: string;
  kind: string;
  label: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
}

export interface IdempotencyRecord {
  key: string;
  scope: string;
  result_id: string;
  created_at: string;
}

export interface HistoricalUnitExposure {
  id: string;
  application_id: string;
  application_ref: string;
  unit_id: string;
  building_id: string;
  room_name: string;
  start_iso: string;
  end_iso: string;
  was_submitted_to_building: boolean;
  summary_redacted: string;
  recorded_at: string;
}

export interface AlurRuangDb {
  schema_version: number;
  updated_at: string;
  units: Unit[];
  buildings: Building[];
  rooms: Room[];
  roomPolicies: RoomPolicy[];
  applications: Application[];
  calendarEntries: CalendarEntry[];
  conflictGroups: ConflictGroup[];
  optimizationJobs: OptimizationJob[];
  offers: AlternativeOffer[];
  adminAccounts: AdminAccount[];
  adminCredentials: AdminCredentialRecord[];
  adminSessions: AdminSessionRecord[];
  guestTokens: GuestTokenRecord[];
  activationTokens: ActivationTokenRecord[];
  auditLogs: AuditLogEntry[];
  globalConfig: GlobalConfig;
  tempUploads: TempUploadRecord[];
  idempotencyRecords: IdempotencyRecord[];
  rateLimits: RateLimitBucket[];
  historicalUnitExposures: HistoricalUnitExposure[];
  consultationInquiries: ConsultationInquiry[];
  sequenceCounters: {
    applicationRef: number;
  };
}

type DbListener = () => void;

const listeners = new Set<DbListener>();
const remoteSyncListeners = new Set<DbListener>();
let cachedDb: AlurRuangDb | null = null;
let syncChannel: BroadcastChannel | null = null;
let syncInitialized = false;

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Never allow one subscriber failure to break engine state updates
    }
  }
}

function notifyRemoteSyncListeners(): void {
  for (const listener of remoteSyncListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber failures
    }
  }
}

function initMultiTabSync(): void {
  if (syncInitialized) return;
  syncInitialized = true;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      syncChannel.onmessage = (event) => {
        if (event.data && event.data.type === 'DB_UPDATED') {
          cachedDb = loadFromStorageOrSeed();
          notifyListeners();
          notifyRemoteSyncListeners();
        }
      };
    } catch {
      syncChannel = null;
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (event) => {
      if (event.key === DB_STORAGE_KEY) {
        cachedDb = loadFromStorageOrSeed();
        notifyListeners();
        notifyRemoteSyncListeners();
      }
    });
  }
}

function persistDb(db: AlurRuangDb): void {
  db.updated_at = new Date().toISOString();
  cachedDb = db;
  if (hasLocalStorage()) {
    try {
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Fall back to in-memory cache if storage is full/restricted
    }
  }
  if (syncChannel) {
    try {
      syncChannel.postMessage({ type: 'DB_UPDATED', updated_at: db.updated_at });
    } catch {
      // Ignore closed channel errors
    }
  }
}

function buildFreshSeededDb(): AlurRuangDb {
  const seeded = createSeedDb();
  recalculateConflicts(seeded);
  void warmSeedDocumentBlobs(seeded.applications);
  return seeded;
}

function loadFromStorageOrSeed(): AlurRuangDb {
  if (hasLocalStorage()) {
    try {
      const raw = localStorage.getItem(DB_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AlurRuangDb>;
        if (
          parsed &&
          parsed.schema_version === DB_SCHEMA_VERSION &&
          Array.isArray(parsed.units) &&
          Array.isArray(parsed.rooms) &&
          Array.isArray(parsed.applications)
        ) {
          return {
            ...(parsed as AlurRuangDb),
            consultationInquiries: Array.isArray(parsed.consultationInquiries)
              ? parsed.consultationInquiries
              : [],
          };
        }
      }
    } catch {
      // Re-seed corrupted local state safely
    }
  }

  const fresh = buildFreshSeededDb();
  persistDb(fresh);
  return fresh;
}

export function getDbSnapshot(): AlurRuangDb {
  initMultiTabSync();
  if (!cachedDb) {
    cachedDb = loadFromStorageOrSeed();
  }
  return cachedDb;
}

export function mutateDb<T>(mutator: (db: AlurRuangDb) => T): T {
  const current = getDbSnapshot();
  // Deep-clone so failed mutations never leave partial dirty state
  const working = structuredClone(current);
  const result = mutator(working);
  persistDb(working);
  notifyListeners();
  return result;
}

export function subscribeDb(listener: DbListener): () => void {
  initMultiTabSync();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function subscribeRemoteSync(listener: DbListener): () => void {
  initMultiTabSync();
  remoteSyncListeners.add(listener);
  return () => {
    remoteSyncListeners.delete(listener);
  };
}

export function resetDbToSeed(): AlurRuangDb {
  initMultiTabSync();
  clearGuestSessionStorage();
  clearAdminSessionCookie();
  const fresh = buildFreshSeededDb();
  persistDb(fresh);
  notifyListeners();
  return fresh;
}
