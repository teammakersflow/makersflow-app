import { useEffect, useState } from 'react';
import { isPlayBillingEnabled, loadCoursePrices } from '@/services/playBillingService';

// Google Play prices for course cards. Product IDs from all cards on screen
// are collected for a moment and fetched in ONE request, then remembered.
const cache = new Map<string, string>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const ids = [...pending];
  pending.clear();
  if (!ids.length) return;
  loadCoursePrices(ids)
    .then((prices) => {
      prices.forEach((p, id) => {
        if (p?.displayPrice) cache.set(id, p.displayPrice);
      });
      listeners.forEach((l) => l());
    })
    .catch(() => {});
}

export function usePlayPrice(productId?: string | null): string | null {
  const [, setTick] = useState(0);
  const id = isPlayBillingEnabled() && productId ? String(productId) : null;
  useEffect(() => {
    if (!id) return;
    const listener = () => setTick((n) => n + 1);
    listeners.add(listener);
    if (!cache.has(id)) {
      pending.add(id);
      if (!timer) timer = setTimeout(flush, 50);
    }
    return () => {
      listeners.delete(listener);
    };
  }, [id]);
  return id ? cache.get(id) ?? null : null;
}
