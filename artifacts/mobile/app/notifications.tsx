import { AppState } from "react-native";
import { useEffect } from "react";
import { safeInAppLink } from "@/lib/notificationRouting";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  ToastAndroid,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import type { Tint } from "@/components/mf";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { notificationService } from "@/services/notificationService";
import { announcementService } from "@/services/announcementService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { cacheManager } from "@/services/cacheManager";

export const ANNOUNCEMENTS_LAST_SEEN_KEY = "announcements_last_seen";

type AppNotification = {
  id: string;
  title: string;
  body: string | null;
  type: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
  isAnnouncement?: boolean;
};

const TYPE_ICON: Record<string, string> = {
  course: "book",
  order: "cart",
  offer: "pricetag",
  system: "information-circle",
  announcement: "megaphone",
  info: "information-circle",
  warning: "warning",
  success: "checkmark-circle",
};

// Redesign: type colours from the theme tints (work in light and dark).
const TYPE_TINT: Record<string, Tint> = {
  course: "ice",
  order: "butter",
  offer: "blush",
  system: "mint",
  announcement: "mint",
  info: "mint",
  warning: "peach",
  success: "sprout",
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export default function NotificationsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [isOfflineCached, setIsOfflineCached] = useState(false);
  // A failed load must not look like "No notifications yet".
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    const cacheKey = `cached_notifications_${user.id}`;
    const CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 7 days

    try {
      const lastSeen = await AsyncStorage.getItem(ANNOUNCEMENTS_LAST_SEEN_KEY);

      // Each source may fail on its own. Before, a failure became an empty
      // list: the screen said "No notifications yet" and that empty list was
      // written over the offline copy.
      let failedSources = 0;
      const [personal, broadcast] = await Promise.all([
        notificationService.getMyNotifications().catch(() => { failedSources++; return []; }),
        announcementService.getActiveAnnouncements().catch(() => { failedSources++; return []; }),
      ]);
      // Nothing loaded and something failed (offline, server down): use the
      // offline copy below instead of showing an empty list.
      if (failedSources > 0 && (personal ?? []).length === 0 && (broadcast ?? []).length === 0) {
        throw new Error("Notifications could not be loaded");
      }

      const personalItems: AppNotification[] = (personal ?? []).map((p: any) => ({
        id: String(p.id),
        title: p.title,
        body: p.body ?? p.message ?? null,
        type: p.type ?? "system",
        link: p.link_url ?? p.link ?? p.action_url ?? null,
        is_read: Boolean(p.is_read),
        created_at: p.created_at,
        isAnnouncement: false,
      }));

      const broadcastItems: AppNotification[] = (broadcast ?? []).map((a: any) => ({
        id: `ann-${a.id}`,
        title: a.title,
        body: a.message ?? a.content ?? null,
        type: a.type ?? "announcement",
        link: a.link_url ?? null,
        created_at: a.created_at,
        isAnnouncement: true,
        is_read: lastSeen ? new Date(a.created_at) <= new Date(lastSeen) : false,
      }));

      const merged = [...personalItems, ...broadcastItems].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
      setItems(merged);
      setIsOfflineCached(false);
      setLoadError(failedSources > 0);

      // Only a complete load replaces the offline copy and the "last seen" time.
      if (failedSources === 0) {
        await cacheManager.write(cacheKey, merged);
        await AsyncStorage.setItem(ANNOUNCEMENTS_LAST_SEEN_KEY, new Date().toISOString());
      }
    } catch (e) {
      if (__DEV__) console.error("[Notifications] load failed, checking offline cache:", e);
      const cached = await cacheManager.read<AppNotification[]>(cacheKey, CACHE_TTL);
      if (cached && cached.length > 0) {
        setItems(cached);
        setIsOfflineCached(true);
        setLoadError(false);
      } else {
        setLoadError(true);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // ── Refresh when the app comes back to the front ──
  // Live updates used Supabase, which doesn't run on our server. The list
  // already reloads each time this screen opens; this also reloads it when
  // the user returns to the app while on this screen.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });
    return () => sub.remove();
  }, [load]);

  async function markRead(n: AppNotification) {
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    if (!n.isAnnouncement) {
      try {
        await notificationService.markAsRead(n.id);
      } catch (err) {
        console.error('[Notifications] markAsRead error:', err);
      }
    }
  }

  async function markAllRead() {
    if (!user?.id) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await notificationService.markAllAsRead();
    } catch (err) {
      console.error('[Notifications] markAllAsRead error:', err);
    }
  }

  async function handlePress(n: AppNotification) {
    if (!n.is_read) await markRead(n);
    // L-18: notification links come from the server; route only to known in-app paths.
    const link = safeInAppLink(n.link);
    if (link) {
      try {
        router.push(link as any);
      } catch {
        // invalid link
      }
    }
  }

  const showToast = (message: string) => {
    if (Platform.OS === "android") {
      ToastAndroid.show(message, ToastAndroid.SHORT);
    } else {
      Alert.alert("", message);
    }
  };

  async function handleDelete(n: AppNotification) {
    if (!user?.id) return;

    const previousItems = [...items];

    // Optimistic Update
    setItems((prev) => prev.filter((x) => x.id !== n.id));

    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e) {
      // Ignore haptics error on web/simulator
    }

    if (!n.isAnnouncement) {
      try {
        await notificationService.deleteNotification(n.id);
      } catch (error) {
        setItems(previousItems);
        showToast("Failed to delete notification");
        if (__DEV__) console.error("[Notifications] delete failed:", error);
      }
    }
  }

  const unreadCount = items.filter((n) => !n.is_read).length;
  const removeColor = colors.isDark ? colors.orange : colors.destructive;
  const retry = () => {
    setRefreshing(true);
    load();
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Notifications"
        onBack={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
        right={
          unreadCount > 0 ? (
            <Pressable
              onPress={markAllRead}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Mark all ${unreadCount} as read`}
              style={({ pressed }) => [styles.markAllBtn, { borderColor: colors.outline, backgroundColor: pressed ? colors.cloud : colors.card }]}
            >
              <Ionicons name="checkmark-done" size={15} color={colors.foreground} />
              <Text style={[styles.markAll, { color: colors.foreground }]}>Mark all read</Text>
            </Pressable>
          ) : undefined
        }
      />

      {isOfflineCached && (
        <View style={[styles.offlineBar, { backgroundColor: colors.butter, borderBottomColor: colors.line }]}>
          <Ionicons name="cloud-offline-outline" size={16} color={colors.butterInk} />
          <Text style={{ color: colors.butterInk, fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1 }}>
            You're offline. Showing saved notifications.
          </Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.teal} size="large" />
        </View>
      ) : items.length === 0 ? (
        loadError ? (
          <View style={{ padding: 16 }}>
            <LoadErrorNotice
              variant="card"
              message="We couldn't load your notifications. Please try again."
              onRetry={retry}
              retrying={refreshing}
            />
          </View>
        ) : (
          <EmptyState
            icon="notifications-off-outline"
            title="No notifications yet"
            message="Course updates, offers and order updates will appear here."
            style={styles.center}
          />
        )
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
          ListHeaderComponent={
            loadError ? (
              <View style={{ marginBottom: 12 }}>
                <LoadErrorNotice
                  message="Some notifications couldn't load."
                  onRetry={retry}
                  retrying={refreshing}
                />
              </View>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={retry}
              colors={[colors.teal]}
              tintColor={colors.teal}
            />
          }
          renderItem={({ item }) => {
            const tint = TYPE_TINT[item.type ?? "system"] ?? "ice";
            return (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: item.is_read ? colors.card : colors.mint,
                    borderColor: item.is_read ? colors.line : colors.outline,
                  },
                ]}
              >
                <Pressable
                  onPress={() => handlePress(item)}
                  style={{ flex: 1, flexDirection: "row", gap: 12 }}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.is_read ? "" : "Unread. "}${item.title}. ${timeAgo(item.created_at)}`}
                >
                  <View style={[styles.typeIcon, { backgroundColor: colors[tint], borderColor: item.is_read ? "transparent" : colors.outline }]}>
                    <Ionicons
                      name={(TYPE_ICON[item.type ?? "system"] ?? "notifications") as any}
                      size={16}
                      color={colors[`${tint}Ink` as const]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.cardTopRow}>
                      <Text
                        style={[
                          styles.cardTitle,
                          {
                            color: colors.foreground,
                            fontFamily: item.is_read ? "Inter_500Medium" : "Fredoka_600SemiBold",
                          },
                        ]}
                        numberOfLines={2}
                      >
                        {item.title}
                      </Text>
                      {!item.is_read && <View style={[styles.unreadDot, { backgroundColor: colors.orange }]} />}
                    </View>
                    {!!item.body && (
                      <Text style={[styles.cardBody, { color: colors.bodySlate }]} numberOfLines={3}>
                        {item.body}
                      </Text>
                    )}
                    <Text style={[styles.cardTime, { color: colors.slate }]}>
                      {item.isAnnouncement ? "Announcement · " : ""}{timeAgo(item.created_at)}
                    </Text>
                  </View>
                </Pressable>

                {/* Announcements are for everyone and can't be deleted on the
                    server (a local delete came back on the next load), so only
                    personal notifications get a delete button. */}
                {!item.isAnnouncement && (
                  <Pressable
                    onPress={() => handleDelete(item)}
                    style={({ pressed }) => [
                      styles.deleteBtn,
                      { borderColor: colors.line, backgroundColor: pressed ? colors.cloud : "transparent" },
                    ]}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete notification: ${item.title}`}
                  >
                    <Ionicons name="trash-outline" size={17} color={removeColor} />
                  </Pressable>
                )}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  markAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 2,
  },
  markAll: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  offlineBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: 1,
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 },
  card: {
    flexDirection: "row",
    gap: 10,
    borderWidth: 2,
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
  },
  typeIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTopRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { fontSize: 15, flex: 1 },
  unreadDot: { width: 9, height: 9, borderRadius: 5 },
  cardBody: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18, marginTop: 3 },
  cardTime: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 6 },
  deleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignSelf: "center",
    justifyContent: "center",
    alignItems: "center",
  },
});