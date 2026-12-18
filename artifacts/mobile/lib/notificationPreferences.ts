/**
 * Push-alert preferences, saved on the server
 * (GET/PUT /users/me/notification-preferences).
 *
 * Switching a topic off only stops the PUSH alert on the phone; the
 * notification still appears on the in-app Notifications page.
 * Pure helpers (no React Native imports) so they can be unit-tested.
 */

export type PushTopic = "order_updates" | "announcements";
export type NotificationPreferences = Record<PushTopic, boolean>;

export const PUSH_TOPICS: { key: PushTopic; label: string; sub: string }[] = [
  { key: "order_updates", label: "Order updates", sub: "Payment, packing, shipping and delivery" },
  { key: "announcements", label: "Announcements & offers", sub: "News, events and offers from MakersFlow" },
];

export const NOTIFICATION_PREFERENCES_ENDPOINT = "/users/me/notification-preferences";

/** The old switches were only saved on the phone and never used; removed on first load. */
export const LEGACY_LOCAL_PREFS_KEY = "@makersflow_notification_prefs";

/**
 * Reads the server answer ({ success, data } or the bare object).
 * Anything unusable is an error, never silently "all on".
 */
export function parseNotificationPreferences(res: unknown): NotificationPreferences {
  const payload: any = res && typeof res === "object" && "data" in (res as any) ? (res as any).data : res;
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof payload.order_updates !== "boolean" ||
    typeof payload.announcements !== "boolean"
  ) {
    throw new Error("Unexpected notification preferences response");
  }
  return { order_updates: payload.order_updates, announcements: payload.announcements };
}
