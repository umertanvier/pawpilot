import 'server-only';
import { env } from '../env';

/**
 * Expo push service (free). Apps register an Expo push token; we send messages in batches of up
 * to 100 and later ask for "receipts" to learn whether Apple/Google accepted them (D-055).
 */

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  channelId?: string;
  categoryId?: string;
  priority?: 'default' | 'normal' | 'high';
}

export type PushTicket =
  { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } };

export type PushReceipt =
  { status: 'ok' } | { status: 'error'; message: string; details?: { error?: string } };

function headers(): Record<string, string> {
  const h: Record<string, string> = {
    accept: 'application/json',
    'accept-encoding': 'gzip, deflate',
    'content-type': 'application/json',
  };
  if (env.expoAccessToken) h.authorization = `Bearer ${env.expoAccessToken}`;
  return h;
}

export class PushServiceError extends Error {}

/** Send up to 100 messages; tickets come back in the same order. */
export async function sendPush(messages: PushMessage[]): Promise<PushTicket[]> {
  if (!messages.length) return [];
  if (messages.length > 100) throw new Error('At most 100 push messages per request.');
  const res = await fetch(`${env.expoPushUrl}/send`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(messages),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: PushTicket[];
    errors?: { message: string }[];
  } | null;
  if (!res.ok || !json?.data || !Array.isArray(json.data)) {
    throw new PushServiceError(
      `Push service error (${res.status}): ${json?.errors?.[0]?.message ?? 'unexpected response'}`.slice(
        0,
        400,
      ),
    );
  }
  return json.data;
}

/** Look up receipts for ticket ids (up to 1000 per request). Missing ids are not ready yet. */
export async function getPushReceipts(ids: string[]): Promise<Record<string, PushReceipt>> {
  if (!ids.length) return {};
  const res = await fetch(`${env.expoPushUrl}/getReceipts`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ ids: ids.slice(0, 1000) }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: Record<string, PushReceipt>;
  } | null;
  if (!res.ok || !json?.data) throw new PushServiceError(`Push receipt error (${res.status}).`);
  return json.data;
}
