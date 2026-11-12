import 'server-only';
import { PLANS, type PetDto } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { listDocuments } from './documents';
import { listPets } from './pets';
import { getMe } from './profile';

/**
 * Dashboard data (Module 3). Only real data — sections for features not built yet are
 * simply absent rather than shown empty or with sample content.
 */
export async function getDashboard(ctx: AuthContext) {
  const [me, pets, recent, toReview] = await Promise.all([
    getMe(ctx),
    listPets(ctx),
    listDocuments(ctx, { sort: 'newest', page: 1, pageSize: 5 }),
    listDocuments(ctx, { sort: 'newest', page: 1, pageSize: 1, status: 'review_required' }),
  ]);
  const household = me.households[0] ?? null;
  const plan = household ? PLANS[household.plan] : null;
  const ownedOrFamily = household && (household.role === 'owner' || household.role === 'family');
  return {
    household,
    pets: pets as PetDto[],
    canAddPet: Boolean(ownedOrFamily && plan && pets.length < plan.limits.maxPets),
    petLimit: plan?.limits.maxPets ?? 0,
    onboarding: me.onboarding,
    recentDocuments: recent.data,
    documentsToReview: toReview.total,
    canUploadDocuments: pets.some((p) => p.permissions.manageDocuments),
  };
}
