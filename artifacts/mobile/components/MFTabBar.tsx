import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** The five tabs in the bar, in order. Other tab routes (progress, news) stay hidden. */
export const MF_TABS: {
  route: string;
  label: string;
  icon: IconName;
  iconActive: IconName;
}[] = [
  { route: "index", label: "Home", icon: "home-outline", iconActive: "home" },
  { route: "courses", label: "Courses", icon: "compass-outline", iconActive: "compass" },
  { route: "search", label: "Search", icon: "search-outline", iconActive: "search" },
  { route: "store", label: "Kits", icon: "bag-handle-outline", iconActive: "bag-handle" },
  { route: "profile", label: "Me", icon: "person-outline", iconActive: "person" },
];

export const MF_TAB_BAR_HEIGHT = 68;

/** Space between the bottom of the screen and the bar (matches the old tab bar's safe floor). */
export function useTabBarBottom() {
  const insets = useSafeAreaInsets();
  if (Platform.OS === "web") return 12;
  // FIX: Android phones can report insets.bottom = 0 with a system bar showing.
  return Platform.OS === "ios" ? Math.max(insets.bottom, 16) : Math.max(insets.bottom + 4, 16);
}

/**
 * The website's phone bar: a floating navy pill with five tabs. The active tab
 * gets a turquoise pill with navy text.
 *
 * `badges` and `dots` are keyed by route name (e.g. the cart count on "store").
 */
export function MFTabBar({
  state,
  descriptors,
  navigation,
  badges = {},
  dots = {},
}: BottomTabBarProps & {
  badges?: Record<string, number | undefined>;
  dots?: Record<string, boolean | undefined>;
}) {
  const colors = useColors();
  const bottom = useTabBarBottom();

  return (
    <View
      style={[
        styles.bar,
        {
          bottom,
          backgroundColor: colors.navy,
          borderColor: colors.isDark ? colors.line : colors.navy,
        },
      ]}
      accessibilityRole="tablist"
    >
      {MF_TABS.map((tab) => {
        const index = state.routes.findIndex((r) => r.name === tab.route);
        if (index < 0) return null;
        const route = state.routes[index];
        const focused = state.index === index;
        const { options } = descriptors[route.key];
        const badge = badges[tab.route];
        const badgeText = badge && badge > 0 ? (badge > 99 ? "99+" : String(badge)) : null;
        const dot = dots[tab.route];
        const tint = focused ? colors.navy : "rgba(255,255,255,0.85)";

        const onPress = () => {
          const event = navigation.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (Platform.OS !== "web") {
            Haptics.selectionAsync().catch(() => {});
          }
          if (!focused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        };

        const onLongPress = () => {
          navigation.emit({ type: "tabLongPress", target: route.key });
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? tab.label}
            testID={options.tabBarButtonTestID}
            style={({ pressed }) => [
              styles.item,
              focused && { backgroundColor: colors.turquoise },
              pressed && !focused && styles.itemPressed,
            ]}
          >
            <View>
              <Ionicons name={focused ? tab.iconActive : tab.icon} size={21} color={tint} />
              {badgeText && (
                <View
                  style={[styles.badge, { backgroundColor: colors.orange, borderColor: colors.navy }]}
                >
                  <Text style={[styles.badgeText, { color: colors.navy }]}>{badgeText}</Text>
                </View>
              )}
              {!badgeText && dot && (
                <View
                  style={[styles.dot, { backgroundColor: colors.orange, borderColor: colors.navy }]}
                />
              )}
            </View>
            <Text style={[styles.label, { color: tint }]} numberOfLines={1}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 12,
    right: 12,
    height: MF_TAB_BAR_HEIGHT,
    flexDirection: "row",
    gap: 2,
    padding: 6,
    borderRadius: 22,
    borderWidth: 2,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
    zIndex: 999,
  },
  item: {
    flex: 1,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  itemPressed: {
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: "Inter_600SemiBold",
  },
  badge: {
    position: "absolute",
    top: -7,
    right: -12,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontFamily: "Inter_600SemiBold",
  },
  dot: {
    position: "absolute",
    top: -2,
    right: -3,
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
  },
});