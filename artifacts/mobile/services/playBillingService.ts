/**
 * Google Play Billing for paid courses (Android only).
 *
 * The app never unlocks a course by itself and never confirms delivery to
 * Google. It sends the purchase token to our server
 * (POST /payments/google-play/verify); the server checks it with Google,
 * unlocks the course and acknowledges the purchase. Google refunds a purchase
 * that is not acknowledged within 3 days, so restorePurchases() resends any
 * purchase the server has not confirmed yet (on launch and on the course page).
 *
 * Do not call finishTransaction here: acknowledging is the server's job.
 */
import { Platform } from 'react-native';
import {
  ErrorCode,
  fetchProducts,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
} from 'expo-iap';
import type { Purchase } from 'expo-iap';
import * as Crypto from 'expo-crypto';

import { apiClient } from '@/lib/auth/apiClient';
import { PLAY_BILLING_COURSES } from '@/constants/commerce';

export type BuyResult =
  | { status: 'owned'; courseId?: string | number | null }
  | { status: 'pending' }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

export interface CoursePrice {
  productId: string;
  displayPrice: string; // formatted by Google, e.g. "₹499.00"
  price: number | null;
  currency: string;
}

const VERIFY_PATH = '/payments/google-play/verify';
const BUY_TIMEOUT_MS = 5 * 60 * 1000;

let connected: Promise<boolean> | null = null;
let listenersAttached = false;
const priceCache = new Map<string, CoursePrice>();
const waiting = new Map<string, (result: BuyResult) => void>();
const inFlight = new Set<string>();

/**
 * One-way hash of the user id (SHA-256, lowercase hex, 64 chars). Google asks
 * for a hashed value in obfuscatedAccountId; the server compares the same hash.
 */
export async function hashAccountId(userId: string | number): Promise<string> {
  const hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, String(userId));
  return hex.toLowerCase();
}

function messageForError(err: any): string {
  const status = err?.response?.status ?? err?.status;
  if (status === 409) return 'This purchase belongs to another account. Sign in with the account you bought it with.';
  if (status === 503) return "Purchases aren't available right now. Please try again later.";
  if (status === 400) return "This purchase couldn't be verified.";
  return err?.response?.data?.message || err?.message || 'Could not confirm the purchase';
}

export function isPlayBillingEnabled(): boolean {
  return PLAY_BILLING_COURSES && Platform.OS === 'android';
}

function settle(productId: string, result: BuyResult) {
  const resolve = waiting.get(productId);
  if (resolve) {
    waiting.delete(productId);
    resolve(result);
  }
}

/** Sends a purchase to our server, which checks it with Google and unlocks the course. */
async function verifyWithServer(purchase: Purchase): Promise<BuyResult> {
  const token = purchase.purchaseToken;
  if (!token) return { status: 'failed', message: 'Missing purchase token' };
  if (inFlight.has(token)) return { status: 'pending' };
  inFlight.add(token);
  try {
    const price = priceCache.get(purchase.productId);
    const res: any = await apiClient.post<any>(VERIFY_PATH, {
      product_id: purchase.productId,
      purchase_token: token,
      order_id: (purchase as any).transactionId ?? null,
      // Optional, only for the admin order amount; the server trusts Google.
      ...(price && typeof price.price === 'number'
        ? { price_amount_micros: String(Math.round(price.price * 1_000_000)), currency: price.currency }
        : {}),
    });
    const data = res && typeof res === 'object' && 'data' in res && res.data !== undefined ? res.data : res;
    if (data?.status === 'unlocked') return { status: 'owned', courseId: data?.course_id ?? null };
    if (data?.status === 'pending') return { status: 'pending' };
    if (data?.status === 'cancelled') {
      return { status: 'failed', message: 'This purchase was cancelled or refunded, so the course is not unlocked.' };
    }
    return { status: 'failed', message: 'Could not confirm the purchase' };
  } catch (err: any) {
    return { status: 'failed', message: String(messageForError(err)) };
  } finally {
    inFlight.delete(token);
  }
}

async function onPurchaseUpdated(purchase: Purchase) {
  if (purchase.purchaseState === 'pending') {
    // Payment still processing (e.g. UPI). restorePurchases() sends it later.
    settle(purchase.productId, { status: 'pending' });
    return;
  }
  if (purchase.purchaseState !== 'purchased') return;
  const result = await verifyWithServer(purchase);
  settle(purchase.productId, result);
}

