import type { RcWebhookEvent } from '@pawpilot/shared';
import { billingWebhookConfigured } from '@/server/env';
import { handleRevenueCatEvent, webhookAuthorized } from '@/server/services/billing';

export const maxDuration = 30;

/**
 * RevenueCat → PawPilot: one event per purchase, renewal, cancellation, billing problem or
 * expiry. Checked with the Authorization value set in RevenueCat (REVENUECAT_WEBHOOK_AUTH).
 * Answers 200 for duplicates and events we ignore, so RevenueCat doesn't retry them.
 */
export async function POST(req: Request): Promise<Response> {
  if (!billingWebhookConfigured())
    return Response.json(
      { error: { code: 'NOT_CONFIGURED', message: 'Webhooks are not set up.' } },
      { status: 503 },
    );
  if (!webhookAuthorized(req.headers.get('authorization')))
    return Response.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Not authorized.' } },
      { status: 401 },
    );
  let body: { event?: RcWebhookEvent };
  try {
    body = (await req.json()) as { event?: RcWebhookEvent };
  } catch {
    return Response.json(
      { error: { code: 'VALIDATION_FAILED', message: 'Not JSON.' } },
      { status: 400 },
    );
  }
  if (!body?.event?.id || !body.event.type)
    return Response.json(
      { error: { code: 'VALIDATION_FAILED', message: 'No event.' } },
      { status: 400 },
    );
  try {
    const outcome = await handleRevenueCatEvent(body.event);
    return Response.json({ ok: true, outcome });
  } catch (e) {
    console.error('[billing] webhook failed:', e instanceof Error ? e.message : 'unknown');
    // 500 makes RevenueCat retry later.
    return Response.json({ error: { code: 'INTERNAL', message: 'Try again.' } }, { status: 500 });
  }
}
