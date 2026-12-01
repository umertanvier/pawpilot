import { shareViewSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { viewShareLink } from '@/server/services/household-reports';
import { sharedDocumentFile } from '@/server/services/reports';
import { shareMeta } from '../../meta';

/** One document attached to a shared passport (only when the owner allowed downloads). */
export const POST = apiRoute(
  { auth: 'none', body: shareViewSchema, rateLimit: { name: 'share', by: 'ip' } },
  async ({ body, params, req }) => {
    const view = await viewShareLink(String(params.token ?? ''), body.passcode, shareMeta(req));
    if (view.state !== 'ok')
      return Response.json(
        { error: { code: 'NOT_FOUND', message: 'This link is no longer available.' } },
        { status: 404 },
      );
    if (!view.allowDownloads)
      return Response.json(
        { error: { code: 'FORBIDDEN', message: 'Downloads are off for this link.' } },
        { status: 403 },
      );
    const f = await sharedDocumentFile(view.linkId, parseId(params.docId));
    return fileResponse(f.bytes, f.mime, { download: f.filename, maxAgeSec: 0 });
  },
);
