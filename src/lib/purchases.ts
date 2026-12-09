/**
 * Compras dentro do app (App Store / Google Play) pela RevenueCat.
 *
 * IMPORTANTE: este módulo só COMPRA. Quem decide se a pessoa tem acesso ao
 * Clube é o servidor (Supabase), depois de consultar a RevenueCat com a chave
 * secreta. O resultado de uma compra no aparelho nunca libera conteúdo sozinho.
 *
 * Chaves (públicas, próprias para ir dentro do app — nunca a chave secreta "sk_"):
 *  - EXPO_PUBLIC_REVENUECAT_IOS_KEY      (appl_...)  — depende da conta Apple Developer
 *  - EXPO_PUBLIC_REVENUECAT_ANDROID_KEY  (goog_...)  — depende da conta Google Play
 *  - EXPO_PUBLIC_REVENUECAT_TEST_KEY     (test_...)  — loja de testes da RevenueCat, SÓ em desenvolvimento
 *
 * O SDK tem código nativo: não funciona no Expo Go nem na web. Nesses casos a
 * tela de assinatura explica e não tenta comprar.
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import type { PurchasesError, PurchasesPackage } from 'react-native-purchases';

export const CLUB_ENTITLEMENT = 'clube';

export type PurchaseSupport = 'ok' | 'web' | 'expo_go' | 'not_configured';
export type PurchaseResult = 'purchased' | 'cancelled' | 'pending';

const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
const TEST_KEY = process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY;

/** Escolhe a chave do aparelho. A loja de testes nunca é usada fora do modo de desenvolvimento. */
export function pickApiKey(
  os: string,
  keys: { ios?: string; android?: string; test?: string },
  isDev: boolean,
): string | null {
  if (isDev && keys.test) return keys.test;
  if (os === 'ios') return keys.ios || null;
  if (os === 'android') return keys.android || null;
  return null;
}

function apiKey(): string | null {
  return pickApiKey(Platform.OS, { ios: IOS_KEY, android: ANDROID_KEY, test: TEST_KEY }, __DEV__);
}

export function purchaseSupport(): PurchaseSupport {
  if (Platform.OS === 'web') return 'web';
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return 'expo_go';
  if (!apiKey()) return 'not_configured';
  return 'ok';
}

type PurchasesModule = typeof import('react-native-purchases').default;
let mod: PurchasesModule | null = null;
let configuredUser: string | null = null;

async function load(): Promise<PurchasesModule> {
  if (!mod) mod = (await import('react-native-purchases')).default;
  return mod;
}

/**
 * Liga a compra à conta do Supabase (o mesmo id que o servidor usa).
 * Chamar ao entrar e ao trocar de conta; com null, desliga ao sair.
 */
export async function identifyPurchaser(userId: string | null): Promise<void> {
  if (purchaseSupport() !== 'ok') return;
  const Purchases = await load();
  if (!userId) {
    if (configuredUser) {
      configuredUser = null;
      await Purchases.logOut().catch(() => undefined);
    }
    return;
  }
  if (configuredUser === userId) return;
  if (await Purchases.isConfigured()) {
    await Purchases.logIn(userId);
  } else {
    Purchases.configure({ apiKey: apiKey()!, appUserID: userId });
  }
  configuredUser = userId;
}

/** Plano mensal da oferta atual (preço já no formato da loja, ex.: "R$ 24,90"). */
export async function getMonthlyPackage(): Promise<PurchasesPackage | null> {
  if (purchaseSupport() !== 'ok' || !configuredUser) return null;
  const Purchases = await load();
  const offerings = await Purchases.getOfferings();
  const current = offerings.current;
  return current?.monthly ?? current?.availablePackages[0] ?? null;
}

export async function purchase(pkg: PurchasesPackage): Promise<PurchaseResult> {
  const Purchases = await load();
  try {
    await Purchases.purchasePackage(pkg);
    return 'purchased';
  } catch (e) {
    const err = e as Partial<PurchasesError>;
    if (err.code === Purchases.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR || err.userCancelled) return 'cancelled';
    // Pagamento aguardando aprovação (ex.: "pedir para comprar" no iPhone de criança).
    if (err.code === Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
    throw e;
  }
}

export async function restorePurchases(): Promise<void> {
  const Purchases = await load();
  await Purchases.restorePurchases();
}

/** Página da loja para gerenciar/cancelar (quando o servidor não informou uma). */
export function storeSubscriptionsUrl(platform: 'apple' | 'google' | 'teste' | null): string | null {
  const p = platform ?? (Platform.OS === 'ios' ? 'apple' : Platform.OS === 'android' ? 'google' : null);
  if (p === 'apple') return 'https://apps.apple.com/account/subscriptions';
  if (p === 'google') {
    const pkg = Constants.expoConfig?.android?.package ?? 'br.com.diariodalancheira.app';
    return `https://play.google.com/store/account/subscriptions?package=${pkg}`;
  }
  return null;
}
