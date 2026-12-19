import React, { useState } from "react";
import {
  ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from "react-native";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";

type Colors = ReturnType<typeof useColors>;
export type Tint = "mint" | "peach" | "butter" | "ice" | "blush" | "sprout";

const tap = () => {
  if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

/** Solid offset shadow drawn as a shape behind the content (same on Android and iOS). */
function OffsetShadow({ radius, offset, color }: { radius: number; offset: number; color: string }) {
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: offset, left: offset, right: -offset, bottom: -offset, borderRadius: radius, backgroundColor: color }}
    />
  );
}

/** Sticker card: 2px outline, 20px corners, solid 4px offset shadow. */
export function Sticker({
  children, style, contentStyle, onPress, radius = 20, offset = 4, accessibilityLabel, fill,
}: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle>;
  onPress?: () => void; radius?: number; offset?: number; accessibilityLabel?: string;
  /** Grow to the height the row gives it, so cards in one row line up. */
  fill?: boolean;
}) {
  const c = useColors();
  // Room for the shadow. A side-specific margin beats marginHorizontal /
  // marginVertical / margin in React Native, so a plain `marginRight: offset`
  // here wiped out a caller's `marginHorizontal: 20` on the right: those cards
  // sat 4px from the screen edge. Add the shadow to the caller's spacing
  // instead. A caller's own marginRight / marginBottom is kept as given.
  const flat = StyleSheet.flatten(style) ?? {};
  const num = (v: unknown) => (typeof v === "number" ? v : 0);
  const room = {
    marginRight: flat.marginRight ?? num(flat.marginHorizontal ?? flat.margin) + offset,
    marginBottom: flat.marginBottom ?? num(flat.marginVertical ?? flat.margin) + offset,
  };
  const body = (pressed: boolean) => (
    <View style={[style, room, fill && { flexGrow: 1 }]}>
      <OffsetShadow radius={radius} offset={offset} color={c.outline} />
      <View
        style={[
          { borderRadius: radius, borderWidth: 2, borderColor: c.outline, backgroundColor: c.card, overflow: "hidden" },
          pressed && { transform: [{ translateX: offset / 2 }, { translateY: offset / 2 }] },
          fill && { flexGrow: 1 },
          contentStyle,
        ]}
      >
        {children}
      </View>
    </View>
  );
  if (!onPress) return body(false);
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={fill ? { flexGrow: 1 } : undefined}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

type ButtonVariant = "primary" | "secondary" | "navy" | "ghost";

function buttonColors(c: Colors, v: ButtonVariant) {
  switch (v) {
    case "primary": return { bg: c.orange, fg: c.onOrange, border: c.outline };
    case "navy": return { bg: c.isDark ? c.turquoise : c.navy, fg: c.isDark ? c.navy : "#FFFFFF", border: c.outline };
    case "secondary": return { bg: c.card, fg: c.foreground, border: c.outline };
    default: return { bg: "transparent", fg: c.teal, border: "transparent" };
  }
}

/** Pill button. Sinks into its shadow when pressed. */
export function MFButton({
  title, onPress, variant = "primary", disabled, loading, icon, style, fullWidth, accessibilityLabel,
}: {
  title: string; onPress?: () => void; variant?: ButtonVariant; disabled?: boolean; loading?: boolean;
  icon?: React.ReactNode; style?: StyleProp<ViewStyle>; fullWidth?: boolean; accessibilityLabel?: string;
}) {
  const c = useColors();
  const off = disabled || loading;
  const col = off ? { bg: c.cloud, fg: c.slate, border: c.line } : buttonColors(c, variant);
  const shadow = variant !== "ghost" && !off;
  return (
    <Pressable
      onPress={() => { if (off) return; tap(); onPress?.(); }}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={[fullWidth && { alignSelf: "stretch" }, style]}
    >
      {({ pressed }) => (
        <View style={{ marginRight: shadow ? 3 : 0, marginBottom: shadow ? 3 : 0 }}>
          {shadow && !pressed && <OffsetShadow radius={999} offset={3} color={c.outline} />}
          <View
            style={[
              s.btn,
              { backgroundColor: col.bg, borderColor: col.border },
              shadow && pressed && { transform: [{ translateX: 3 }, { translateY: 3 }] },
            ]}
          >
            {loading ? <ActivityIndicator color={col.fg} /> : icon}
            <Text style={[s.btnText, { color: col.fg }]}>{loading ? "Please wait…" : title}</Text>
          </View>
        </View>
      )}
    </Pressable>
  );
}

/** Small tinted label. Never colour-only: always has words. */
export function Chip({ label, tint = "mint", style }: { label: string; tint?: Tint; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[s.chip, { backgroundColor: c[tint] }, style]}>
      <Text style={[s.chipText, { color: c[`${tint}Ink` as const] }]}>{label}</Text>
    </View>
  );
}

