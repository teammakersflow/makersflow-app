import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";

type BadgeVariant = "primary" | "success" | "warning" | "error" | "muted";

interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
}

/**
 * Small status label. Redesign: same look as the `Chip` in components/mf,
 * using the shared tints so it follows light and dark mode
 * (primary = ice, success = sprout, warning = butter, error = peach).
 */
export function Badge({ label, variant = "primary" }: BadgeProps) {
  const colors = useColors();

  const bgMap: Record<BadgeVariant, string> = {
    primary: colors.ice,
    success: colors.sprout,
    warning: colors.butter,
    error: colors.peach,
    muted: colors.cloud,
  };

  const colorMap: Record<BadgeVariant, string> = {
    primary: colors.iceInk,
    success: colors.sproutInk,
    warning: colors.butterInk,
    error: colors.peachInk,
    muted: colors.slate,
  };

  return (
    <View style={[styles.badge, { backgroundColor: bgMap[variant] }]}>
      <Text style={[styles.label, { color: colorMap[variant] }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  label: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
});