import { shareViewSchema, type ReportContent } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { fileResponse } from '@/server/http';
import { handoverPdf } from '@/server/services/handover-pdf';
import { viewShareLink, type HandoverContent } from '@/server/services/household-reports';
import { reportPdf } from '@/server/services/report-files';
import { reportFilename } from '@/server/services/reports';
import { shareMeta } from './meta';

export const maxDuration = 30;

/** Public, signed-out view of a shared report. The passcode (if any) comes in the body of a POST. */
export const POST = apiRoute(
  { auth: 'none', body: shareViewSchema, rateLimit: { name: 'share', by: 'ip' } },
  async ({ body, params, req }) => {
    const view = await viewShareLink(String(params.token ?? ''), body.passcode, shareMeta(req));
    if (view.state === 'ok' && new URL(req.url).searchParams.get('format') === 'pdf') {
      if (!view.allowDownloads)
        return Response.json(
          { error: { code: 'FORBIDDEN', message: 'Downloads are off for this link.' } },
          { status: 403 },
        );
      if (view.kind === 'handover_report')
        return fileResponse(await handoverPdf(view.content as HandoverContent), 'application/pdf', {
          download: 'handover.pdf',
          maxAgeSec: 0,
        });
      const content = view.content as ReportContent;
      return fileResponse(await reportPdf(content), 'application/pdf', {
        download: reportFilename(content, 'pdf'),
        maxAgeSec: 0,
      });
    }
    let out: unknown = view;
    if (view.state === 'ok') {
      const { linkId, ...rest } = view;
      void linkId;
      out = rest;
    }
    return Response.json(out, {
      headers: {
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex, nofollow',
        'referrer-policy': 'no-referrer',
      },
    });
  },
);
