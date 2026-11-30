// Authentication, salted SHA-256 hashing, admin sessions, 128-bit guest tokens,
// single-use activation tokens, and sliding-window rate limiting.
// PRD Ref: A01–A04, B11, B12, M05, M07, M26, M27, M38, §19.1; Design Ref: §5.2

import type { AdminAccount, RoleCode, StudentSimProfile } from '@/types/domain';
import type { AlurRuangDb } from './db';
import { ApiClientError } from '@/lib/api/client';

export const ADMIN_SESSION_COOKIE_NAME = 'alurruang_admin_session';
export const GUEST_SESSION_STORAGE_KEY = 'alurruang:guest-session:v1';
export const STUDENT_SIM_STORAGE_KEY = 'alurruang:student-sim:v1';

export const STUDENT_DEMO_PROFILES: StudentSimProfile[] = [
  {
    id: 'student-sim-ukm',
    full_name: 'Citra Dewi',
    identity_number: '1301220401',
    email: 'citra.dewi@simulasi.kampus.id',
    affiliation_kind: 'UKM',
    organization_name: 'UKM Fotografi Lensa Kampus',
    origin_unit_id: 'UNIT_UNIVERSITAS',
    affiliation_label: 'Pengurus UKM',
    mode_label: 'SIMULASI_MAHASISWA',
  },
  {
    id: 'student-sim-ormawa',
    full_name: 'Bayu Pratama',
    identity_number: '1301220101',
    email: 'bayu.pratama@simulasi.kampus.id',
    affiliation_kind: 'ORMAWA',
    organization_name: 'Dewan Perwakilan Mahasiswa',
    origin_unit_id: 'unit-fif',
    affiliation_label: 'Pengurus Ormawa / Himpunan',
    mode_label: 'SIMULASI_MAHASISWA',
  },
  {
    id: 'student-sim-mandiri',
    full_name: 'Rafi Pratama',
    identity_number: '1301229999',
    email: 'rafi.mandiri@simulasi.kampus.id',
    affiliation_kind: 'MAHASISWA_MANDIRI',
    affiliation_label: 'Mahasiswa Mandiri (Tanpa Afiliasi)',
    mode_label: 'SIMULASI_MAHASISWA',
  },
];

export function readStudentDemoSession(): StudentSimProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STUDENT_SIM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudentSimProfile>;
    if (!parsed.id || parsed.mode_label !== 'SIMULASI_MAHASISWA') return null;
    return parsed as StudentSimProfile;
  } catch {
    return null;
  }
}

export function writeStudentDemoSession(profile: StudentSimProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDENT_SIM_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore restricted localStorage
  }
}

export function clearStudentDemoSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STUDENT_SIM_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export interface AdminCredentialRecord {
  account_id: string;
  salt: string;
  password_hash: string;
  updated_at: string;
}

export interface AdminSessionRecord {
  id: string;
  token_hash: string;
  account_id: string;
  role: Exclude<RoleCode, 'PUBLIC'>;
  assignment_version: number;
  created_at: string;
  expires_at: string;
  revoked: boolean;
}

export interface GuestTokenRecord {
  application_id: string;
  token_hash: string;
  generation: number;
  created_at: string;
  expires_at: string;
  revoked: boolean;
}

export interface GuestSessionState {
  session_id: string;
  application_id: string;
  generation: number;
  expires_at: string;
}

export interface ActivationTokenRecord {
  id: string;
  account_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
}

export interface RateLimitBucket {
  key: string;
  timestamps: number[];
}

