import type { ContactDto, PetDto, WeightDto } from '@pawpilot/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, errorMessage } from './api';
import { env } from './env';
import { supabase } from './supabase';

export const petsApi = {
  list: (includeArchived = false) =>
    api<{ data: PetDto[] }>(`/pets${includeArchived ? '?includeArchived=true' : ''}`).then(
      (r) => r.data,
    ),
  get: (id: string) => api<PetDto>(`/pets/${id}`),
  create: (body: unknown) => api<PetDto>('/pets', { body }),
  update: (id: string, body: unknown) => api<PetDto>(`/pets/${id}`, { method: 'PATCH', body }),
  archive: (id: string) => api<PetDto>(`/pets/${id}/archive`, { body: {} }),
  unarchive: (id: string) => api<PetDto>(`/pets/${id}/unarchive`, { body: {} }),
  remove: (id: string, confirmName: string) =>
    api(`/pets/${id}`, { method: 'DELETE', body: { confirmName } }),
  weights: (id: string) => api<{ data: WeightDto[] }>(`/pets/${id}/weights`).then((r) => r.data),
  addWeight: (id: string, body: unknown) => api<WeightDto>(`/pets/${id}/weights`, { body }),
  deleteWeight: (weightId: string) => api(`/weights/${weightId}`, { method: 'DELETE' }),
  removePhoto: (id: string) => api<PetDto>(`/pets/${id}/photo`, { method: 'DELETE' }),
  contacts: () => api<{ data: ContactDto[] }>('/contacts').then((r) => r.data),
  saveContact: (body: unknown, id?: string) =>
    id
      ? api<ContactDto>(`/contacts/${id}`, { method: 'PUT', body })
      : api<ContactDto>('/contacts', { body }),
  deleteContact: (id: string) => api(`/contacts/${id}`, { method: 'DELETE' }),
};

/** Pet photo upload. */
export function uploadPetPhoto(petId: string, localUri: string, width: number, height: number) {
  return uploadPhoto<PetDto>(`/api/v1/pets/${petId}/photo`, localUri, width, height);
}

/** Shrink on the phone (max 2048px JPEG), then upload; the server re-encodes and strips location data. */
export async function uploadPhoto<T>(
  path: string,
  localUri: string,
  width: number,
  height: number,
): Promise<T> {
  const scale = Math.min(1, 2048 / Math.max(width || 2048, height || 2048));
  const ctx = ImageManipulator.manipulate(localUri);
  if (scale < 1) ctx.resize({ width: Math.round((width || 2048) * scale) });
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
  const blob = await (await fetch(saved.uri)).blob();
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  const res = await fetch(`${env.apiBaseUrl}${path}`, {
    method: 'PUT',
    headers: {
      'content-type': 'image/jpeg',
      authorization: `Bearer ${data.session?.access_token ?? ''}`,
    },
    body: blob,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok)
    throw new ApiError(
      json?.error?.code ?? 'INTERNAL',
      json?.error?.message ?? 'The photo didn’t upload. Please try again.',
    );
  return json as T;
}

/** Image source for any private PawPilot image path (e.g. your profile photo). */
export function useAuthedImage(path: string | null) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    void supabase?.auth
      .getSession()
      .then(({ data }) => setToken(data.session?.access_token ?? null));
  }, []);
  if (!path || !token) return null;
  return {
    uri: `${env.apiBaseUrl}${path}`,
    headers: { Authorization: `Bearer ${token}` },
    cacheKey: path,
  };
}

/** Image source for a pet photo, with the signed-in user's token (photos are private). */
export function usePhotoSource(
  pet: Pick<PetDto, 'id' | 'hasPhoto' | 'photoVersion'>,
  large = false,
) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    void supabase?.auth
      .getSession()
      .then(({ data }) => setToken(data.session?.access_token ?? null));
  }, []);
  if (!pet.hasPhoto || !token) return null;
  return {
    uri: `${env.apiBaseUrl}/api/v1/pets/${pet.id}/photo?${large ? 'size=large&' : ''}v=${pet.photoVersion}`,
    headers: { Authorization: `Bearer ${token}` },
    cacheKey: `${pet.id}-${pet.photoVersion}-${large ? 'l' : 's'}`,
  };
}

/** Tiny data loader with loading / error / reload states. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(fn, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await load());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [load]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}
