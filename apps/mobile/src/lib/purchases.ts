import { Platform } from 'react-native';
import Purchases, {
  PURCHASES_ERROR_CODE,
  type PurchasesError,
  type PurchasesPackage,
} from 'react-native-purchases';
import { env } from './env';

/**
 * In-app purchases through RevenueCat (App Store / Google Play). Needs a development or store
 * build (not Expo Go) and the public SDK keys. The household id is the RevenueCat customer, so
 * a plan bought on one phone works for the whole household on every device and the website.
 */
const key = Platform.OS === 'ios' ? env.revenuecatIosKey : env.revenuecatAndroidKey;
let configuredFor: string | null = null;

export const purchasesAvailable = Boolean(key);

async function ready(householdId: string) {
  if (!key) throw new Error('Purchases aren’t switched on in this build.');
  if (!configuredFor) {
    Purchases.configure({ apiKey: key, appUserID: householdId });
    configuredFor = householdId;
  } else if (configuredFor !== householdId) {
    await Purchases.logIn(householdId);
    configuredFor = householdId;
  }
}

export type StorePackage = {
  id: string;
  plan: 'plus' | 'family';
  period: 'monthly' | 'annual';
  price: string;
  trial: string | null;
  productId: string;
  raw: PurchasesPackage;
};

const trialText = (units: number, unit: string) => {
  const u = unit.toLowerCase().replace(/s$/, '');
  return `${units}-${u} free trial`;
};

export async function loadPackages(householdId: string): Promise<StorePackage[]> {
  await ready(householdId);
  const o = await Purchases.getOfferings();
  return (o.current?.availablePackages ?? [])
    .map((p): StorePackage | null => {
      const id = p.product.identifier;
      const plan = /family/i.test(id) ? 'family' : /plus/i.test(id) ? 'plus' : null;
      const period =
        p.product.subscriptionPeriod === 'P1Y' || /annual|year/i.test(id) ? 'annual' : 'monthly';
      if (!plan) return null;
      const intro = p.product.introPrice;
      return {
        id: p.identifier,
        plan,
        period,
        price: p.product.priceString,
        trial:
          intro && intro.price === 0
            ? trialText(intro.periodNumberOfUnits, intro.periodUnit)
            : null,
        productId: id,
        raw: p,
      };
    })
    .filter((x): x is StorePackage => Boolean(x));
}

/** Buy (or switch to) a package. Returns false when the person cancelled. */
export async function buy(householdId: string, pkg: StorePackage): Promise<boolean> {
  await ready(householdId);
  const info = await Purchases.getCustomerInfo();
  // On Android a plan change replaces the current subscription (Apple does this by itself).
  const current =
    Platform.OS === 'android'
      ? info.activeSubscriptions.find((s) => s !== pkg.productId)
      : undefined;
  try {
    await Purchases.purchasePackage(
      pkg.raw,
      null,
      current ? { oldProductIdentifier: current.split(':')[0]! } : null,
    );
    return true;
  } catch (e) {
    const err = e as PurchasesError;
    if (err.userCancelled || err.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR)
      return false;
    throw new Error(err.message || 'The purchase didn’t go through. You haven’t been charged.');
  }
}

export async function restore(householdId: string): Promise<void> {
  await ready(householdId);
  await Purchases.restorePurchases();
}

/** Open the store's subscription settings (change plan, cancel, update payment). */
export async function manage(householdId: string): Promise<void> {
  await ready(householdId);
  await Purchases.showManageSubscriptions();
}
