// Immutable audit log recorder with PII and secret redaction.
// PRD Ref: B12, S06, M37, §19.1; Design Ref: §5.2

import type { AuditLogEntry, RoleCode } from '@/types/domain';
import type { AlurRuangDb } from './db';

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'password_salt',
  'new_password',
  'current_password',
  'token',
  'token_hash',
  'access_token',
  'guest_access_code',
  'activation_token',
  'secret',
  'identity_number',
  'phone_number',
  'reason_internal',
  'file_body',
]);

let corrSeq = 0;

export function createCorrelationId(): string {
  corrSeq += 1;
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `CORR-${Date.now().toString(36).toUpperCase()}-${corrSeq.toString(36).toUpperCase()}-${rand}`;
}

function redactValue(key: string, value: unknown): unknown {
  const lower = key.toLowerCase();
  if (
    SENSITIVE_KEYS.has(lower) ||
    lower.includes('password') ||
    lower.includes('token') ||
    lower.includes('secret')
  ) {
    return '[TEREDAKSI]';
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactValue(k, v);
    }
    return out;
  }
  return value;
}

export function sanitizeAuditDiff(
  diff?: Record<string, { before?: unknown; after?: unknown }>,
): Record<string, { before?: unknown; after?: unknown }> | undefined {
  if (!diff) return undefined;
  const clean: Record<string, { before?: unknown; after?: unknown }> = {};
  for (const [key, change] of Object.entries(diff)) {
    clean[key] = {
      ...(change.before !== undefined
        ? { before: redactValue(key, change.before) }
        : {}),
      ...(change.after !== undefined
        ? { after: redactValue(key, change.after) }
        : {}),
    };
  }
  return clean;
}

export interface AppendAuditInput {
  actor_id: string;
  actor_label: string;
  actor_role: RoleCode;
  action: string;
  entity_type: string;
  entity_ref: string;
  revision_id?: string | null;
  revision_number?: number | null;
  unit_id?: string | null;
  unit_name?: string | null;
  outcome: 'SUCCESS' | 'DENIED' | 'CONFLICT' | 'ERROR';
  reason?: string;
  redacted_diff?: Record<string, { before?: unknown; after?: unknown }>;
  correlation_id?: string;
  timestamp?: string;
}

export function appendAuditLog(
  db: AlurRuangDb,
  input: AppendAuditInput,
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `aud_${Date.now().toString(36)}_${(db.auditLogs.length + 1).toString(36)}`,
    timestamp: input.timestamp ?? new Date().toISOString(),
    actor_id: input.actor_id,
    actor_label: input.actor_label,
    actor_role: input.actor_role,
    action: input.action,
    entity_type: input.entity_type,
    entity_ref: input.entity_ref,
    ...(input.revision_id !== undefined ? { revision_id: input.revision_id } : {}),
    ...(input.revision_number !== undefined
      ? { revision_number: input.revision_number }
      : {}),
    unit_id: input.unit_id ?? null,
    unit_name: input.unit_name ?? null,
    outcome: input.outcome,
    ...(input.reason ? { reason: input.reason } : {}),
    ...(input.redacted_diff
      ? { redacted_diff: sanitizeAuditDiff(input.redacted_diff) }
      : {}),
    correlation_id: input.correlation_id ?? createCorrelationId(),
  };

  // Prepend newest first; audit log is strictly append-only in API.
  db.auditLogs.unshift(entry);
  return entry;
}
