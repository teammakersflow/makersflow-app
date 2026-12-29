import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { MFButton, type Tint } from "@/components/mf";
import { useColors } from "@/hooks/useColors";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/**
 * Shown when a list has nothing in it yet (empty cart, no orders, nothing saved).
 * An invitation, not an apology: a title that names the space, one line on what
 * goes there, and an optional button to go and fill it.
 *
 * Use <LoadErrorNotice variant="card"> instead when loading failed: an empty
 * list and a failed load must never look the same.
 */
export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  tint = "ice",
  style,
}: {
  icon: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Colour of the icon circle */
  tint?: Tint;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const tintBg = c[tint];
  const tintInk = c[`${tint}Ink` as const];

  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.iconCircle, { backgroundColor: tintBg, borderColor: c.outline }]}>
        <Ionicons name={icon} size={34} color={tintInk} />
      </View>
      <Text style={[styles.title, { color: c.foreground }]} accessibilityRole="header">
        {title}
      </Text>
      {message ? <Text style={[styles.message, { color: c.slate }]}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <MFButton title={actionLabel} onPress={onAction} style={styles.action} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    paddingHorizontal: 32,
    paddingVertical: 40,
  },
  iconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: "Fredoka_700Bold",
    textAlign: "center",
  },
  message: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    maxWidth: 320,
  },
  action: { marginTop: 22 },
});