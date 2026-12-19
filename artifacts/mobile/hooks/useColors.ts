import { useColorScheme } from "react-native";

import colors from "@/constants/colors";
import { useThemePreference } from "@/hooks/useThemePreference";

/**
 * Returns the colours for the active theme.
 * Follows the saved theme choice (System / Light / Dark); System uses the phone setting.
 */
export function useColors() {
  const system = useColorScheme();
  const [pref] = useThemePreference();
  const scheme = pref === "system" ? system : pref;
  const palette = scheme === "dark" ? colors.dark : colors.light;
  return { ...palette, radius: colors.radius, isDark: scheme === "dark" };
}
