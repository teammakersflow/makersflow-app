import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  parseNotificationPreferences,
  PUSH_TOPICS,
  NOTIFICATION_PREFERENCES_ENDPOINT,
} from "../lib/notificationPreferences.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => readFileSync(join(here, "..", p), "utf8");

describe("app: notification preferences", () => {
  it("two topics only, matching the pushes that are really sent", () => {
    assert.deepEqual(PUSH_TOPICS.map((t) => t.key), ["order_updates", "announcements"]);
    assert.equal(NOTIFICATION_PREFERENCES_ENDPOINT, "/users/me/notification-preferences");
  });

  it("reads wrapped and bare answers", () => {
    assert.deepEqual(
      parseNotificationPreferences({ success: true, data: { order_updates: false, announcements: true } }),
      { order_updates: false, announcements: true },
    );
    assert.deepEqual(
      parseNotificationPreferences({ order_updates: true, announcements: false }),
      { order_updates: true, announcements: false },
    );
  });

  it("an unusable answer is an error, never a silent 'all on'", () => {
    for (const bad of [null, {}, { data: null }, { order_updates: "yes", announcements: true }, { data: { order_updates: true } }]) {
      assert.throws(() => parseNotificationPreferences(bad));
    }
  });

  it("screen: saved on the server, no phone-only switches left", () => {
    const src = read("app/settings/notifications.tsx");
    assert.match(src, /getNotificationPreferences\(\)/);
    assert.match(src, /setNotificationPreference\(topic, next\)/);
    assert.doesNotMatch(src, /AsyncStorage\.setItem/);
    assert.doesNotMatch(src, /Quiz Reminders|Learning Streak|Progress Reports/);
    // failed save puts the switch back; failed load shows a retry
    assert.match(src, /setPrefs\(before\)/);
    assert.match(src, /<LoadErrorNotice/);
    // says plainly that in-app notifications stay
    assert.match(src, /You'll still see it on the Notifications page/);
  });
});
