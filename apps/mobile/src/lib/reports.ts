import type {
  CardDto,
  ChecklistDto,
  LifeStage,
  LostPackDto,
  PassportDto,
  PrepDto,
  ReportContent,
  SearchResponseDto,
  ShareLinkSummary,
} from '@pawpilot/shared';
import { Platform } from 'react-native';
import { api } from './api';
import { offlineCache } from './offline-cache';

export type PrepFull = PrepDto & {
  content: ReportContent;
  candidates: Record<string, string[]>;
  shareLinks: ShareLinkSummary[];
};
export type PassportFull = PassportDto & { content: ReportContent };
export type ChecklistData = {
  checklists: ChecklistDto[];
  suggested: LifeStage | null;
  available: LifeStage[];
  canEdit: boolean;
};
export type CreatedLink = ShareLinkSummary & { url: string };
export type ShareInput = {
  expiresInDays: number;
  passcode: string | null;
  allowDownloads: boolean;
};
export type LinkOverview = ShareLinkSummary & {
  kind: string;
  kindLabel: string;
  subject: string;
  manageHref: string | null;
};

const CARD_KEY = (petId: string) => `emergency-card.${petId}`;

export const reportsApi = {
  // Emergency Pet Card (cached on the phone after every successful load).
  card: async (petId: string) => {
    const c = await api<CardDto>(`/pets/${petId}/emergency-card`);
    await offlineCache.set(CARD_KEY(petId), { savedAt: new Date().toISOString(), card: c });
    return c;
  },
  cachedCard: (petId: string) =>
    offlineCache.get<{ savedAt: string; card: CardDto }>(CARD_KEY(petId)),
  updateCard: async (petId: string, body: unknown) => {
    const c = await api<CardDto>(`/pets/${petId}/emergency-card`, { method: 'PATCH', body });
    await offlineCache.set(CARD_KEY(petId), { savedAt: new Date().toISOString(), card: c });
    return c;
  },
  // Lost pet pack.
  lost: (petId: string) => api<LostPackDto>(`/pets/${petId}/lost-pet`),
  updateLost: (petId: string, body: unknown) =>
    api<LostPackDto>(`/pets/${petId}/lost-pet`, { method: 'PATCH', body }),
  shareLost: (petId: string, body: ShareInput) =>
    api<CreatedLink>(`/pets/${petId}/lost-pet/share`, { body }),
  // Health passport.
  passport: (petId: string) => api<PassportFull>(`/pets/${petId}/passport`),
  updatePassport: (petId: string, body: unknown) =>
    api<PassportDto>(`/pets/${petId}/passport`, { method: 'PATCH', body }),
  sharePassport: (petId: string, body: ShareInput) =>
    api<CreatedLink>(`/pets/${petId}/passport/share`, { body }),
  // Vet Visit Prep.
  preps: (petId: string) =>
    api<{ data: PrepDto[] }>(`/vet-visit-preps?petId=${petId}`).then((r) => r.data),
  prep: (id: string) => api<PrepFull>(`/vet-visit-preps/${id}`),
  createPrep: (body: { petId: string; appointmentId: string | null; title: string | null }) =>
    api<PrepDto>('/vet-visit-preps', { body }),
  updatePrep: (id: string, body: unknown) =>
    api<PrepDto>(`/vet-visit-preps/${id}`, { method: 'PATCH', body }),
  deletePrep: (id: string) => api(`/vet-visit-preps/${id}`, { method: 'DELETE' }),
  sharePrep: (id: string, body: ShareInput) =>
    api<CreatedLink>(`/vet-visit-preps/${id}/share`, { body }),
  // Share links.
  revokeLink: (id: string) => api(`/share-links/${id}`, { method: 'DELETE' }),
  allLinks: () => api<{ data: LinkOverview[] }>('/share-links').then((r) => r.data),
  // Checklists.
  checklists: (petId: string) => api<ChecklistData>(`/pets/${petId}/checklists`),
  startChecklist: (petId: string, lifeStage: LifeStage) =>
    api<ChecklistDto>(`/pets/${petId}/checklists`, { body: { lifeStage } }),
  deleteChecklist: (id: string) => api(`/checklists/${id}`, { method: 'DELETE' }),
  addItem: (id: string, title: string) =>
    api<ChecklistDto>(`/checklists/${id}/items`, { body: { title } }),
  updateItem: (id: string, body: unknown) =>
    api<ChecklistDto>(`/checklist-items/${id}`, { method: 'PATCH', body }),
  deleteItem: (id: string) => api<ChecklistDto>(`/checklist-items/${id}`, { method: 'DELETE' }),
  setReminder: (id: string, body: { date: string; time?: string; remove?: boolean }) =>
    api<ChecklistDto>(`/checklist-items/${id}/reminder`, { method: 'PUT', body }),
  // Search.
  search: (params: Record<string, string>) =>
    api<SearchResponseDto>(`/search?${new URLSearchParams(params)}`),
};

/**
 * Fetch a file from the API (GET or POST) and open the share sheet so it can be saved or sent.
 * On the web build the browser downloads it instead.
 */
export async function downloadAndShare(
  path: string,
  fileName: string,
  title: string,
  init: { method?: 'GET' | 'POST'; body?: unknown } = {},
): Promise<void> {
  const { env } = await import('./env');
  const { supabase } = await import('./supabase');
  const { ApiError } = await import('./api');
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  const headers: Record<string, string> = { 'x-app-platform': Platform.OS };
  if (data.session?.access_token) headers.authorization = `Bearer ${data.session.access_token}`;
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${env.apiBaseUrl}/api/v1${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(
      'UPSTREAM_UNAVAILABLE',
      'You appear to be offline. Check your connection and try again.',
    );
  }
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    throw new ApiError(
      (j?.error?.code ?? 'INTERNAL') as never,
      j?.error?.message ?? 'We couldn’t prepare that file. Please try again.',
    );
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes]));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const { Directory, File, Paths } = await import('expo-file-system');
  const Sharing = await import('expo-sharing');
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, fileName);
  if (target.exists) target.delete();
  target.create();
  target.write(bytes);
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(target.uri, { dialogTitle: title });
}
