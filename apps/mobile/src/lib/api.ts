import { DEFAULT_ERROR_MESSAGES, isApiErrorBody, type ErrorCode } from '@pawpilot/shared';
import { Platform } from 'react-native';
import { env } from './env';
import { supabase } from './supabase';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Calls PawPilot's API with the signed-in user's access token. */
export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  const headers: Record<string, string> = { 'x-app-platform': Platform.OS };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (data.session?.access_token) headers.authorization = `Bearer ${data.session.access_token}`;
  let res: Response;
  try {
    res = await fetch(`${env.apiBaseUrl}/api/v1${path}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(
      'UPSTREAM_UNAVAILABLE',
      'You appear to be offline. Check your connection and try again.',
    );
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    if (isApiErrorBody(json))
      throw new ApiError(json.error.code, json.error.message, json.error.fields ?? {});
    throw new ApiError('INTERNAL', DEFAULT_ERROR_MESSAGES.INTERNAL);
  }
  return json as T;
}

export function errorMessage(e: unknown): string {
  return e instanceof ApiError ? e.message : DEFAULT_ERROR_MESSAGES.INTERNAL;
}
