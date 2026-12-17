import { useFonts, Fredoka_500Medium, Fredoka_600SemiBold, Fredoka_700Bold } from "@expo-google-fonts/fredoka";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { View, Alert, Modal, StyleSheet, Pressable, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";

// Polyfill/Intercept Alert.alert to render our custom Modal
const originalAlert = Alert.alert;
let globalShowAlert: ((title: string, message?: string, buttons?: any[]) => void) | null = null;

Alert.alert = (title: string, message?: string, buttons?: any[]) => {
  if (globalShowAlert) {
    globalShowAlert(title, message, buttons);
  } else {
    originalAlert(title, message, buttons);
  }
};

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { AuthRequireProvider } from "@/context/AuthRequireContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AppGate } from "@/components/AppGate";
import { CartProvider } from "@/context/CartContext";
import { ProgressProvider } from "@/context/ProgressContext";
import { FavoritesProvider } from "@/context/FavoritesContext";
import { useColors } from "@/hooks/useColors";
import { OfflineScreen } from "@/components/OfflineScreen";
import { NetworkProvider, useNetwork } from "@/context/NetworkContext";
import { OfflineBanner } from "@/components/OfflineBanner";
import AsyncStorage from "@react-native-async-storage/async-storage";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function RootLayoutNav() {
  const colors = useColors();
  const { isInternetReachable, refreshNetwork } = useNetwork();
  const { user, isLoading: isAuthLoading } = useAuth();
  
  const [hasEverLoaded, setHasEverLoaded] = React.useState<boolean | null>(null);
  const [isChecking, setIsChecking] = React.useState(false);

  const [alertConfig, setAlertConfig] = React.useState<{
    visible: boolean;
    title: string;
    message?: string;
    buttons?: any[];
  }>({
    visible: false,
    title: "",
  });
  const alertQueue = React.useRef<{ visible: boolean; title: string; message?: string; buttons?: any[] }[]>([]);
  const closeAlert = React.useCallback(() => {
    const next = alertQueue.current.shift();
    setAlertConfig(next ?? { visible: false, title: "" });
  }, []);
  const alertModal = (
    <CustomAlertModal
      visible={alertConfig.visible}
      title={alertConfig.title}
      message={alertConfig.message}
      buttons={alertConfig.buttons}
      onClose={closeAlert}
    />
  );

  useEffect(() => {
    // L-17: alerts are queued, so an alert raised while another is visible is
    // shown afterwards instead of replacing it and losing its callbacks.
    globalShowAlert = (title, message, buttons) => {
      const next = { visible: true, title: String(title ?? ""), message, buttons };
      setAlertConfig((prev) => {
        if (prev.visible) {
          alertQueue.current.push(next);
          return prev;
        }
        return next;
      });
    };
    return () => {
      globalShowAlert = null;
    };
  }, []);

  const [fontsLoaded, fontError] = useFonts({ 
    Fredoka_500Medium, 
    Fredoka_600SemiBold, 
    Fredoka_700Bold, 
    Inter_400Regular, 
    Inter_500Medium, 
    Inter_600SemiBold 
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    let isActive = true;

    AsyncStorage.getItem("app_has_ever_loaded")
      .then((val) => {
        if (isActive) {
          setHasEverLoaded(val === "true");
        }
      })
      .catch((error) => {
        console.warn("[Startup] Failed to read app launch state:", error);
        if (isActive) {
          setHasEverLoaded(true);
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && isInternetReachable === true && !isAuthLoading && hasEverLoaded === false) {
      setHasEverLoaded(true);

      void AsyncStorage.setItem("app_has_ever_loaded", "true").catch((error) => {
        console.warn("[Startup] Failed to save app launch state:", error);
      });
    }
  }, [fontsLoaded, fontError, isInternetReachable, isAuthLoading, hasEverLoaded]);

  const handleRetry = async () => {
    setIsChecking(true);
    try {
      await refreshNetwork();
    } catch (error) {
      console.warn("[Startup] Network refresh failed:", error);
    } finally {
      setIsChecking(false);
    }
  };

  // M-31: if fonts fail to load, continue with system fonts instead of
  // staying on a blank view forever (the splash is already hidden on fontError).
  if ((!fontsLoaded && !fontError) || hasEverLoaded === null) {
    return <View style={{ flex: 1, backgroundColor: colors.background }}>{alertModal}</View>;
  }

  // Level 1: startup failure condition
  // isInternetReachable === null means "checking" - don't show offline screen yet
  const showStartupOfflineScreen = 
    isInternetReachable === false && // explicit false, not null (null = still checking)
    !isAuthLoading && 
    !user && 
    hasEverLoaded === false;

  if (showStartupOfflineScreen) {
    return (
      <>
        <OfflineScreen onRetry={handleRetry} isChecking={isChecking} />
        {alertModal}
      </>
    );
  }

  return (
    <>
      <OfflineBanner />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          // Smooth and fast transitions
          animation: "slide_from_right",
          animationDuration: 150,  // FIX: 150ms feels snappy without being jarring
          gestureEnabled: true,
          gestureDirection: "horizontal",
          fullScreenGestureEnabled: true,
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding/index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false, animation: "fade", animationDuration: 120 }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: "none" }} />
        <Stack.Screen name="course/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="course/learn" options={{ headerShown: false }} />
        <Stack.Screen name="store/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="store/checkout" options={{ headerShown: false }} />
        <Stack.Screen name="store/orders" options={{ headerShown: false }} />
        <Stack.Screen name="news/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="profile/edit" options={{ headerShown: false, presentation: "modal", animationDuration: 200 }} />
        <Stack.Screen name="favorites" options={{ headerShown: false }} />
        <Stack.Screen name="settings/index" options={{ headerShown: false }} />
        <Stack.Screen name="settings/security" options={{ headerShown: false }} />
        <Stack.Screen name="settings/notifications" options={{ headerShown: false }} />
        <Stack.Screen name="settings/help" options={{ headerShown: false }} />
        <Stack.Screen name="settings/feedback" options={{ headerShown: false }} />
        <Stack.Screen name="settings/security-log" options={{ headerShown: false }} />
        <Stack.Screen name="settings/privacy-policy" options={{ headerShown: false }} />
        <Stack.Screen name="settings/terms-of-service" options={{ headerShown: false }} />
        <Stack.Screen name="achievements" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="certificate" options={{ headerShown: false }} />
      </Stack>
      {alertModal}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <NetworkProvider>
                <AuthProvider>
                  <AuthRequireProvider>
                    <ProtectedRoute>
                      <CartProvider>
                        <FavoritesProvider>
                          <ProgressProvider>
                            <AppGate>
                              <RootLayoutNav />
                            </AppGate>
                          </ProgressProvider>
                        </FavoritesProvider>
                      </CartProvider>
                    </ProtectedRoute>
                  </AuthRequireProvider>
                </AuthProvider>
              </NetworkProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

interface CustomAlertModalProps {
  visible: boolean;
  title: string;
  message?: string;
  buttons?: any[];
  onClose: () => void;
}

function CustomAlertModal({ visible, title, message, buttons, onClose }: CustomAlertModalProps) {
  const colors = useColors();

  if (!visible) return null;

  // Decide icon type. Redesign: tinted circles from the shared palette
  // (ice = info, peach = problem, sprout = success, destructive = delete).
  let iconName: any = "information-circle-outline";
  let iconColor = colors.iceInk;
  let iconBg = colors.ice;

  const lowerTitle = title.toLowerCase();
  const lowerMsg = (message ?? "").toLowerCase();
  if (
    lowerTitle.includes("error") || 
    lowerTitle.includes("failed") || 
    lowerTitle.includes("incomplete") || 
    lowerTitle.includes("suspicious") || 
    lowerTitle.includes("wrong") ||
    lowerMsg.includes("failed") ||
    lowerMsg.includes("invalid")
  ) {
    iconName = "alert-circle-outline";
    iconColor = colors.peachInk;
    iconBg = colors.peach;
  } else if (
    lowerTitle.includes("success") || 
    lowerTitle.includes("complete") || 
    lowerTitle.includes("done") || 
    lowerTitle.includes("verified") ||
    lowerTitle.includes("saved") ||
    lowerMsg.includes("success")
  ) {
    iconName = "checkmark-circle-outline";
    iconColor = colors.sproutInk;
    iconBg = colors.sprout;
  } else if (
    lowerTitle.includes("clear") || 
    lowerTitle.includes("delete") || 
    lowerTitle.includes("remove")
  ) {
    iconName = "trash-outline";
    iconColor = colors.peachInk;
    iconBg = colors.peach;
  }

  // Parse buttons
  let alertButtons = buttons;
  if (!alertButtons || alertButtons.length === 0) {
    alertButtons = [{ text: "OK", onPress: () => {} }];
  }
  const longestLabel = Math.max(...alertButtons.map((b) => String(b?.text ?? "OK").length));
  const stackAlertButtons = alertButtons.length > 2 || (alertButtons.length === 2 && longestLabel > 10);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={alertStyles.alertOverlay}>
        <View style={alertStyles.alertCardWrap} accessibilityRole="alert">
          {/* Solid offset shadow, drawn as a shape so it matches on Android and iOS */}
          <View
            pointerEvents="none"
            style={[alertStyles.alertCardShadow, { backgroundColor: colors.outline }]}
          />
          <View style={[alertStyles.alertModal, { backgroundColor: colors.card, borderColor: colors.outline }]}>
            {/* Header Icon */}
            <View style={[alertStyles.alertIconCircle, { backgroundColor: iconBg, borderColor: colors.outline }]}>
              <Ionicons name={iconName} size={30} color={iconColor} />
            </View>

            {/* Texts */}
            <Text style={[alertStyles.alertTitle, { color: colors.foreground }]} accessibilityRole="header">
              {title}
            </Text>
            {message ? (
              <Text style={[alertStyles.alertMessage, { color: colors.slate }]}>{message}</Text>
            ) : null}

            {/* Action Buttons Row: stacked when there are 3+ buttons or the two labels are too long to fit side by side */}
            <View style={[alertStyles.alertBtnRow, { flexDirection: stackAlertButtons ? "column" : "row" }]}>
              {alertButtons.map((btn, index) => {
                // L-17: a button without text must not crash the app.
                const label = String(btn?.text ?? "OK");
                const lower = label.toLowerCase();
                const isDestructive = btn.style === "destructive" || lower.includes("delete") || lower.includes("clear") || lower.includes("remove");
                const isCancel = btn.style === "cancel" || lower.includes("cancel");

                // Main action: orange. Delete-type: destructive red-orange. Cancel: outlined.
                let btnBgColor = colors.orange;
                let btnTextColor = colors.onOrange;
                if (isDestructive) {
                  btnBgColor = colors.destructive;
                  btnTextColor = colors.destructiveForeground;
                } else if (isCancel) {
                  btnBgColor = colors.card;
                  btnTextColor = colors.foreground;
                }
                const hasShadow = !isCancel;

                return (
                  <Pressable
                    key={index}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    style={{ flex: stackAlertButtons ? undefined : 1 }}
                    onPress={() => {
                      onClose();
                      if (btn.onPress) {
                        btn.onPress();
                      }
                    }}
                  >
                    {({ pressed }) => (
                      <View style={{ marginRight: hasShadow ? 3 : 0, marginBottom: hasShadow ? 3 : 0 }}>
                        {hasShadow && !pressed && (
                          <View
                            pointerEvents="none"
                            style={[alertStyles.alertBtnShadow, { backgroundColor: colors.outline }]}
                          />
                        )}
                        <View
                          style={[
                            alertStyles.alertBtn,
                            {
                              backgroundColor: pressed && isCancel ? colors.cloud : btnBgColor,
                              borderColor: colors.outline,
                            },
                            hasShadow && pressed && { transform: [{ translateX: 3 }, { translateY: 3 }] },
                          ]}
                        >
                          <Text style={[alertStyles.alertBtnText, { color: btnTextColor }]} numberOfLines={1}>
                            {label}
                          </Text>
                        </View>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const alertStyles = StyleSheet.create({
  alertOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  alertCardWrap: {
    width: "100%",
    maxWidth: 340,
    marginRight: 5,
    marginBottom: 5,
  },
  alertCardShadow: {
    position: "absolute",
    top: 5,
    left: 5,
    right: -5,
    bottom: -5,
    borderRadius: 24,
  },
  alertModal: {
    width: "100%",
    borderRadius: 24,
    borderWidth: 2,
    padding: 24,
    alignItems: "center",
  },
  alertIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  alertTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: "Fredoka_700Bold",
    textAlign: "center",
    marginBottom: 8,
  },
  alertMessage: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 22,
  },
  alertBtnRow: {
    width: "100%",
    gap: 10,
  },
  alertBtnShadow: {
    position: "absolute",
    top: 3,
    left: 3,
    right: -3,
    bottom: -3,
    borderRadius: 999,
  },
  alertBtn: {
    minHeight: 46,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  alertBtnText: {
    fontSize: 15,
    fontFamily: "Fredoka_600SemiBold",
  },
});