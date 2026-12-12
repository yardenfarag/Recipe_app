import { Platform } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';

import { CREDIT_PACKS, type CreditPackId } from '@shared/lib/creditPacks';

// The pack catalog is shared with the new web app.
export { BEST_VALUE_PACK_ID, CREDIT_PACKS, type CreditPackId } from '@shared/lib/creditPacks';

/** App Store and Play Store purchases, through RevenueCat. The website sells the same packs itself (web/lib/credits). */
export interface CreditPack {
  id: CreditPackId;
  credits: number;
  price: string;
  storePackage?: PurchasesPackage;
}

let configuredUserId: string | null = null;

/** The SDK is loaded on first use. */
function loadSdk() {
  return import('react-native-purchases');
}

function apiKey(): string | undefined {
  return Platform.OS === 'ios'
    ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY
    : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
}

export function purchasesEnabled(): boolean {
  if (process.env.EXPO_PUBLIC_CREDIT_PURCHASES_ENABLED !== 'true') return false;
  return Boolean(apiKey());
}

type StoreProductRef = {
  product: { identifier: string; priceString: string };
};

export function displayCreditPacks(
  packages: readonly StoreProductRef[] = [],
): CreditPack[] {
  return CREDIT_PACKS.map((pack) => {
    const storePackage = packages.find(
      (candidate) => candidate.product.identifier === pack.id,
    ) as PurchasesPackage | undefined;
    return {
      id: pack.id,
      credits: pack.credits,
      price: storePackage?.product.priceString ?? pack.catalogPrice,
      storePackage,
    };
  });
}

export function packIsPurchasable(pack: CreditPack): boolean {
  if (!purchasesEnabled()) return false;
  return Boolean(pack.storePackage);
}

export async function configurePurchases(userId: string): Promise<void> {
  const key = apiKey();
  if (!key || !purchasesEnabled()) return;

  const { default: Purchases, LOG_LEVEL } = await loadSdk();
  if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.DEBUG);

  if (!configuredUserId) {
    Purchases.configure({ apiKey: key, appUserID: userId });
    configuredUserId = userId;
    return;
  }
  if (configuredUserId !== userId) {
    await Purchases.logIn(userId);
    configuredUserId = userId;
  }
}

export async function clearPurchasesUser(): Promise<void> {
  if (!configuredUserId || !purchasesEnabled()) return;
  try {
    const { default: Purchases } = await loadSdk();
    await Purchases.logOut();
  } finally {
    configuredUserId = null;
  }
}

export async function loadCreditPacks(): Promise<CreditPack[]> {
  // Catalog prices keep the paywall screenshot-ready even before StoreKit /
  // Play Billing products are approved. Live store strings replace them when
  // the current RevenueCat offering includes the pack.
  if (!purchasesEnabled()) return displayCreditPacks();

  const { default: Purchases } = await loadSdk();
  const offerings = await Purchases.getOfferings();
  return displayCreditPacks(offerings.current?.availablePackages ?? []);
}

export async function purchaseCreditPack(pack: CreditPack): Promise<'purchased' | 'cancelled'> {
  if (!purchasesEnabled()) throw new Error('purchases_unavailable');
  if (!pack.storePackage) throw new Error('store_product_unavailable');
  const { default: Purchases, PURCHASES_ERROR_CODE } = await loadSdk();
  try {
    await Purchases.purchasePackage(pack.storePackage);
    return 'purchased';
  } catch (error) {
    const code =
      typeof error === 'object' && error && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled';
    throw error;
  }
}
