import 'server-only';
import { PLANS } from '@pawpilot/shared';
import type { AuthContext } from './auth';
import { listPets } from './services/pets';
import type { MeResponse } from '@pawpilot/shared';

/** Who can do what with money on this household, for the Wallet and Vet Bill Rescue pages. */
export async function moneyContext(auth: AuthContext, me: MeResponse) {
  const household = me.households[0]!;
  const features = PLANS[household.plan].features;
  const pets = (await listPets(auth)).filter((p) => !p.archivedAt);
  const owner = household.role === 'owner';
  const walletPets = pets
    .filter((p) => owner || p.permissions.viewExpenses)
    .map((p) => ({ id: p.id, name: p.name, canManage: owner || p.permissions.manageExpenses }));
  const canManageAny = walletPets.some((p) => p.canManage);
  return {
    household,
    features,
    owner,
    pets,
    walletPets,
    canSeeMoney: owner || walletPets.length > 0,
    canManageAny,
    canShared: owner || (household.role === 'family' && canManageAny),
    insurancePets: pets
      .filter((p) => owner || p.permissions.viewInsurance)
      .map((p) => ({
        id: p.id,
        name: p.name,
        canManage: owner || (p.permissions.viewInsurance && p.permissions.manageExpenses),
      })),
  };
}
