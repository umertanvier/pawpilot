import 'server-only';
import { notFound } from 'next/navigation';
import { AppError } from '@pawpilot/shared';

/** Load one record for a page; a missing, not-allowed or malformed id becomes the 404 page. */
export async function loadOr404<T>(id: string, load: (id: string) => Promise<T>): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  try {
    return await load(id);
  } catch (e) {
    if (e instanceof AppError && (e.code === 'NOT_FOUND' || e.code === 'FORBIDDEN')) notFound();
    throw e;
  }
}
