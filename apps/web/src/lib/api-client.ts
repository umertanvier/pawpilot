'use client';
import { DEFAULT_ERROR_MESSAGES, isApiErrorBody, type ErrorCode } from '@pawpilot/shared';

export class ApiClientError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly status = 0,
  ) {
    super(message);
  }
}

/** Calls our own /api/v1 (same origin, session cookie). Throws ApiClientError with plain-English messages. */
export async function apiFetch<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: init.body ? { 'content-type': 'application/json' } : undefined,
      body: init.body ? JSON.stringify(init.body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiClientError(
      'UPSTREAM_UNAVAILABLE',
      'You appear to be offline. Check your connection and try again.',
    );
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    if (isApiErrorBody(json)) {
      throw new ApiClientError(
        json.error.code,
        json.error.message,
        json.error.fields ?? {},
        res.status,
      );
    }
    throw new ApiClientError('INTERNAL', DEFAULT_ERROR_MESSAGES.INTERNAL, {}, res.status);
  }
  return json as T;
}
