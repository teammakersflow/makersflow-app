import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { useColors } from "@/hooks/useColors";
import { ScreenHeader } from "@/components/ScreenHeader";
import type { Tint } from "@/components/mf";

const SETTINGS: { icon: string; label: string; sub: string; route: string; tint: Tint }[] = [
  {
    icon: "lock-closed-outline",
    label: "Security",
    sub: "Password & account security",
    route: "/settings/security",
    tint: "mint",
  },
  {
    icon: "shield-checkmark-outline",
    label: "Login Activity",
    sub: "View recent logins & suspicious access",
    route: "/settings/security-log",
    tint: "ice",
  },
  {
    icon: "notifications-outline",
    label: "Notifications",
    sub: "Manage your alerts",
    route: "/settings/notifications",
    tint: "butter",
  },
  // The Feedback screen existed but nothing opened it.
  {
    icon: "chatbubble-ellipses-outline",
    label: "Send Feedback",
    sub: "Rate the app and tell us what to improve",
    route: "/settings/feedback",
    tint: "blush",
  },
];

export default function SettingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  // The version line said "v1.0.0" whatever the real version was.
  const appVersion = Constants.expoConfig?.version;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Settings" />

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.menuCard, { backgroundColor: colors.card, borderColor: colors.outline }]}>
          {SETTINGS.map((item, idx) => (
            <React.Fragment key={item.label}>
              <Pressable
                style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: colors.cloud }]}
                onPress={() => router.push(item.route as any)}
                accessibilityRole="button"
                accessibilityLabel={`${item.label}. ${item.sub}`}
              >
                <View style={[styles.iconBox, { backgroundColor: colors[item.tint] }]}>
                  <Ionicons name={item.icon as any} size={18} color={colors[`${item.tint}Ink` as const]} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuLabel, { color: colors.foreground }]}>{item.label}</Text>
                  <Text style={[styles.menuSub, { color: colors.slate }]}>{item.sub}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.slate} />
              </Pressable>
              {idx < SETTINGS.length - 1 && (
                <View style={[styles.divider, { backgroundColor: colors.line }]} />
              )}
            </React.Fragment>
          ))}
        </View>

        <Text style={[styles.note, { color: colors.slate }]}>
          Looking for the app theme? It's under Profile → Appearance.
        </Text>

        {appVersion ? (
          <Text style={[styles.version, { color: colors.slate }]}>MakersFlow v{appVersion}</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  menuCard: { borderRadius: 18, borderWidth: 2, overflow: "hidden", marginBottom: 16 },
  menuItem: { flexDirection: "row", alignItems: "center", padding: 16, gap: 14 },
  iconBox: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  menuLabel: { fontSize: 16, fontFamily: "Fredoka_600SemiBold" },
  menuSub: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 1 },
  divider: { height: 1, marginLeft: 70 },
  note: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", marginBottom: 12, lineHeight: 19 },
  version: { textAlign: "center", fontSize: 12, fontFamily: "Inter_500Medium" },
});
