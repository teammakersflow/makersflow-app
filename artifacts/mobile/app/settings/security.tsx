import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { ScreenHeader } from "@/components/ScreenHeader";

export default function SecurityScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, resetPassword } = useAuth() as any;

  const [sending, setSending] = useState(false);

  // ── Change Password ───────────────────────────────────────────────────────
  async function handleChangePassword() {
    if (!user?.email) {
      Alert.alert("Error", "Could not find your email address.");
      return;
    }
    Alert.alert(
      "Change Password",
      `We will send a password reset link to:\n\n${user.email}\n\nCheck your inbox after confirming.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Send Reset Link",
          onPress: async () => {
            setSending(true);
            try {
              const result = await resetPassword(user.email!);
              if (result.success) {
                Alert.alert(
                  "Email Sent",
                  `Password reset link sent to ${user.email}. Check your inbox (and spam folder).`
                );
              } else {
                Alert.alert("Error", result.error || "Failed to send reset email. Please try again.");
              }
            } catch (e: any) {
              Alert.alert("Error", e.message || "Something went wrong.");
            } finally {
              setSending(false);
            }
          },
        },
      ]
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Security" />

      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Change Password */}
        <Pressable
          style={({ pressed }) => [
            styles.changePasswordBtn,
            { backgroundColor: pressed ? colors.cloud : colors.card, borderColor: colors.outline, opacity: sending ? 0.6 : 1 },
          ]}
          onPress={handleChangePassword}
          disabled={sending}
          accessibilityRole="button"
          accessibilityLabel="Change password. Sends a reset link to your email"
          accessibilityState={{ disabled: sending, busy: sending }}
        >
          <View style={[styles.iconBox, { backgroundColor: colors.mint }]}>
            {sending ? (
              <ActivityIndicator size="small" color={colors.mintInk} />
            ) : (
              <Ionicons name="key-outline" size={18} color={colors.mintInk} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.changePasswordText, { color: colors.foreground }]}>Change Password</Text>
            <Text style={[styles.changePasswordSub, { color: colors.slate }]}>
              {sending ? "Sending reset link…" : user?.email ? `Reset link goes to ${user.email}` : "We'll email you a reset link"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.slate} />
        </Pressable>

        {/* Info box */}
        <View style={[styles.infoBox, { backgroundColor: colors.ice, borderColor: colors.line }]}>
          <Ionicons name="information-circle-outline" size={18} color={colors.iceInk} />
          <Text style={[styles.infoText, { color: colors.iceInk }]}>
            To change your password, we'll email you a secure reset link. The link expires after a short time for your security.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  changePasswordBtn: {
    flexDirection: "row", alignItems: "center", gap: 14,
    padding: 16, borderRadius: 18, borderWidth: 2,
  },
  iconBox: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  changePasswordText: { fontSize: 16, fontFamily: "Fredoka_600SemiBold" },
  changePasswordSub: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 1 },
  infoBox: {
    flexDirection: "row", gap: 10, padding: 14,
    borderRadius: 14, borderWidth: 1.5,
  },
  infoText: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 19 },
});
