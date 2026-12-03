/** The phone app's browser build has no store purchases; the website has its own checkout. */
export const purchasesAvailable = false;
export type StorePackage = {
  id: string;
  plan: 'plus' | 'family';
  period: 'monthly' | 'annual';
  price: string;
  trial: string | null;
  productId: string;
  raw: unknown;
};
const off = () =>
  Promise.reject(new Error('Purchases are available in the iPhone and Android apps.'));
export const loadPackages = (_h: string): Promise<StorePackage[]> => off();
export const buy = (_h: string, _p: StorePackage): Promise<boolean> => off();
export const restore = (_h: string): Promise<void> => off();
export const manage = (_h: string): Promise<void> => off();