/** Selectable filter: outlined, filled when selected. */
export function FilterChip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  const c = useColors();
  const bg = selected ? (c.isDark ? c.turquoise : c.navy) : c.card;
  const fg = selected ? (c.isDark ? c.navy : "#FFFFFF") : c.foreground;
  return (
    <Pressable
      onPress={() => { tap(); onPress?.(); }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={[s.filter, { backgroundColor: bg, borderColor: c.outline }]}
    >
      <Text style={[s.filterText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Labelled input with mint focus ring, helper and error text. */
export function Field({
  label, error, helper, style, ...input
}: TextInputProps & { label: string; error?: string; helper?: string; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[{ gap: 6 }, style]}>
      <Text style={[s.label, { color: c.foreground }]}>{label}</Text>
      <View style={{ borderRadius: 16, padding: focused ? 3 : 0, backgroundColor: focused ? c.focusRing : "transparent", margin: focused ? -3 : 0 }}>
        <TextInput
          {...input}
          accessibilityLabel={label}
          placeholderTextColor={c.slate}
          onFocus={(e) => { setFocused(true); input.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); input.onBlur?.(e); }}
          style={[
            s.input,
            { backgroundColor: c.card, color: c.foreground, borderColor: error ? c.peachInk : focused ? c.foreground : c.line },
          ]}
        />
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={[s.helper, { color: c.peachInk, fontFamily: "Inter_600SemiBold" }]}>{error}</Text>
      ) : helper ? (
        <Text style={[s.helper, { color: c.slate }]}>{helper}</Text>
      ) : null}
    </View>
  );
}

/** Big number with a label. */
export function StatTile({ value, label, style }: { value: string; label: string; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[s.stat, { backgroundColor: c.card, borderColor: c.line }, style]}>
      <Text style={[s.statValue, { color: c.foreground }]}>{value}</Text>
      <Text style={[s.statLabel, { color: c.slate }]}>{label}</Text>
    </View>
  );
}

/** Small uppercase heading above a section title. */
export function Overline({ children }: { children: string }) {
  const c = useColors();
  return <Text style={[s.overline, { color: c.teal }]}>{children.toUpperCase()}</Text>;
}

const s = StyleSheet.create({
  btn: { minHeight: 48, borderRadius: 999, borderWidth: 2, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  btnText: { fontFamily: "Fredoka_600SemiBold", fontSize: 16 },
  chip: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontFamily: "Inter_600SemiBold", fontSize: 12 },
  filter: { minHeight: 44, borderRadius: 999, borderWidth: 2, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  filterText: { fontFamily: "Fredoka_600SemiBold", fontSize: 14 },
  label: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 2, paddingHorizontal: 16, paddingVertical: 12, fontFamily: "Inter_400Regular", fontSize: 16 },
  helper: { fontFamily: "Inter_400Regular", fontSize: 13 },
  stat: { borderRadius: 20, borderWidth: 2, padding: 16, gap: 2 },
  statValue: { fontFamily: "Fredoka_700Bold", fontSize: 28 },
  statLabel: { fontFamily: "Inter_400Regular", fontSize: 13 },
  overline: { fontFamily: "Fredoka_600SemiBold", fontSize: 13, letterSpacing: 1 },
});
