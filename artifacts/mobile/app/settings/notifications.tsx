import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Switch, Text, View, Alert } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { registerForPushNotifications } from "@/lib/pushNotifications";
import { ScreenHeader } from "@/components/ScreenHeader";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import {
  LEGACY_LOCAL_PREFS_KEY,
  PUSH_TOPICS,
  type NotificationPreferences,
  type PushTopic,
} from "@/lib/notificationPreferences";
import {
  getNotificationPreferences,
  setNotificationPreference,
} from "@/services/notificationPreferencesService";

// Lazy-load: importing expo-notifications at the top crashes Expo Go (SDK 53+)
function getNotifications(): typeof import("expo-notifications") | null {
  if (Application.applicationId === "host.exp.Exponent" || Platform.OS === "web") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("expo-notifications");
  } catch {
    return null;
  }
}

export default function NotificationsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [pushEnabled, setPushEnabled] = useState(false);
  // Saved on the server, so the push functions can skip a switched-off topic.
  // Before, six switches were only saved on this phone and nothing read them.
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState<PushTopic | null>(null);

  useEffect(() => {
    loadPreferences();
    checkPermissionStatus();
  }, []);

  async function checkPermissionStatus() {
    if (Application.applicationId === 'host.exp.Exponent') {
      return;
    }
    try {
      const Notifications = getNotifications();
      if (!Notifications) return;
      const { status } = await Notifications.getPermissionsAsync() as any;
      setPushEnabled(status === "granted");
    } catch (e) {
      console.error("Failed to check notifications permission:", e);
    }
  }

  async function togglePushNotifications() {
    if (Application.applicationId === 'host.exp.Exponent') {
      Alert.alert(
        "Expo Go Constraint",
        "Push notifications cannot be configured inside Expo Go. Please use a development build to configure notifications.",
        [{ text: "OK" }]
      );
      return;
    }
    if (pushEnabled) {
      Alert.alert(
        "Disable Notifications",
        "To turn off notifications completely, please disable them in your device's system settings.",
        [{ text: "OK" }]
      );
    } else {
      try {
        const Notifications = getNotifications();
        if (!Notifications) return;
        const { status: currentStatus, canAskAgain } = await Notifications.getPermissionsAsync() as any;
        let finalStatus = currentStatus;
        if (finalStatus !== "granted" && canAskAgain) {
          const { status } = await Notifications.requestPermissionsAsync({
            ios: {
              allowAlert: true,
              allowBadge: true,
              allowSound: true,
            },
          }) as any;
          finalStatus = status;
        }

        if (finalStatus === "granted") {
          setPushEnabled(true);
          if (user?.id) {
            await registerForPushNotifications(user.id);
          }
          Alert.alert("Enabled", "Push notifications are now enabled!");
        } else {
          Alert.alert(
            "Permission Required",
            "Notifications are disabled. Please enable them in your device settings to receive push notifications.",
            [{ text: "OK" }]
          );
        }
      } catch (e) {
        console.error("Error requesting notifications permission:", e);
      }
    }
  }

  async function loadPreferences() {
    setLoading(true);
    try {
      setPrefs(await getNotificationPreferences());
      setLoadError(false);
      // The old phone-only switches did nothing; drop what they saved.
      AsyncStorage.removeItem(LEGACY_LOCAL_PREFS_KEY).catch(() => {});
    } catch (error) {
      console.error("Failed to load notification preferences:", error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  async function toggle(topic: PushTopic) {
    if (!prefs || saving) return;
    const next = !prefs[topic];
    const before = prefs;
    setPrefs({ ...prefs, [topic]: next }); // show the change straight away
    setSaving(topic);
    try {
      setPrefs(await setNotificationPreference(topic, next));
    } catch (error) {
      console.error("Failed to save notification preference:", error);
      setPrefs(before); // put the switch back: nothing was saved
      Alert.alert("Save failed", "Your choice couldn't be saved. Check your connection and try again.");
    } finally {
      setSaving(null);
    }
  }

  const switchProps = {
    trackColor: { true: colors.isDark ? colors.turquoise : colors.teal, false: colors.line },
    thumbColor: "#FFFFFF",
    ios_backgroundColor: colors.line,
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Notifications" />

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.outline, marginBottom: 20 }]}>
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: pushEnabled ? colors.mint : colors.cloud }]}>
              <Ionicons
                name={pushEnabled ? "notifications" : "notifications-off-outline"}
                size={18}
                color={pushEnabled ? colors.mintInk : colors.slate}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowLabel, { color: colors.foreground }]}>Push Notifications</Text>
              <Text style={[styles.rowSub, { color: colors.slate }]}>
                {pushEnabled ? "On for this phone" : "Off. Turn on to get alerts on this phone"}
              </Text>
            </View>
            <Switch
              value={pushEnabled}
              onValueChange={togglePushNotifications}
              {...switchProps}
              disabled={loading}
              accessibilityLabel="Push notifications"
            />
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.slate }]} accessibilityRole="header">Push alerts</Text>
        {loading ? (
          <View style={[styles.card, styles.loadingCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <ActivityIndicator color={colors.teal} />
          </View>
        ) : loadError || !prefs ? (
          <LoadErrorNotice
            variant="card"
            message="We couldn't load your alert settings. Please try again."
            onRetry={loadPreferences}
          />
        ) : (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.outline }]}>
            {PUSH_TOPICS.map((item, idx) => (
              <React.Fragment key={item.key}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowLabel, { color: colors.foreground }]}>{item.label}</Text>
                    <Text style={[styles.rowSub, { color: colors.slate }]}>{item.sub}</Text>
                  </View>
                  <Switch
                    value={prefs[item.key]}
                    onValueChange={() => toggle(item.key)}
                    {...switchProps}
                    disabled={saving !== null}
                    accessibilityLabel={`${item.label} push alerts`}
                  />
                </View>
                {idx < PUSH_TOPICS.length - 1 && (
                  <View style={[styles.divider, { backgroundColor: colors.line }]} />
                )}
              </React.Fragment>
            ))}
          </View>
        )}

        <Text style={[styles.footnote, { color: colors.slate }]}>
          Turning a topic off only stops the alert on your phone. You'll still see it on the Notifications page.
          {!pushEnabled ? " Push notifications are off on this phone, so no alerts arrive until you turn them on above." : ""}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  card: { borderRadius: 18, borderWidth: 2, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", padding: 16, gap: 14 },
  iconBox: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  rowLabel: { fontSize: 16, fontFamily: "Fredoka_600SemiBold" },
  rowSub: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 1 },
  sectionTitle: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 },
  divider: { height: 1, marginLeft: 16 },
  loadingCard: { padding: 24, alignItems: "center" },
  footnote: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 18, marginTop: 12, paddingHorizontal: 4 },
});
