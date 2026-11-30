// Admin authentication, single-use activation, password update, and profile endpoints.
// PRD Ref: A01–A04, M07, M27, §18.2; Design Ref: §5.2

import type {
  AdminAccount,
  DetailResponse,
  StudentSimProfile,
} from '@/types/domain';
import { ApiClientError, generateId, simulateLatency } from './client';
import { appendAuditLog } from '@/lib/engine/audit';
import {
  assertRateLimitNotExceeded,
  clearAdminSessionCookie,
  clearStudentDemoSession,
  generateOpaqueToken,
  hashPassword,
  hashTokenSync,
  invalidateAdminSessions,
  readAdminSessionCookie,
  readStudentDemoSession,
  recordRateLimitHit,
  requireActiveAdmin,
  resetRateLimitBucket,
  setAdminSessionCookie,
  STUDENT_DEMO_PROFILES,
  writeStudentDemoSession,
} from '@/lib/engine/auth';
import { getDbSnapshot, mutateDb } from '@/lib/engine/db';
import { assertExpectedVersion } from '@/lib/engine/state-machine';
import { getRoleHomePath } from '@/lib/ui/permissions';

export const authApi = {
  async login(payload: {
    email: string;
    password: string;
  }): Promise<{ account: AdminAccount; redirect_to: string }> {
    await simulateLatency();

    const emailNorm = payload.email.trim().toLowerCase();
    const password = payload.password;

    if (!emailNorm || !password) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Email dan kata sandi wajib diisi.',
        field_errors: {
          ...(!emailNorm ? { email: 'Email wajib diisi.' } : {}),
          ...(!password ? { password: 'Kata sandi wajib diisi.' } : {}),
        },
      });
    }

    // Check rate limit & verify salted SHA-256 hash using Web Crypto
    const snap = getDbSnapshot();
    assertRateLimitNotExceeded(snap, 'admin_login', 5, 60_000);

    const account = snap.adminAccounts.find(
      (a) => a.email.toLowerCase() === emailNorm,
    );
    const cred = account
      ? snap.adminCredentials.find((c) => c.account_id === account.id)
      : undefined;

    const computedHash = cred
      ? await hashPassword(password, cred.salt)
      : null;

    if (
      !account ||
      !cred ||
      computedHash !== cred.password_hash ||
      !account.is_active ||
      account.activation_pending
    ) {
      mutateDb((db) => {
        recordRateLimitHit(db, 'admin_login');
        appendAuditLog(db, {
          actor_id: account?.id ?? 'anonymous',
          actor_label: emailNorm,
          actor_role: account?.role ?? 'PUBLIC',
          action: 'ADMIN_LOGIN_FAILED',
          entity_type: 'SESSION',
          entity_ref: emailNorm,
          outcome: 'DENIED',
          reason:
            account && (!account.is_active || account.activation_pending)
              ? 'Akun belum diaktivasi atau berstatus nonaktif.'
              : 'Kredensial tidak valid.',
        });
      });

      throw new ApiClientError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message:
          account && account.activation_pending
            ? 'Akun belum diaktivasi. Gunakan tautan aktivasi sekali pakai dari Super Admin.'
            : account && !account.is_active
              ? 'Akun petugas berstatus nonaktif. Hubungi Super Admin.'
              : 'Email atau kata sandi tidak sesuai.',
      });
    }

    const sessionToken = generateOpaqueToken(24);
    const tokenHash = hashTokenSync(sessionToken);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    const loggedInAccount = mutateDb((db) => {
      resetRateLimitBucket(db, 'admin_login');
      const liveAcc = db.adminAccounts.find((a) => a.id === account.id)!;
      liveAcc.last_login_at = now;

      db.adminSessions.push({
        id: generateId('sess'),
        token_hash: tokenHash,
        account_id: liveAcc.id,
        role: liveAcc.role,
        assignment_version: liveAcc.assignment.version,
        created_at: now,
        expires_at: expiresAt,
        revoked: false,
      });

      appendAuditLog(db, {
        actor_id: liveAcc.id,
        actor_label: liveAcc.full_name,
        actor_role: liveAcc.role,
        action: 'ADMIN_LOGIN',
        entity_type: 'SESSION',
        entity_ref: liveAcc.id,
        outcome: 'SUCCESS',
      });

      return liveAcc;
    });

    setAdminSessionCookie(sessionToken);

    return {
      account: loggedInAccount,
      redirect_to: getRoleHomePath(loggedInAccount.role),
    };
  },

  async logout(): Promise<{ ok: true }> {
    await simulateLatency(50, 90);
    const token = readAdminSessionCookie();

    if (token) {
      const tokenHash = hashTokenSync(token);
      mutateDb((db) => {
        const sess = db.adminSessions.find((s) => s.token_hash === tokenHash);
        if (sess && !sess.revoked) {
          sess.revoked = true;
          const acc = db.adminAccounts.find((a) => a.id === sess.account_id);
          if (acc) {
            appendAuditLog(db, {
              actor_id: acc.id,
              actor_label: acc.full_name,
              actor_role: acc.role,
              action: 'ADMIN_LOGOUT',
              entity_type: 'SESSION',
              entity_ref: sess.id,
              outcome: 'SUCCESS',
            });
          }
        }
      });
    }

    clearAdminSessionCookie();
    return { ok: true };
  },

  async activate(payload: {
    token: string;
    new_password: string;
  }): Promise<{ email: string; full_name: string; role: AdminAccount['role'] }> {
    await simulateLatency();

    const token = payload.token.trim();
    const newPassword = payload.new_password;

    if (!token) {
      throw new ApiClientError({
        status: 400,
        code: 'INVALID_ACTIVATION_TOKEN',
        message: 'Token aktivasi tidak ditemukan atau tidak valid.',
      });
    }
    if (newPassword.length < 8) {
      throw new ApiClientError({
        status: 422,
        code: 'WEAK_PASSWORD',
        message: 'Kata sandi baru minimal 8 karakter.',
        field_errors: {
          new_password: 'Kata sandi baru minimal 8 karakter.',
        },
      });
    }

    const tokenHash = hashTokenSync(token);
    const salt = generateOpaqueToken(12);
    const newPasswordHash = await hashPassword(newPassword, salt);

    return mutateDb((db) => {
      const now = new Date().toISOString();
      const nowMs = Date.now();
      const record = db.activationTokens.find(
        (t) => t.token_hash === tokenHash,
      );

      if (!record || record.used_at !== null || Date.parse(record.expires_at) <= nowMs) {
        throw new ApiClientError({
          status: 400,
          code: 'INVALID_OR_USED_TOKEN',
          message:
            'Tautan aktivasi tidak valid, sudah pernah digunakan, atau telah kedaluwarsa.',
        });
      }

      const account = db.adminAccounts.find((a) => a.id === record.account_id);
      if (!account) {
        throw new ApiClientError({
          status: 404,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Akun petugas tidak ditemukan.',
        });
      }

      record.used_at = now;
      account.is_active = true;
      account.activation_pending = false;
      account.version += 1;
      account.updated_at = now;

      const existingCred = db.adminCredentials.find(
        (c) => c.account_id === account.id,
      );
      if (existingCred) {
        existingCred.salt = salt;
        existingCred.password_hash = newPasswordHash;
        existingCred.updated_at = now;
      } else {
        db.adminCredentials.push({
          account_id: account.id,
          salt,
          password_hash: newPasswordHash,
          updated_at: now,
        });
      }

      invalidateAdminSessions(db, account.id);

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'ACCOUNT_ACTIVATED',
        entity_type: 'ADMIN_ACCOUNT',
        entity_ref: account.id,
        outcome: 'SUCCESS',
      });

      return {
        email: account.email,
        full_name: account.full_name,
        role: account.role,
      };
    });
  },

  async changePassword(payload: {
    current_password: string;
    new_password: string;
  }): Promise<{ ok: true }> {
    await simulateLatency();

    if (payload.new_password.length < 8) {
      throw new ApiClientError({
        status: 422,
        code: 'WEAK_PASSWORD',
        message: 'Kata sandi baru minimal 8 karakter.',
        field_errors: {
          new_password: 'Kata sandi baru minimal 8 karakter.',
        },
      });
    }

    const snap = getDbSnapshot();
    const { account } = requireActiveAdmin(snap);
    const cred = snap.adminCredentials.find((c) => c.account_id === account.id);
    const currentHash = cred
      ? await hashPassword(payload.current_password, cred.salt)
      : null;

    if (!cred || currentHash !== cred.password_hash) {
      throw new ApiClientError({
        status: 401,
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Kata sandi saat ini tidak sesuai.',
        field_errors: {
          current_password: 'Kata sandi saat ini salah.',
        },
      });
    }

    const newSalt = generateOpaqueToken(12);
    const newHash = await hashPassword(payload.new_password, newSalt);

    mutateDb((db) => {
      const liveCred = db.adminCredentials.find(
        (c) => c.account_id === account.id,
      )!;
      const now = new Date().toISOString();
      liveCred.salt = newSalt;
      liveCred.password_hash = newHash;
      liveCred.updated_at = now;

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'ADMIN_PASSWORD_CHANGED',
        entity_type: 'ADMIN_ACCOUNT',
        entity_ref: account.id,
        outcome: 'SUCCESS',
      });
    });

    return { ok: true };
  },

  async getMe(): Promise<DetailResponse<AdminAccount>> {
    await simulateLatency(50, 90);
    const db = getDbSnapshot();
    const { account } = requireActiveAdmin(db);
    return {
      data: account,
      version: account.version,
      allowed_actions: [],
    };
  },

  async updateProfile(payload: {
    full_name: string;
    expected_version: number;
  }): Promise<DetailResponse<AdminAccount>> {
    await simulateLatency();
    const cleanName = payload.full_name.trim();
    if (cleanName.length < 2 || cleanName.length > 120) {
      throw new ApiClientError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Nama tampilan harus antara 2 hingga 120 karakter.',
        field_errors: {
          full_name: 'Nama tampilan minimal 2 dan maksimal 120 karakter.',
        },
      });
    }

    return mutateDb((db) => {
      const { account } = requireActiveAdmin(db);
      assertExpectedVersion(account.version, payload.expected_version, 'profil');

      const prevName = account.full_name;
      account.full_name = cleanName;
      account.version += 1;
      account.updated_at = new Date().toISOString();

      appendAuditLog(db, {
        actor_id: account.id,
        actor_label: account.full_name,
        actor_role: account.role,
        action: 'ADMIN_PROFILE_UPDATED',
        entity_type: 'ADMIN_ACCOUNT',
        entity_ref: account.id,
        outcome: 'SUCCESS',
        redacted_diff: {
          full_name: { before: prevName, after: cleanName },
        },
      });

      return {
        data: account,
        version: account.version,
        allowed_actions: [],
      };
    });
  },

  getStudentDemoProfiles(): StudentSimProfile[] {
    return STUDENT_DEMO_PROFILES;
  },

  async loginStudentDemo(profileId: string): Promise<StudentSimProfile> {
    await simulateLatency(40, 80);
    const match = STUDENT_DEMO_PROFILES.find((p) => p.id === profileId);
    if (!match) {
      throw new ApiClientError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Profil simulasi mahasiswa tidak ditemukan.',
      });
    }
    writeStudentDemoSession(match);
    return match;
  },

  async getStudentDemoSession(): Promise<StudentSimProfile | null> {
    return readStudentDemoSession();
  },

  async logoutStudentDemo(): Promise<{ ok: true }> {
    await simulateLatency(30, 60);
    clearStudentDemoSession();
    return { ok: true };
  },
};
