// Typed API error envelope and runtime transport helpers.
// PRD Ref: §18.2; Design Ref: §5.2

import type { ApiError } from '@/types/domain';

export type ApiErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500;

export class ApiClientError extends Error implements ApiError {
  readonly status: ApiErrorStatus;
  readonly code: string;
  readonly field_errors?: Record<string, string>;
  readonly correlation_id?: string;
  readonly retry_after?: number;
  readonly details?: Record<string, unknown>;

  constructor(params: {
    status: ApiErrorStatus;
    code: string;
    message: string;
    field_errors?: Record<string, string>;
    correlation_id?: string;
    retry_after?: number;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.field_errors = params.field_errors;
    this.correlation_id = params.correlation_id;
    this.retry_after = params.retry_after;
    this.details = params.details;
  }

  toJSON(): ApiError & { status: ApiErrorStatus } {
    return {
      status: this.status,
      code: this.code,
      message: this.message,
      ...(this.field_errors ? { field_errors: this.field_errors } : {}),
      ...(this.correlation_id ? { correlation_id: this.correlation_id } : {}),
      ...(this.retry_after !== undefined
        ? { retry_after: this.retry_after }
        : {}),
    };
  }
}

export function isApiError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function isTestEnvironment(): boolean {
  return (
    typeof process !== 'undefined' &&
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test')
  );
}

/**
 * Simulates lightweight network latency (120–180ms) in browser runtime so loading
 * skeletons render naturally, while staying zero-delay under Vitest.
 */
export async function simulateLatency(
  minMs = 120,
  maxMs = 180,
): Promise<void> {
  if (isTestEnvironment()) return;
  const span = Math.max(0, maxMs - minMs);
  const delay = minMs + Math.floor(Math.random() * (span + 1));
  await new Promise((resolve) => setTimeout(resolve, delay));
}

let idCounter = 0;

export function generateId(prefix: string): string {
  idCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${rand}`;
}
