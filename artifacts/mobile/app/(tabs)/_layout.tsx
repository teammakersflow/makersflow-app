import { Tabs } from "expo-router";
import React from "react";
import { AppState } from "react-native";
import { useNetwork } from "@/context/NetworkContext";

/** M-30: fallback refresh for the unread badge, only while the app is in the foreground. */
const UNREAD_FALLBACK_POLL_MS = 5 * 60 * 1000;

import { MFTabBar } from "@/components/MFTabBar";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { notificationService } from "@/services/notificationService";
import { announcementService } from "@/services/announcementService";

function TabLayout() {
  const { items } = useCart();
  const cartCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const { user } = useAuth();
  const { addReconnectListener } = useNetwork();
  const [hasUnread, setHasUnread] = React.useState(false);

  React.useEffect(() => {
    const userId = user?.id;
    if (!userId) {
      setHasUnread(false);
      return;
    }

    async function checkNotifications() {
      try {
        const lastSeen = await AsyncStorage.getItem('announcements_last_seen');
        const [unreadCount, broadcast] = await Promise.all([
          notificationService.getUnreadCount().catch(() => 0),
          announcementService.getActiveAnnouncements().catch(() => []),
        ]);
        const unreadBroadcasts = broadcast.filter(
          (a: any) => !lastSeen || new Date(a.created_at) > new Date(lastSeen),
        ).length;
        setHasUnread(unreadCount + unreadBroadcasts > 0);
      } catch {
        setHasUnread(false);
      }
    }

    // M-30 (2026-11-10): event-driven refresh instead of a 15 s poll that ran
    // in the background and offline. Refresh on mount, when the app returns to
    // the foreground, after reconnecting, and when a notification arrives, with
    // a slow fallback only while the app is in the foreground.
    checkNotifications();
    let appActive = AppState.currentState === "active";
    const appSub = AppState.addEventListener("change", (s) => {
      const nowActive = s === "active";
      if (nowActive && !appActive) checkNotifications();
      appActive = nowActive;
    });
    const offReconnect = addReconnectListener(checkNotifications);
    let pushSub: { remove: () => void } | null = null;
    try {
      const Notifications = require("expo-notifications");
      pushSub = Notifications.addNotificationReceivedListener(() => checkNotifications());
    } catch {
      // expo-notifications not available (e.g. Expo Go / web)
    }
    const interval = setInterval(() => {
      if (appActive) checkNotifications();
    }, UNREAD_FALLBACK_POLL_MS);
    return () => {
      clearInterval(interval);
      appSub.remove();
      offReconnect();
      pushSub?.remove();
    };
  }, [user?.id, addReconnectListener]);

  // Redesign: the website's phone bar (components/MFTabBar). Home, Courses,
  // Search, Kits and Me are in the bar; Progress and News stay as routes but
  // are hidden. The bar floats above
  // the screens, which already leave ~100px of bottom padding for it.
  return (
    <Tabs
      // FIX: lazy=true — only the active tab mounts on startup.
      // Other tabs mount only when first visited → much faster cold start
      // and sign-in → home transition.
      screenOptions={{ lazy: true, headerShown: false }}
      tabBar={(props) => (
        <MFTabBar
          {...props}
          badges={{ store: cartCount }}
          dots={{ profile: hasUnread }}
        />
      )}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Home", tabBarAccessibilityLabel: "Home tab" }}
      />
      <Tabs.Screen
        name="courses"
        options={{ title: "Courses", tabBarAccessibilityLabel: "Courses tab" }}
      />
      <Tabs.Screen
        name="store"
        options={{
          title: "Kits",
          tabBarAccessibilityLabel:
            cartCount > 0 ? `Kits tab, ${cartCount} in cart` : "Kits tab",
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Me",
          tabBarAccessibilityLabel: hasUnread ? "Me tab, new notifications" : "Me tab",
        }}
      />
      <Tabs.Screen
        name="search"
        options={{ title: "Search", tabBarAccessibilityLabel: "Search tab" }}
      />
      {/* Routes kept, hidden from the bar */}
      <Tabs.Screen name="progress" options={{ href: null }} />
      <Tabs.Screen name="news" options={{ href: null }} />
    </Tabs>
  );
}

export default TabLayout;