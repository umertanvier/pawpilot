import type {
  AiUsageDto,
  AssistantMessageDto,
  ConversationDto,
  DocumentDto,
  DocumentListItemDto,
  DocumentListQuery,
  ReviewSubmitInput,
} from '@pawpilot/shared';
import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { api, ApiError } from './api';
import { env } from './env';
import { supabase } from './supabase';

export const docsApi = {
  list: (q: DocumentListQuery = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
    return api<{ data: DocumentListItemDto[]; total: number; page: number; pageSize: number }>(
      `/documents${p.size ? `?${p}` : ''}`,
    );
  },
  get: (id: string) => api<DocumentDto>(`/documents/${id}`),
  update: (id: string, body: Record<string, unknown>) =>
    api<DocumentDto>(`/documents/${id}`, { method: 'PATCH', body }),
  archive: (id: string) => api<DocumentDto>(`/documents/${id}/archive`, { body: {} }),
  unarchive: (id: string) => api<DocumentDto>(`/documents/${id}/unarchive`, { body: {} }),
  remove: (id: string) => api(`/documents/${id}`, { method: 'DELETE', body: { confirm: true } }),
  read: (id: string) => api<DocumentDto>(`/documents/${id}/read`, { body: {} }),
  cancel: (id: string) => api<DocumentDto>(`/documents/${id}/cancel`, { body: {} }),
  review: (id: string, body: ReviewSubmitInput) =>
    api<DocumentDto>(`/documents/${id}/review`, { body }),
  reopen: (id: string) => api<DocumentDto>(`/documents/${id}/reopen`, { body: {} }),
  resolveDuplicate: (id: string, dupId: string, resolution: string) =>
    api<{ deletedDocumentId: string | null }>(`/documents/${id}/duplicates/${dupId}`, {
      body: { resolution },
    }),
  usage: () => api<AiUsageDto>('/ai/usage'),
  conversations: () =>
    api<{ data: ConversationDto[] }>('/assistant/conversations').then((r) => r.data),
  conversation: (id: string) =>
    api<{ conversation: ConversationDto; messages: AssistantMessageDto[] }>(
      `/assistant/conversations/${id}`,
    ),
  newConversation: (petId: string | null) =>
    api<ConversationDto>('/assistant/conversations', { body: { petId } }),
  deleteConversation: (id: string) => api(`/assistant/conversations/${id}`, { method: 'DELETE' }),
};

async function token(): Promise<string> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  return data.session?.access_token ?? '';
}

async function putPiece(sessionId: string, index: number, bytes: Uint8Array) {
  for (let attempt = 1; ; attempt++) {
    let res: Response | null = null;
    try {
      res = (await expoFetch(
        `${env.apiBaseUrl}/api/v1/documents/uploads/${sessionId}/chunks/${index}`,
        {
          method: 'PUT',
          headers: {
            authorization: `Bearer ${await token()}`,
            'content-type': 'application/octet-stream',
          },
          body: bytes as unknown as BodyInit,
        },
      )) as unknown as Response;
    } catch {
      res = null;
    }
    if (res?.ok) return;
    const json = res ? await res.json().catch(() => null) : null;
    const status = res?.status ?? 0;
    if (attempt >= 4 || (status >= 400 && status < 500 && status !== 429))
      throw new ApiError(
        json?.error?.code ?? 'UPSTREAM_UNAVAILABLE',
        json?.error?.message ?? 'The connection dropped. Please try again.',
      );
    await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
  }
}

interface Session {
  id: string;
  chunkSize: number;
  totalChunks: number;
  received: number[];
}
export interface UploadResult {
  document: DocumentDto;
  readStarted: boolean;
  readMessage: string | null;
}

/** Upload a picked file in 4 MB pieces (resumes automatically after a dropped connection). */
export async function uploadFile(
  file: { uri: string; name: string; mimeType?: string | null; size?: number | null },
  petId: string,
  readNow: boolean,
  onProgress: (fraction: number) => void,
): Promise<UploadResult> {
  const f = new File(file.uri);
  const size = file.size ?? f.size ?? 0;
  const session = await api<Session>('/documents/uploads', {
    body: { petId, filename: file.name, contentType: file.mimeType ?? '', sizeBytes: size },
  });
  const handle = f.open();
  try {
    for (let i = 0; i < session.totalChunks; i++) {
      if (session.received.includes(i)) continue;
      handle.offset = i * session.chunkSize;
      const bytes = await handle.readBytes(
        Math.min(session.chunkSize, size - i * session.chunkSize),
      );
      await putPiece(session.id, i, bytes);
      onProgress((i + 1) / session.totalChunks);
    }
  } finally {
    handle.close();
  }
  return api<UploadResult>(`/documents/uploads/${session.id}/complete`, { body: { readNow } });
}

/** Phone scan: each photographed page is shrunk, sent as one piece, and turned into a PDF on the server. */
export async function uploadScan(
  pages: { uri: string; width: number; height: number }[],
  petId: string,
  readNow: boolean,
  onProgress: (fraction: number) => void,
): Promise<UploadResult> {
  const prepared: Uint8Array[] = [];
  for (const p of pages) {
    const ctx = ImageManipulator.manipulate(p.uri);
    if (Math.max(p.width, p.height) > 2200)
      ctx.resize(p.width >= p.height ? { width: 2200 } : { height: 2200 });
    const saved = await (
      await ctx.renderAsync()
    ).saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
    prepared.push(await new File(saved.uri).bytes());
  }
  const session = await api<Session>('/documents/uploads', {
    body: {
      petId,
      filename: 'scan.pdf',
      contentType: 'application/pdf',
      sizeBytes: prepared.reduce((n, b) => n + b.byteLength, 0),
      mode: 'scan',
      pageCount: prepared.length,
    },
  });
  for (const [i, bytes] of prepared.entries()) {
    await putPiece(session.id, i, bytes);
    onProgress((i + 1) / prepared.length);
  }
  return api<UploadResult>(`/documents/uploads/${session.id}/complete`, { body: { readNow } });
}

export type AssistantEvent =
  | { type: 'meta'; userMessage: AssistantMessageDto; emergency: boolean }
  | { type: 'delta'; text: string }
  | { type: 'done'; message: AssistantMessageDto }
  | { type: 'error'; message: string };

/** Ask the assistant; the answer streams in piece by piece. */
export async function askAssistant(
  conversationId: string,
  content: string,
  onEvent: (e: AssistantEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await expoFetch(
    `${env.apiBaseUrl}/api/v1/assistant/conversations/${conversationId}/messages`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ content }),
      signal,
    },
  );
  if (!res.ok || !res.body) {
    const j = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    throw new ApiError(
      (j?.error?.code ?? 'INTERNAL') as never,
      j?.error?.message ?? 'The assistant didn’t answer. Please try again.',
    );
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = block.split('\n').find((l) => l.startsWith('data: '));
      if (data) onEvent(JSON.parse(data.slice(6)) as AssistantEvent);
    }
  }
}

/** Download the original file (after the server's permission check) and open the share sheet. */
export async function shareOriginal(documentId: string, title: string): Promise<void> {
  const { Directory, Paths } = await import('expo-file-system');
  const Sharing = await import('expo-sharing');
  const dir = new Directory(Paths.cache, 'documents');
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, `${documentId}`);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(
    `${env.apiBaseUrl}/api/v1/documents/${documentId}/file`,
    target,
    {
      headers: { authorization: `Bearer ${await token()}` },
    },
  );
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { dialogTitle: title });
}
