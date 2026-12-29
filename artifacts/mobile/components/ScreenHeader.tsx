import React from "react";
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useCart } from "@/context/CartContext";
import { useColors } from "@/hooks/useColors";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const tap = () => {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
};

/** Space above the header: the status bar on phones, a small gap on web. */
export function useHeaderTopPad() {
  const insets = useSafeAreaInsets();
  return Platform.OS === "web" ? 16 : insets.top;
}

/**
 * Round outlined icon button used in headers (back, share, cart…).
 * `badge` shows a small orange count on the top right.
 */
export function HeaderIconButton({
  icon,
  onPress,
  accessibilityLabel,
  badge,
}: {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  badge?: number;
}) {
  const c = useColors();
  const badgeText = badge && badge > 0 ? (badge > 99 ? "99+" : String(badge)) : null;
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={badgeText ? `${accessibilityLabel}, ${badgeText}` : accessibilityLabel}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconButton,
        { borderColor: c.outline, backgroundColor: pressed ? c.cloud : c.card },
      ]}
    >
      <Ionicons name={icon} size={20} color={c.foreground} />
      {badgeText && (
        <View style={[styles.badge, { backgroundColor: c.orange, borderColor: c.background }]}>
          <Text style={[styles.badgeText, { color: c.onOrange }]}>{badgeText}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Cart button with the item count; opens the cart. */
export function HeaderCartButton() {
  const { items } = useCart();
  const count = items.reduce((sum, i) => sum + i.quantity, 0);
  return (
    <HeaderIconButton
      icon="cart-outline"
      onPress={() => router.push("/cart")}
      accessibilityLabel="Cart"
      badge={count}
    />
  );
}

/** Goes back, or to Home when there is nothing to go back to (e.g. opened from a link). */
export function goBackOrHome() {
  if (router.canGoBack()) router.back();
  else router.replace("/(tabs)");
}

/**
 * Shared screen header in the website style.
 *
 * - `variant="compact"` (default): one row with back button, title and actions.
 *   For inner screens (Cart, Orders, Settings…).
 * - `variant="large"`: actions row on top, then a big title and optional subtitle.
 *   For tab screens (Kits, Courses, Me…); usually `back={false}`.
 *
 * `cart` adds the cart button; `right` adds any other buttons before it.
 */
export function ScreenHeader({
  title,
  subtitle,
  variant = "compact",
  back = true,
  onBack,
  right,
  cart = false,
  border,
  style,
}: {
  title: string;
  subtitle?: string;
  variant?: "compact" | "large";
  back?: boolean;
  onBack?: () => void;
  right?: React.ReactNode;
  cart?: boolean;
  /** Line under the header. Default: on for compact, off for large. */
  border?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const topPad = useHeaderTopPad();
  const showBorder = border ?? variant === "compact";

  const backButton = back ? (
    <HeaderIconButton
      icon="arrow-back"
      onPress={onBack ?? goBackOrHome}
      accessibilityLabel="Go back"
    />
  ) : null;

  const actions =
    right || cart ? (
      <View style={styles.actions}>
        {right}
        {cart && <HeaderCartButton />}
      </View>
    ) : null;

  if (variant === "large") {
    return (
      <View
        style={[
          styles.large,
          { paddingTop: topPad + 8, backgroundColor: c.background },
          showBorder && { borderBottomWidth: 1, borderBottomColor: c.line },
          style,
        ]}
      >
        {(backButton || actions) && (
          <View style={styles.largeTopRow}>
            {backButton ?? <View />}
            {actions}
          </View>
        )}
        <View style={styles.largeTitleRow}>
          <Text
            style={[styles.largeTitle, { color: c.foreground }]}
            accessibilityRole="header"
            numberOfLines={2}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: c.slate }]}>{subtitle}</Text>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.compact,
        { paddingTop: topPad + 8, backgroundColor: c.background },
        showBorder && { borderBottomWidth: 1, borderBottomColor: c.line },
        style,
      ]}
    >
      {backButton}
      <View style={styles.compactTitleWrap}>
        <Text
          style={[styles.compactTitle, { color: c.foreground }]}
          accessibilityRole="header"
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.compactSubtitle, { color: c.slate }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  compact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  compactTitleWrap: { flex: 1, minWidth: 0 },
  compactTitle: { fontSize: 20, lineHeight: 26, fontFamily: "Fredoka_700Bold" },
  compactSubtitle: { fontSize: 13, lineHeight: 18, fontFamily: "Inter_400Regular" },
  large: { paddingHorizontal: 20, paddingBottom: 12, gap: 12 },
  largeTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  largeTitleRow: { gap: 4 },
  largeTitle: { fontSize: 30, lineHeight: 36, fontFamily: "Fredoka_700Bold" },
  subtitle: { fontSize: 15, lineHeight: 22, fontFamily: "Inter_400Regular" },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 10, lineHeight: 12, fontFamily: "Inter_600SemiBold" },
});