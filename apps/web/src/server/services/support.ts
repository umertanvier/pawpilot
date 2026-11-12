import 'server-only';
import type { SupportRequestInput } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { withService } from '../db';

/** Store a support request. Anonymous visitors may contact support (rate-limited, honeypot). */
export async function createSupportRequest(
  ctx: AuthContext | null,
  input: SupportRequestInput,
): Promise<{ id: string }> {
  return withService(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into public.support_requests (user_id, email, type, subject, message, app_platform, app_version)
      values (${ctx?.userId ?? null}, ${input.email}, ${input.type}, ${input.subject}, ${input.message},
              ${input.appPlatform}, ${input.appVersion ?? null})
      returning id`;
    return { id: row!.id };
  });
}
