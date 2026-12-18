/**
 * Push-alert preferences (table public.notification_preferences).
 *
 * A user who switched a topic off still gets the in-app notification
 * (Notifications page); only the PUSH alert to their phone is skipped.
 * Users without a row get every alert (both topics default to on).
 *
 * Pure helpers, no Deno APIs, so they can be unit-tested with Node.
 */

export const PUSH_CATEGORIES = ["order_updates", "announcements"] as const;
export type PushCategory = (typeof PUSH_CATEGORIES)[number];

export function parsePushCategory(value: unknown): PushCategory | null {
  return typeof value === "string" && (PUSH_CATEGORIES as readonly string[]).includes(value)
    ? (value as PushCategory)
    : null;
}

/** Keeps only the tokens of users who did not switch this topic off. */
export function filterOptedOutTokens(
  rows: { token: string | null; user_id: string | null }[],
  optedOutUserIds: Iterable<string>,
): string[] {
  const optedOut = new Set(optedOutUserIds);
  return rows
    .filter((r) => !!r.token && !(r.user_id && optedOut.has(r.user_id)))
    .map((r) => r.token as string);
}
