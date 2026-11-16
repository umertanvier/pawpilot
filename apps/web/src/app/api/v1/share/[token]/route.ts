import { shareViewSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { fileResponse } from '@/server/http';
import { handoverPdf } from '@/server/services/handover-pdf';
import { viewShareLink } from '@/server/services/household-reports';

function meta(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim();
  const prefix = ip.includes(':')
    ? ip.split(':').slice(0, 3).join(':') + '::'
    : ip
      ? ip.split('.').slice(0, 3).join('.') + '.0'
      : null;
  return { ip: prefix, userAgent: req.headers.get('user-agent')?.split(' ')[0] ?? null };
}

/** Public, signed-out view of a shared report. The passcode (if any) comes in the body of a POST. */
export const POST = apiRoute(
  { auth: 'none', body: shareViewSchema, rateLimit: { name: 'share', by: 'ip' } },
  async ({ body, params, req }) => {
    const view = await viewShareLink(String(params.token ?? ''), body.passcode, meta(req));
    if (view.state === 'ok' && new URL(req.url).searchParams.get('format') === 'pdf') {
      if (!view.allowDownloads)
        return Response.json(
          { error: { code: 'FORBIDDEN', message: 'Downloads are off for this link.' } },
          { status: 403 },
        );
      return fileResponse(await handoverPdf(view.content), 'application/pdf', {
        download: 'handover.pdf',
        maxAgeSec: 0,
      });
    }
    return Response.json(view, {
      headers: {
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex, nofollow',
        'referrer-policy': 'no-referrer',
      },
    });
  },
);