function onPurchaseError(error: { code?: unknown; message?: string; productId?: string | null }) {
  const productId = error.productId ?? '';
  if (error.code === ErrorCode.UserCancelled) {
    settle(productId, { status: 'cancelled' });
    if (!productId) waiting.forEach((_, id) => settle(id, { status: 'cancelled' }));
    return;
  }
  if (error.code === ErrorCode.AlreadyOwned) {
    // Bought before but maybe not confirmed by our server yet: resend it.
    void restorePurchases().then((results) => {
      const mine = results.find((r) => r.productId === productId);
      settle(productId, mine?.result ?? { status: 'owned' });
    });
    return;
  }
  const result: BuyResult = { status: 'failed', message: error.message || 'Purchase failed' };
  if (productId) settle(productId, result);
  else waiting.forEach((_, id) => settle(id, result));
}

/** Connects to Google Play once and attaches the purchase listeners once. */
export async function connect(): Promise<boolean> {
  if (!isPlayBillingEnabled()) return false;
  if (!connected) {
    connected = (async () => {
      try {
        await initConnection();
        if (!listenersAttached) {
          purchaseUpdatedListener((p) => void onPurchaseUpdated(p));
          purchaseErrorListener(onPurchaseError);
          listenersAttached = true;
        }
        return true;
      } catch {
        connected = null; // allow a retry next time
        return false;
      }
    })();
  }
  return connected;
}

/** Google's prices for the given course product IDs (empty map if unavailable). */
export async function loadCoursePrices(productIds: string[]): Promise<Map<string, CoursePrice>> {
  const ids = [...new Set(productIds.filter(Boolean))];
  const missing = ids.filter((id) => !priceCache.has(id));
  if (missing.length > 0 && (await connect())) {
    try {
      const products: any[] = (await fetchProducts({ skus: missing, type: 'in-app' })) ?? [];
      for (const p of products) {
        priceCache.set(p.id, {
          productId: p.id,
          displayPrice: p.displayPrice,
          price: typeof p.price === 'number' ? p.price : null,
          currency: p.currency,
        });
      }
    } catch {
      // Leave prices missing; the app keeps showing "Premium".
    }
  }
  const out = new Map<string, CoursePrice>();
  for (const id of ids) {
    const price = priceCache.get(id);
    if (price) out.set(id, price);
  }
  return out;
}

/**
 * Opens Google's payment sheet for one course. The purchase is tagged with the
 * student's account ID so the server can check it belongs to them.
 */
export async function buyCourse(productId: string, userId: string): Promise<BuyResult> {
  if (!(await connect())) return { status: 'failed', message: 'Google Play is not available' };
  if (waiting.has(productId)) return { status: 'pending' };
  const outcome = new Promise<BuyResult>((resolve) => {
    waiting.set(productId, resolve);
    setTimeout(() => settle(productId, { status: 'pending' }), BUY_TIMEOUT_MS);
  });
  try {
    const accountHash = await hashAccountId(userId);
    await requestPurchase({
      request: { google: { skus: [productId], obfuscatedAccountId: accountHash } },
      type: 'in-app',
    } as any);
  } catch (err: any) {
    settle(productId, { status: 'failed', message: err?.message || 'Purchase failed' });
  }
  return outcome;
}

/**
 * Resends purchases that our server has not confirmed yet (unacknowledged),
 * for example after the app closed mid-purchase or a pending UPI payment
 * completed. Safe to call often: the server ignores tokens it already handled.
 */
export async function restorePurchases(): Promise<{ productId: string; result: BuyResult }[]> {
  if (!(await connect())) return [];
  let purchases: Purchase[] = [];
  try {
    purchases = ((await getAvailablePurchases()) ?? []) as Purchase[];
  } catch {
    return [];
  }
  const results: { productId: string; result: BuyResult }[] = [];
  for (const p of purchases) {
    if (p.purchaseState !== 'purchased') continue;
    if ((p as any).isAcknowledgedAndroid === true) continue;
    results.push({ productId: p.productId, result: await verifyWithServer(p) });
  }
  return results;
}
