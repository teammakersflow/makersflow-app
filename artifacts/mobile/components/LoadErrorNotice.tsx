import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { MFButton } from "@/components/mf";
import { useColors } from "@/hooks/useColors";

/**
 * Shown when data could not be loaded (offline, timeout, API error).
 * - "card": nothing could be shown (replaces a misleading empty state).
 * - "banner": saved data is still shown above/below it.
 * "Try again" reloads the relevant data.
 *
 * Redesign: website style. The card has a peach icon circle and an orange
 * "Try again" button; the banner is a butter-tinted strip with a small
 * outlined "Try again" pill.
 */
export function LoadErrorNotice({
  message,
  onRetry,
  variant = "banner",
  retrying = false,
}: {
  message: string;
  onRetry: () => void;
  variant?: "banner" | "card";
  retrying?: boolean;
}) {
  const c = useColors();

  if (variant === "card") {
    return (
      <View
        accessibilityRole="alert"
        style={[styles.card, { backgroundColor: c.card, borderColor: c.line }]}
      >
        <View style={[styles.cardIcon, { backgroundColor: c.peach, borderColor: c.outline }]}>
          <Ionicons name="cloud-offline-outline" size={28} color={c.peachInk} />
        </View>
        <Text style={[styles.cardTitle, { color: c.foreground }]}>Couldn't load this</Text>
        <Text style={[styles.cardText, { color: c.slate }]}>{message}</Text>
        <MFButton
          title="Try again"
          onPress={onRetry}
          loading={retrying}
          accessibilityLabel="Try again"
        />
      </View>
    );
  }

  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: c.butter, borderColor: c.outline }]}
    >
      <Ionicons name="cloud-offline-outline" size={18} color={c.butterInk} />
      <Text style={[styles.bannerText, { color: c.butterInk }]}>{message}</Text>
      <Pressable
        onPress={onRetry}
        disabled={retrying}
        accessibilityRole="button"
        accessibilityLabel="Try again"
        accessibilityState={{ busy: retrying }}
        hitSlop={8}
        style={({ pressed }) => [
          styles.retry,
          { borderColor: c.outline, backgroundColor: pressed ? c.cloud : c.card },
        ]}
      >
        {retrying ? (
          <ActivityIndicator size="small" color={c.foreground} />
        ) : (
          <Text style={[styles.retryText, { color: c.foreground }]}>Try again</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 2,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 18, fontFamily: "Inter_500Medium" },
  retry: {
    borderWidth: 2,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    minWidth: 84,
    alignItems: "center",
  },
  retryText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  card: {
    alignItems: "center",
    borderWidth: 2,
    borderRadius: 20,
    padding: 24,
  },
  cardIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  cardTitle: { fontSize: 18, lineHeight: 24, fontFamily: "Fredoka_700Bold", marginBottom: 6 },
  cardText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    fontFamily: "Inter_400Regular",
    marginBottom: 18,
  },
});