// --- Pure-JS standard SHA-256 (FIPS 180-4) for synchronous deterministic hashing
// --- plus Web Crypto subtle.digest verification when async path is used.

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const w15 = w[i - 15] ?? 0;
      const w2 = w[i - 2] ?? 0;
      const w16 = w[i - 16] ?? 0;
      const w7 = w[i - 7] ?? 0;
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      w[i] = (w16 + s0 + w7 + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + (SHA256_K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export async function sha256Hex(input: string): Promise<string> {
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof crypto.subtle.digest === 'function'
  ) {
    try {
      const data = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return sha256HexSync(input);
    }
  }
  return sha256HexSync(input);
}

export function hashPasswordSync(plain: string, salt: string): string {
  return sha256HexSync(`alurruang:pw:v1:${salt}:${plain}`);
}

export async function hashPassword(plain: string, salt: string): Promise<string> {
  return sha256Hex(`alurruang:pw:v1:${salt}:${plain}`);
}

export function hashTokenSync(token: string): string {
  return sha256HexSync(`alurruang:tok:v1:${token.trim()}`);
}

export async function hashToken(token: string): Promise<string> {
  return sha256Hex(`alurruang:tok:v1:${token.trim()}`);
}

/**
 * Generates a cryptographically strong 128-bit (or wider) opaque hex token.
 */
export function generateOpaqueToken(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// --- Admin Cookie Helpers ---

export function setAdminSessionCookie(token: string): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; SameSite=Lax`;
}

export function clearAdminSessionCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${ADMIN_SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function readAdminSessionCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const pairs = document.cookie ? document.cookie.split(';') : [];
  for (const rawPair of pairs) {
    const idx = rawPair.indexOf('=');
    if (idx < 0) continue;
    const name = rawPair.slice(0, idx).trim();
    if (name === ADMIN_SESSION_COOKIE_NAME) {
      const val = decodeURIComponent(rawPair.slice(idx + 1).trim());
      return val || null;
    }
  }
  return null;
}

export function resolveActiveAdminFromDb(
  db: AlurRuangDb,
): { account: AdminAccount; session: AdminSessionRecord } | null {
  const token = readAdminSessionCookie();
  if (!token) return null;

  const tokenHash = hashTokenSync(token);
  const session = db.adminSessions.find((s) => s.token_hash === tokenHash);
  if (!session || session.revoked) return null;
  if (Date.parse(session.expires_at) <= Date.now()) return null;

  const account = db.adminAccounts.find((a) => a.id === session.account_id);
  if (!account || !account.is_active || account.activation_pending) {
    return null;
  }

  // Any role or scope/assignment change immediately invalidates prior sessions.
  if (
    account.role !== session.role ||
    account.assignment.version !== session.assignment_version
  ) {
    return null;
  }

  return { account, session };
}

export function requireActiveAdmin(
  db: AlurRuangDb,
  allowedRoles?: Array<Exclude<RoleCode, 'PUBLIC'>>,
): { account: AdminAccount; session: AdminSessionRecord } {
  const active = resolveActiveAdminFromDb(db);
  if (!active) {
    throw new ApiClientError({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Sesi petugas tidak aktif atau telah berakhir. Silakan login kembali.',
    });
  }
  if (allowedRoles && !allowedRoles.includes(active.account.role)) {
    throw new ApiClientError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Peran akun Anda tidak memiliki kewenangan untuk mengakses tindakan ini.',
    });
  }
  return active;
}

export function invalidateAdminSessions(
  db: AlurRuangDb,
  accountId: string,
): void {
  for (const session of db.adminSessions) {
    if (session.account_id === accountId) {
      session.revoked = true;
    }
  }
}

// --- Guest Session (sessionStorage ONLY — NEVER localStorage) ---

export function writeGuestSessionStorage(session: GuestSessionState): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(GUEST_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore private browsing quota errors
  }
}

export function readGuestSessionStorage(): GuestSessionState | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(GUEST_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestSessionState>;
    if (
      typeof parsed.session_id === 'string' &&
      typeof parsed.application_id === 'string' &&
      typeof parsed.generation === 'number' &&
      typeof parsed.expires_at === 'string'
    ) {
      return parsed as GuestSessionState;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearGuestSessionStorage(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(GUEST_SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function resolveActiveGuestSession(
  db: AlurRuangDb,
  expectedApplicationId?: string,
): GuestSessionState | null {
  const session = readGuestSessionStorage();
  if (!session) return null;
  if (Date.parse(session.expires_at) <= Date.now()) {
    clearGuestSessionStorage();
    return null;
  }
  if (expectedApplicationId && session.application_id !== expectedApplicationId) {
    return null;
  }

  // Verify generation still matches active non-revoked token in engine store
  const activeToken = db.guestTokens.find(
    (t) =>
      t.application_id === session.application_id &&
      !t.revoked &&
      t.generation === session.generation &&
      Date.parse(t.expires_at) > Date.now(),
  );
  if (!activeToken) {
    return null;
  }
  return session;
}

export function requireActiveGuestSession(
  db: AlurRuangDb,
  expectedApplicationId?: string,
): GuestSessionState {
  const session = resolveActiveGuestSession(db, expectedApplicationId);
  if (!session) {
    throw new ApiClientError({
      status: 401,
      code: 'GUEST_UNAUTHORIZED',
      message:
        'Akses privat tidak valid atau telah dicabut. Masukkan kode akses privat yang berlaku.',
    });
  }
  return session;
}

export function issueGuestTokenInDb(
  db: AlurRuangDb,
  applicationId: string,
  ttlDays = 90,
): { plainToken: string; record: GuestTokenRecord } {
  let maxGen = 0;
  for (const existing of db.guestTokens) {
    if (existing.application_id === applicationId) {
      existing.revoked = true;
      if (existing.generation > maxGen) maxGen = existing.generation;
    }
  }

  const plainToken = generateOpaqueToken(16); // 128-bit entropy
  const now = Date.now();
  const record: GuestTokenRecord = {
    application_id: applicationId,
    token_hash: hashTokenSync(plainToken),
    generation: maxGen + 1,
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + ttlDays * 24 * 60 * 60 * 1000).toISOString(),
    revoked: false,
  };
  db.guestTokens.push(record);
  return { plainToken, record };
}

export function createActivationTokenInDb(
  db: AlurRuangDb,
  accountId: string,
  ttlHours = 24,
): { plainToken: string; record: ActivationTokenRecord } {
  const now = Date.now();
  for (const tok of db.activationTokens) {
    if (tok.account_id === accountId && tok.used_at === null) {
      tok.used_at = new Date(now).toISOString();
    }
  }

  const plainToken = generateOpaqueToken(20); // 160-bit single-use token
  const record: ActivationTokenRecord = {
    id: `act_${now.toString(36)}_${db.activationTokens.length + 1}`,
    account_id: accountId,
    token_hash: hashTokenSync(plainToken),
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + ttlHours * 60 * 60 * 1000).toISOString(),
    used_at: null,
  };
  db.activationTokens.push(record);
  return { plainToken, record };
}

// --- Sliding-Window Rate Limiter ---

export function checkAndRecordRateLimit(
  db: AlurRuangDb,
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
): void {
  const now = Date.now();
  const windowStart = now - windowMs;
  let bucket = db.rateLimits.find((b) => b.key === bucketKey);
  if (!bucket) {
    bucket = { key: bucketKey, timestamps: [] };
    db.rateLimits.push(bucket);
  }

  bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    throw new ApiClientError({
      status: 429,
      code: 'RATE_LIMITED',
      message: `Terlalu banyak percobaan. Silakan coba kembali dalam ${retryAfterSec} detik.`,
      retry_after: retryAfterSec,
    });
  }

  bucket.timestamps.push(now);
}

export function assertRateLimitNotExceeded(
  db: AlurRuangDb,
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
): void {
  const now = Date.now();
  const windowStart = now - windowMs;
  const bucket = db.rateLimits.find((b) => b.key === bucketKey);
  if (!bucket) return;

  bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);
  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    throw new ApiClientError({
      status: 429,
      code: 'RATE_LIMITED',
      message: `Terlalu banyak percobaan gagal. Silakan coba kembali dalam ${retryAfterSec} detik.`,
      retry_after: retryAfterSec,
    });
  }
}

export function recordRateLimitHit(db: AlurRuangDb, bucketKey: string): void {
  const now = Date.now();
  let bucket = db.rateLimits.find((b) => b.key === bucketKey);
  if (!bucket) {
    bucket = { key: bucketKey, timestamps: [] };
    db.rateLimits.push(bucket);
  }
  bucket.timestamps.push(now);
}

export function resetRateLimitBucket(db: AlurRuangDb, bucketKey: string): void {
  const bucket = db.rateLimits.find((b) => b.key === bucketKey);
  if (bucket) {
    bucket.timestamps = [];
  }
}
