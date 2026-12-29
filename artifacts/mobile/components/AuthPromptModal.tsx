import { Feather } from "@expo/vector-icons";
import React from "react";
import { Modal, Pressable, StyleSheet, Text, View, Platform } from "react-native";
import { router } from "expo-router";

import { MFButton } from "@/components/mf";
import { useColors } from "@/hooks/useColors";

interface AuthPromptModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Bottom sheet asking a guest to log in before an action that needs an account.
 * Redesign: website style; labels match the website ("Log in", "Sign up").
 */
export function AuthPromptModal({ visible, onClose }: AuthPromptModalProps) {
  const colors = useColors();

  const handleSignIn = () => {
    onClose();
    router.push("/(auth)/login");
  };

  const handleCreateAccount = () => {
    onClose();
    router.push("/(auth)/register");
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View style={[styles.modal, { backgroundColor: colors.card, borderColor: colors.outline }]}>
          {/* Handle bar for bottom sheet look */}
          <View style={[styles.handleBar, { backgroundColor: colors.line }]} />

          {/* Header */}
          <View style={styles.header}>
            <View style={[styles.iconContainer, { backgroundColor: colors.mint, borderColor: colors.outline }]}>
              <Feather name="lock" size={24} color={colors.mintInk} />
            </View>
            <Text style={[styles.title, { color: colors.foreground }]} accessibilityRole="header">
              Log in to continue
            </Text>
            <Text style={[styles.subtitle, { color: colors.slate }]}>
              Create a free account to enroll in courses, track progress, and purchase kits.
            </Text>
          </View>

          {/* Actions */}
          <View style={styles.actions}>
            <MFButton title="Log in" onPress={handleSignIn} fullWidth />
            <MFButton title="Sign up" variant="secondary" onPress={handleCreateAccount} fullWidth />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  modal: {
    width: "100%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 2,
    borderBottomWidth: 0,
    paddingTop: 12,
    paddingHorizontal: 24,
    paddingBottom: Platform.OS === "ios" ? 40 : 28,
  },
  handleBar: {
    width: 44,
    height: 5,
    borderRadius: 3,
    alignSelf: "center",
    marginBottom: 20,
  },
  header: {
    alignItems: "center",
    marginBottom: 24,
  },
  iconContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: "Fredoka_700Bold",
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    paddingHorizontal: 12,
  },
  actions: {
    gap: 12,
  },
});