import { apiClient } from "@/lib/auth/apiClient";
import {
  NOTIFICATION_PREFERENCES_ENDPOINT,
  parseNotificationPreferences,
  type NotificationPreferences,
  type PushTopic,
} from "@/lib/notificationPreferences";

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const res = await apiClient.get<any>(NOTIFICATION_PREFERENCES_ENDPOINT);
  return parseNotificationPreferences(res);
}

/** Saves one switch; resolves with what the server now has. */
export async function setNotificationPreference(
  topic: PushTopic,
  enabled: boolean,
): Promise<NotificationPreferences> {
  const res = await apiClient.put<any>(NOTIFICATION_PREFERENCES_ENDPOINT, { [topic]: enabled });
  return parseNotificationPreferences(res);
}
