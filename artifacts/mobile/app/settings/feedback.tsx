import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import {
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
import { apiRequest } from "@/lib/auth/apiClient";
import { ScreenHeader } from "@/components/ScreenHeader";
import { MFButton } from "@/components/mf";

export default function FeedbackScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit() {
    setError("");
    if (rating === 0) {
      setError("Please select a star rating.");
      return;
    }
    if (!message.trim()) {
      setError("Please describe your experience in the message field.");
      return;
    }
    if (!user?.id) {
      setError("You must be signed in to submit feedback.");
      return;
    }

    setLoading(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      await apiRequest("/feedback", {
        method: "POST",
        body: JSON.stringify({
          rating,
          message: message.trim() || undefined,
        }),
      });
      setLoading(false);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSubmitted(true);
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || "Failed to submit feedback. Please try again.");
    }
  }

  if (submitted) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Feedback" />
        <View style={styles.successContainer}>
          <View style={[styles.successIconWrap, { backgroundColor: colors.sprout, borderColor: colors.outline }]}>
            <Ionicons name="checkmark" size={44} color={colors.sproutInk} />
          </View>
          <Text style={[styles.successTitle, { color: colors.foreground }]} accessibilityRole="header">Thank you!</Text>
          <Text style={[styles.successSub, { color: colors.slate }]}>
            Your feedback helps us improve MakersFlow for everyone.
          </Text>
          <MFButton title="Done" variant="primary" onPress={() => router.back()} style={{ marginTop: 8 }} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Feedback" />

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.outline }]}>
            <Text style={[styles.sectionLabel, { color: colors.foreground }]}>How would you rate your experience?</Text>

            <View style={styles.starsRow} accessibilityRole="radiogroup" accessibilityLabel="Rating">
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable
                  key={star}
                  onPress={async () => {
                    setRating(star);
                    setError("");
                    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                  style={styles.starBtn}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: star === rating, checked: star === rating }}
                  accessibilityLabel={`${star} ${star === 1 ? "star" : "stars"}`}
                >
                  <Ionicons
                    name={star <= rating ? "star" : "star-outline"}
                    size={36}
                    color={star <= rating ? colors.sunshine : colors.slate}
                  />
                </Pressable>
              ))}
            </View>

            {rating > 0 && (
              <Text style={[styles.ratingLabel, { color: colors.foreground }]}>
                {["", "Poor", "Fair", "Good", "Very Good", "Excellent"][rating]}
              </Text>
            )}
          </View>

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.outline }]}>
            <Text style={[styles.sectionLabel, { color: colors.foreground }]}>
              Tell us more
            </Text>
            <TextInput
              style={[styles.textArea, { color: colors.foreground, borderColor: colors.line, backgroundColor: colors.card }]}
              value={message}
              onChangeText={setMessage}
              placeholder="What did you like or what can we improve?"
              placeholderTextColor={colors.slate}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
              maxLength={500}
              accessibilityLabel="Your feedback"
            />
            <Text style={[styles.charCount, { color: colors.slate }]}>
              {message.length}/500
            </Text>
          </View>

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: colors.peach }]} accessibilityRole="alert">
              <Ionicons name="alert-circle-outline" size={16} color={colors.peachInk} />
              <Text style={[styles.errorText, { color: colors.peachInk }]}>{error}</Text>
            </View>
          ) : null}

          <MFButton title="Submit Feedback" variant="primary" fullWidth loading={loading} onPress={handleSubmit} />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, gap: 16 },
  card: {
    borderRadius: 18,
    borderWidth: 2,
    padding: 20,
    gap: 14,
  },
  sectionLabel: { fontSize: 16, fontFamily: "Fredoka_600SemiBold" },
  starsRow: { flexDirection: "row", justifyContent: "center", gap: 8 },
  starBtn: { padding: 4 },
  ratingLabel: { textAlign: "center", fontSize: 14, fontFamily: "Inter_600SemiBold", marginTop: -4 },
  textArea: {
    borderWidth: 2,
    borderRadius: 14,
    padding: 14,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    minHeight: 120,
  },
  charCount: { fontSize: 11, textAlign: "right", marginTop: -8, fontFamily: "Inter_400Regular" },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 14,
  },
  errorText: { fontSize: 13, flex: 1, fontFamily: "Inter_500Medium" },
  successContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
    gap: 12,
  },
  successIconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  successTitle: { fontSize: 26, fontFamily: "Fredoka_700Bold" },
  successSub: { fontSize: 15, textAlign: "center", lineHeight: 22, fontFamily: "Inter_400Regular" },
});
