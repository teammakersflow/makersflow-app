import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { useNetwork } from "@/context/NetworkContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { MFButton } from "@/components/mf";
import { getAvatarSource } from "@/constants/avatars";
import { AvatarPickerModal } from "@/components/AvatarPickerModal";

export default function EditProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, updateUser } = useAuth();
  const { isInternetReachable } = useNetwork();

  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [grade, setGrade] = useState(user?.grade ?? "");
  const [school, setSchool] = useState(user?.school ?? "");
  const [avatarUri, setAvatarUri] = useState(user?.avatar ?? "");
  const [pickerModalVisible, setPickerModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  async function handleSave() {
    if (!user?.id) return;

    if (isInternetReachable !== true) {
      Alert.alert(
        "You're Offline",
        "You're offline — profile changes cannot be saved right now. Please reconnect to the internet and try again.",
        [{ text: "OK" }]
      );
      return;
    }

    setLoading(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const result = await updateUser({
      name,
      phone: phone.trim() || undefined,
      grade,
      school,
      avatar: avatarUri,
    });
    setLoading(false);

    if (result.success) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace("/(tabs)/profile");
      }
    } else {
      Alert.alert(
        "Save Failed",
        result.error?.toLowerCase().includes("network") || result.error?.toLowerCase().includes("fetch")
          ? "Your changes weren't saved. Check your connection and try again."
          : (result.error || "Failed to update profile.")
      );
    }
  }

  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const avatarSource = getAvatarSource(avatarUri);
  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/profile");
    }
  };
  const removeColor = colors.isDark ? colors.orange : colors.destructive;

  const fieldBox = (key: string) => [
    styles.inputWrapper,
    {
      backgroundColor: colors.card,
      borderColor: focusedField === key ? colors.foreground : colors.line,
    },
  ];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Edit profile" onBack={goBack} />

        <ScrollView
          contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Avatar */}
          <View style={[styles.avatarSection, { backgroundColor: colors.mint, borderColor: colors.outline }]}>
            <Pressable
              onPress={() => setPickerModalVisible(true)}
              style={styles.avatarPressable}
              accessibilityRole="button"
              accessibilityLabel="Choose avatar"
            >
              {avatarSource ? (
                <Image source={avatarSource} style={[styles.avatarImage, { borderColor: colors.outline, backgroundColor: colors.card }]} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: colors.card, borderColor: colors.outline }]}>
                  <Text style={[styles.initials, { color: colors.foreground }]}>{initials || "S"}</Text>
                </View>
              )}
              <View style={[styles.editBadge, { backgroundColor: colors.orange, borderColor: colors.outline }]}>
                <Ionicons name="pencil" size={14} color={colors.onOrange} />
              </View>
            </Pressable>
            <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
              <MFButton
                title="Choose avatar"
                variant="secondary"
                onPress={() => setPickerModalVisible(true)}
              />
              {avatarUri ? (
                <Pressable
                  onPress={() => setAvatarUri("")}
                  style={({ pressed }) => [styles.removeBtn, pressed && { backgroundColor: colors.card }]}
                  accessibilityRole="button"
                  accessibilityLabel="Remove avatar"
                >
                  <Ionicons name="trash-outline" size={15} color={removeColor} />
                  <Text style={[styles.removeText, { color: removeColor }]}>Remove</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* Email (Read-only) */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: colors.foreground }]}>Email</Text>
            <View style={[styles.inputWrapper, { backgroundColor: colors.cloud, borderColor: colors.line }]}>
              <Ionicons name="mail-outline" size={16} color={colors.slate} />
              <Text style={[styles.disabledText, { color: colors.slate }]}>{user?.email}</Text>
              <Ionicons name="lock-closed-outline" size={14} color={colors.slate} />
            </View>
            <Text style={[styles.helper, { color: colors.slate }]}>Your sign-in email can't be changed here.</Text>
          </View>

          {/* Phone Number */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: colors.foreground }]}>Phone Number</Text>
            <View style={fieldBox("phone")}>
              <Ionicons name="call-outline" size={16} color={colors.slate} />
              <TextInput
                style={[styles.input, { color: colors.foreground }]}
                value={phone}
                onChangeText={setPhone}
                placeholder="Your phone number"
                placeholderTextColor={colors.slate}
                keyboardType="phone-pad"
                accessibilityLabel="Phone number"
                onFocus={() => setFocusedField("phone")}
                onBlur={() => setFocusedField(null)}
              />
            </View>
          </View>

          {[
            { label: "Full Name", key: "name", value: name, setter: setName, placeholder: "Your full name", keyboard: "default" as const, icon: "person-outline" },
            { label: "Grade / Class", key: "grade", value: grade, setter: setGrade, placeholder: "e.g. Class 10", keyboard: "default" as const, icon: "book-outline" },
            { label: "School / Institution", key: "school", value: school, setter: setSchool, placeholder: "Your school name", keyboard: "default" as const, icon: "school-outline" },
          ].map((field) => (
            <View key={field.label} style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.foreground }]}>{field.label}</Text>
              <View style={fieldBox(field.key)}>
                <Ionicons name={field.icon as any} size={16} color={colors.slate} />
                <TextInput
                  style={[styles.input, { color: colors.foreground }]}
                  value={field.value}
                  onChangeText={field.setter}
                  placeholder={field.placeholder}
                  placeholderTextColor={colors.slate}
                  keyboardType={field.keyboard}
                  accessibilityLabel={field.label}
                  onFocus={() => setFocusedField(field.key)}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
            </View>
          ))}

          <View style={{ gap: 12, marginTop: 8 }}>
            <MFButton title="Save Changes" variant="primary" fullWidth loading={loading} onPress={handleSave} />
            <MFButton title="Cancel" variant="secondary" fullWidth onPress={goBack} disabled={loading} />
          </View>
        </ScrollView>
        <AvatarPickerModal
          visible={pickerModalVisible}
          selectedAvatarId={avatarUri}
          onSelectAvatar={(id) => setAvatarUri(id)}
          onClose={() => setPickerModalVisible(false)}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  avatarSection: { alignItems: "center", gap: 14, padding: 20, borderRadius: 22, borderWidth: 2, marginBottom: 8 },
  avatarPressable: { position: "relative" },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 2,
  },
  initials: { fontSize: 36, fontFamily: "Fredoka_700Bold" },
  editBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  removeBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 48, borderRadius: 999 },
  removeText: { fontSize: 15, fontFamily: "Fredoka_600SemiBold" },
  disabledText: { flex: 1, fontSize: 15, fontFamily: "Inter_400Regular" },
  helper: { fontSize: 12, fontFamily: "Inter_400Regular" },
  fieldGroup: { gap: 6 },
  label: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  inputWrapper: {
    borderRadius: 16,
    borderWidth: 2,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "web" ? 14 : 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  input: { flex: 1, fontSize: 15, fontFamily: "Inter_400Regular", ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null) },
});