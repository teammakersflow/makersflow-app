import { isDeleteConfirmationValid, isDeletionConfirmed } from "@/lib/accountDeletion";
import { Ionicons } from "@expo/vector-icons";
import { useTabSwipe } from "@/hooks/useTabSwipe";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useState, useEffect } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Modal,
  TextInput,
  KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SPACING } from "@/constants/spacing";
import { useAuth } from "@/context/AuthContext";
import { customAuthService } from "@/lib/auth/customAuthService";
import { AUTH_FEATURE_FLAGS } from "@/lib/auth/authFeatureFlags";
import { useProgress } from "@/context/ProgressContext";
import { useColors } from "@/hooks/useColors";
import { notificationService } from "@/services/notificationService";
import { announcementService } from "@/services/announcementService";
import { getCourseModules } from "@/services/courseDataProvider";
import { fetchEnrolledCourses, fetchMyEnrollmentRows } from "@/services/enrollmentService";
import { earnedCertificatesNotCurrentlyCompleted } from "@/lib/certificateEntries";
import { fetchCourseProgress } from "@/lib/progressStorage";
import { resolveCompletionDate } from "@/lib/courseCompletion";
import { fetchMyCertificates } from "@/services/certificateService";
import { ProductCard } from "@/components/ProductCard";
import { CertificateSkeleton, WishlistSkeleton } from "@/components/SkeletonLoader";
import { Product } from "@/data/mockData";
import { productService } from "@/services/productService";
import { useFavorites } from "@/context/FavoritesContext";
import { getAvatarSource } from "@/constants/avatars";
import Constants from "expo-constants";
import { HeaderIconButton, ScreenHeader } from "@/components/ScreenHeader";
import { MFButton } from "@/components/mf";
import { useThemePreference, type ThemePreference } from "@/hooks/useThemePreference";

interface MenuItem {
  icon: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
}

interface CompletedCourse {
  courseId: string;
  courseTitle: string;
  completedAt: string;
  level?: string;
  instructor?: string;
}

export default function ProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const { courseProgress } = useProgress();
  const { wishlistProductIds } = useFavorites();

  const [themePref, setThemePref] = useThemePreference();

  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);
  const [wishlistLoading, setWishlistLoading] = useState(false);

  const loadWishlistProducts = useCallback(async () => {
    if (wishlistProductIds.length === 0) {
      setWishlistProducts([]);
      return;
    }
    setWishlistLoading(true);
    try {
      const results = await Promise.all(
        wishlistProductIds.map((pid) => productService.getProductById(pid).catch(() => null))
      );
      const valid = results.filter((p): p is Product => Boolean(p));
      setWishlistProducts(valid);
    } catch (err) {
      console.error("[Profile] Error loading wishlist products:", err);
    } finally {
      setWishlistLoading(false);
    }
  }, [wishlistProductIds]);

  useEffect(() => {
    loadWishlistProducts();
  }, [loadWishlistProducts]);

  const [completedCourses, setCompletedCourses] = useState<CompletedCourse[]>([]);
  const [viewedCerts, setViewedCerts] = useState<string[]>([]);

  const handleMarkAsViewed = async (courseId: string) => {
    if (viewedCerts.includes(courseId)) return;
    const updated = [...viewedCerts, courseId];
    setViewedCerts(updated);
    try {
      await AsyncStorage.setItem("viewed_certificates", JSON.stringify(updated));
    } catch (err) {
      console.error("Error saving viewed certificates:", err);
    }
  };
  const [certsLoading, setCertsLoading] = useState(true);
  const [enrolledCount, setEnrolledCount] = useState(0);
  const [validCourseIds, setValidCourseIds] = useState<string[]>([]);
  const [isValidLoaded, setIsValidLoaded] = useState(false);

  const enrolledCourses = React.useMemo(() => {
    const allCourses = Array.from(courseProgress.values());
    if (!isValidLoaded) {
      return allCourses;
    }
    return allCourses.filter((c) => validCourseIds.includes(String(c.courseId)));
  }, [courseProgress, validCourseIds, isValidLoaded]);

  const avgProgress =
    enrolledCourses.length > 0
      ? Math.round(enrolledCourses.reduce((s, c) => s + c.progress, 0) / enrolledCourses.length)
      : 0;

  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteStep, setDeleteStep] = useState<"password" | "confirm">("password");
  const [deleteError, setDeleteError] = useState("");
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      async function loadUnreadNotifCount() {
        if (!user?.id) return;
        try {
          const lastSeen = await AsyncStorage.getItem('announcements_last_seen');
          const [unreadCount, broadcast] = await Promise.all([
            notificationService.getUnreadCount().catch(() => 0),
            announcementService.getActiveAnnouncements().catch(() => []),
          ]);
          const unreadBroadcasts = broadcast.filter(
            (a: any) => !lastSeen || new Date(a.created_at) > new Date(lastSeen),
          ).length;
          setUnreadNotifCount(unreadCount + unreadBroadcasts);
        } catch {
          setUnreadNotifCount(0);
        }
      }
      async function loadCompletedCourses() {
        if (!user?.id) {
          setCertsLoading(false);
          return;
        }
        setCertsLoading(true);
        try {
          const validEnrollments = await fetchEnrolledCourses(user.id);
          setEnrolledCount(validEnrollments.length);
          setValidCourseIds(validEnrollments.map((enr: any) => String(enr.course_id || enr.courses?.id)));
          setIsValidLoaded(true);

          const results: CompletedCourse[] = [];
          // Certificate issue dates are the stable "first completed" dates.
          const certificates = await fetchMyCertificates();
          const certIssuedAt = new Map<string, string>();
          certificates.forEach((c) => certIssuedAt.set(String(c.course_id), c.issued_at));

          for (const enr of validEnrollments) {
            const courseId = String(enr.course_id || enr.courses?.id);
            const courseTitle = (enr.courses as any)?.title ?? "Unknown Course";
            const level = (enr.courses as any)?.level;
            const instructor = undefined;

            // Status is live (current lessons); completed_at alone never means
            // "completed now" (an admin may have added lessons since).
            const prog = await fetchCourseProgress(user.id, courseId);
            if (prog.isCompleted) {
              // Date = FIRST completion: enrollments.completed_at (stamped once by
              // the backend), else the certificate issue date, else when the
              // last lesson was completed. Never the enrollment date.
              results.push({
                courseId,
                courseTitle,
                completedAt:
                  resolveCompletionDate({
                    enrollmentCompletedAt: enr.completed_at,
                    certificateIssuedAt: certIssuedAt.get(courseId),
                    lessonCompletedAt: prog.completedAt,
                  }) ?? enr.enrolled_at ?? '',
                level,
                instructor,
              });
            }
          }

          // Certificates already earned stay visible (and counted) even when
          // the course is In Progress again because lessons were added. They
          // are never revoked or re-issued; title and first-completion date
          // come from the enrollment row (active or not) and the certificate.
          const earned = earnedCertificatesNotCurrentlyCompleted(
            certificates,
            results.map((r) => r.courseId),
            await fetchMyEnrollmentRows().catch(() => validEnrollments),
          );
          for (const e of earned) {
            results.push({
              courseId: e.courseId,
              courseTitle: e.courseTitle,
              completedAt: e.completedAt ?? '',
              level: e.level,
              instructor: undefined,
            });
          }
          setCompletedCourses(results);
        } catch (err) {
          console.error("[Profile] loadCompletedCourses error:", err);
        } finally {
          setCertsLoading(false);
        }
      }
      async function loadViewedCerts() {
        try {
          const stored = await AsyncStorage.getItem("viewed_certificates");
          if (stored) {
            setViewedCerts(JSON.parse(stored));
          }
        } catch (err) {
          console.error("Error loading viewed certificates:", err);
        }
      }
      loadCompletedCourses();
      loadViewedCerts();
      loadWishlistProducts();
      loadUnreadNotifCount();
    }, [user?.id, loadWishlistProducts])
  );

  function handleLogout() {
    if (Platform.OS === "web") {
      const confirmed = window.confirm("Are you sure you want to sign out?");
      if (confirmed) {
        logout().catch(() => {
          alert("Failed to sign out. Please try again.");
        });
      }
    } else {
      Alert.alert(
        "Sign Out",
        "Are you sure you want to sign out?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Sign Out",
            style: "destructive",
            onPress: async () => {
              try {
                await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                await logout();
                // Stay on the current screen — app remains browsable just like before login
                router.replace("/(tabs)");
              } catch (error) {
                console.error("Logout error:", error);
              }
            },
          },
        ],
        { cancelable: false }
      );
    }
  }

  const handleDeleteRequest = () => {
    setDeletePassword("");
    setDeleteError("");
    setDeleteStep("password");
    setDeleteModalVisible(true);
  };

  // Account deletion (Play readiness, 2026-11-10): the old password re-entry
  // step never verified anything, and Google-only accounts have no password.
  // It is now an explicit typed confirmation. The deletion request itself
  // (DELETE /users/me, authorised by the session token) is unchanged.
  const handleVerifyPassword = async () => {
    if (!isDeleteConfirmationValid(deletePassword)) {
      setDeleteError('Type DELETE to confirm');
      return;
    }
    try {
      setDeleteStep("confirm");
    } catch (err: any) {
      setDeleteError(err.message || "Could not proceed with account deletion");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    setDeleteError("");
    try {
      // The typed confirmation is only a UI safeguard against accidental taps; it
      // is NOT authentication. The request is authorised solely by the session
      // bearer token, and the server must derive the user from that token.
      const result = await customAuthService.deleteAccount();
      // Only report deletion when the server confirms it.
      if (!isDeletionConfirmed(result)) {
        throw new Error((result as any)?.message || "Account deletion was not confirmed by the server. Please try again.");
      }
      setDeleteModalVisible(false);
      await logout();
      router.replace("/(tabs)");
      Alert.alert(
        "Account Deleted",
        "Your account and all associated data have been permanently deleted.",
        [{ text: "OK" }]
      );
    } catch (err: any) {
      console.error("Delete account error:", err);
      setDeleteError(err.message || "Failed to delete account. Please try again.");
      setIsDeleting(false);
    }
  };

  const learningMenuItems: MenuItem[] = [
    { icon: "book", label: "My Courses", onPress: () => router.push("/(tabs)/courses") },
    { icon: "stats-chart", label: "My Progress", onPress: () => router.push("/(tabs)/progress") },
    { icon: "heart", label: "Favorites & Watch Later", onPress: () => router.push("/favorites") },
    { icon: "cart", label: "Store", onPress: () => router.push("/(tabs)/store") },
    { icon: "document-text", label: "My Orders", onPress: () => router.push("/store/orders") },
    { icon: "card", label: "My Transactions", onPress: () => router.push("/transactions") },
  ];

  const otherSections: { title: string; items: MenuItem[] }[] = [
    {
      title: "Account",
      items: [
        { icon: "create", label: "Edit Profile", onPress: () => router.push("/profile/edit") },
        { icon: "settings", label: "Settings", onPress: () => router.push("/settings") },
        { icon: "shield-checkmark", label: "Privacy Policy", onPress: () => router.push("/settings/privacy-policy") },
        { icon: "document", label: "Terms of Service", onPress: () => router.push("/settings/terms-of-service") },
      ],
    },
    {
      title: "Support",
      items: [
        { icon: "help-circle", label: "Help & Support", onPress: () => router.push("/settings/help") },
        { icon: "log-out", label: "Sign Out", onPress: handleLogout, danger: true },
        { icon: "trash", label: "Delete Account", onPress: handleDeleteRequest, danger: true },
      ],
    },
  ];

  const initials = user?.name
    ?.split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) ?? "S";

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  const { panHandlers, SwipeIndicator } = useTabSwipe("/(tabs)/profile");

  // Redesign: text colours that must follow the theme (the stat text keeps its
  // `styles.statLabel` / `styles.statNum` names, which the tests read).
  const styles = React.useMemo(
    () => ({
      ...baseStyles,
      statNum: [baseStyles.statNum, { color: colors.foreground }],
      statLabel: [baseStyles.statLabel, { color: colors.slate }],
    }),
    [colors],
  );
  const removeColor = colors.isDark ? colors.orange : colors.destructive;
  const appVersion = Constants.expoConfig?.version;

  const themeOptions: { key: ThemePreference; label: string; icon: React.ComponentProps<typeof Ionicons>["name"] }[] = [
    { key: "system", label: "Phone", icon: "phone-portrait-outline" },
    { key: "light", label: "Light", icon: "sunny-outline" },
    { key: "dark", label: "Dark", icon: "moon-outline" },
  ];

  // Theme switch (follows the phone by default). Shown to guests too.
  const appearanceSection = (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.slate }]} accessibilityRole="header">Appearance</Text>
      <View style={[styles.menuCard, { backgroundColor: colors.card, borderColor: colors.outline, padding: 14, gap: 10 }]}>
        <View
          style={[styles.segment, { backgroundColor: colors.cloud, borderColor: colors.line }]}
          accessibilityRole="radiogroup"
          accessibilityLabel="App theme"
        >
          {themeOptions.map((opt) => {
            const selected = themePref === opt.key;
            const fg = selected ? (colors.isDark ? colors.navy : "#FFFFFF") : colors.foreground;
            return (
              <Pressable
                key={opt.key}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setThemePref(opt.key);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected, checked: selected }}
                accessibilityLabel={opt.key === "system" ? "Follow phone setting" : `${opt.label} theme`}
                style={[
                  styles.segmentBtn,
                  selected && { backgroundColor: colors.isDark ? colors.turquoise : colors.navy },
                ]}
              >
                <Ionicons name={opt.icon} size={15} color={fg} />
                <Text style={[styles.segmentText, { color: fg }]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.segmentNote, { color: colors.slate }]}>
          {themePref === "system"
            ? "Follows your phone's light or dark mode."
            : `Always ${themePref}, whatever your phone uses.`}
        </Text>
      </View>
    </View>
  );

  const menuRow = (item: MenuItem, idx: number, count: number) => (
    <React.Fragment key={item.label}>
      <Pressable
        style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: colors.cloud }]}
        onPress={item.onPress}
        accessibilityRole="button"
        accessibilityLabel={item.label}
      >
        <View style={[styles.menuIconBox, { backgroundColor: item.danger ? colors.peach : colors.mint }]}>
          <Ionicons name={item.icon as any} size={16} color={item.danger ? colors.peachInk : colors.mintInk} />
        </View>
        <Text style={[styles.menuLabel, { color: item.danger ? removeColor : colors.foreground }]}>
          {item.label}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={colors.slate} />
      </Pressable>
      {idx < count - 1 && <View style={[styles.menuDivider, { backgroundColor: colors.line }]} />}
    </React.Fragment>
  );

  // ── Guest / signed-out state ─────────────────────────────────────────────────
  if (!user) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, flex: 1 }]} {...panHandlers}>
        <SwipeIndicator />
        <ScrollView contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 100 }} showsVerticalScrollIndicator={false}>
          <ScreenHeader title="Profile" variant="large" back={false} />

          {/* Guest Banner */}
          <View style={[styles.profileCard, { backgroundColor: colors.mint, borderColor: colors.outline }]}>
            <View style={[styles.avatar, { backgroundColor: colors.card, borderColor: colors.outline }]}>
              <Ionicons name="person" size={34} color={colors.foreground} />
            </View>
            <Text style={[styles.name, { color: colors.foreground, textAlign: "center" }]}>Welcome to MakersFlow</Text>
            <Text style={[styles.email, { color: colors.bodySlate, textAlign: "center", lineHeight: 20 }]}>
              Sign in to access your profile, track courses, and manage your learning journey.
            </Text>
            <View style={{ alignSelf: "stretch", gap: 10, marginTop: 6 }}>
              <MFButton title="Sign In" variant="primary" fullWidth onPress={() => router.push("/(auth)/login")} />
              <MFButton title="Create Account" variant="secondary" fullWidth onPress={() => router.push("/(auth)/register")} />
            </View>
          </View>

          {/* Teaser menu items (open sign-in) */}
          <View style={styles.section}>
            <View style={[styles.menuCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
              {[
                { icon: "book-outline", label: "My Courses" },
                { icon: "stats-chart-outline", label: "My Progress" },
                { icon: "heart-outline", label: "Favorites & Watch Later" },
                { icon: "cart-outline", label: "Store" },
              ].map((item, idx, arr) => (
                <React.Fragment key={item.label}>
                  <Pressable
                    style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: colors.cloud }]}
                    onPress={() => router.push("/(auth)/login")}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.label}, sign in required`}
                  >
                    <View style={[styles.menuIconBox, { backgroundColor: colors.cloud }]}>
                      <Ionicons name={item.icon as any} size={16} color={colors.slate} />
                    </View>
                    <Text style={[styles.menuLabel, { color: colors.slate }]}>{item.label}</Text>
                    <Ionicons name="lock-closed-outline" size={15} color={colors.slate} />
                  </Pressable>
                  {idx < arr.length - 1 && <View style={[styles.menuDivider, { backgroundColor: colors.line }]} />}
                </React.Fragment>
              ))}
            </View>
          </View>

          {appearanceSection}
        </ScrollView>
      </View>
    );
  }

  const unviewedCount = completedCourses.filter((c) => !viewedCerts.includes(c.courseId)).length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} {...panHandlers}>
    <SwipeIndicator />
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 100 }}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader
        title="Profile"
        variant="large"
        back={false}
        cart
        right={
          <HeaderIconButton
            icon="notifications-outline"
            onPress={() => router.push("/notifications")}
            accessibilityLabel="Notifications"
            badge={unreadNotifCount}
          />
        }
      />

      {/* User Banner */}
      <View style={[styles.profileCard, { backgroundColor: colors.mint, borderColor: colors.outline }]}>
        <View style={styles.avatarContainer}>
          {getAvatarSource(user?.avatar) ? (
            <Image source={getAvatarSource(user?.avatar)!} style={[styles.avatarImage, { borderColor: colors.outline }]} />
          ) : (
            <View style={[styles.avatar, { backgroundColor: colors.card, borderColor: colors.outline }]}>
              <Text style={[styles.initials, { color: colors.foreground }]}>{initials}</Text>
            </View>
          )}
          <Pressable
            style={[styles.avatarEditPen, { backgroundColor: colors.orange, borderColor: colors.outline }]}
            onPress={() => router.push("/profile/edit")}
            accessibilityRole="button"
            accessibilityLabel="Change avatar"
            hitSlop={8}
          >
            <Ionicons name="pencil" size={12} color={colors.onOrange} />
          </Pressable>
        </View>
        <Text style={[styles.name, { color: colors.foreground }]}>{user?.name ?? "Student"}</Text>
        <Text style={[styles.email, { color: colors.bodySlate }]}>{user?.email}</Text>
        <View style={styles.badges}>
          <View style={[styles.badge, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <Text style={[styles.badgeText, { color: colors.foreground }]}>{user?.grade ?? "Student"}</Text>
          </View>
          {user?.school ? (
            <View style={[styles.badge, { backgroundColor: colors.card, borderColor: colors.line }]}>
              <Text style={[styles.badgeText, { color: colors.foreground }]}>{user.school}</Text>
            </View>
          ) : null}
        </View>
        <MFButton
          title="Edit Profile"
          variant="secondary"
          icon={<Ionicons name="create-outline" size={16} color={colors.foreground} />}
          onPress={() => router.push("/profile/edit")}
          style={{ marginTop: 12 }}
        />
      </View>

      {/* Stats Strip */}
      <View style={[styles.statsRow, { backgroundColor: colors.card, borderColor: colors.outline }]}>
        <View style={styles.stat}>
          {certsLoading ? (
            <ActivityIndicator size="small" color={colors.teal} />
          ) : (
            <Text style={styles.statNum}>{enrolledCount}</Text>
          )}
          <Text style={styles.statLabel}>Enrolled</Text>
        </View>
        <View style={[styles.statDivider, { backgroundColor: colors.line }]} />
        <View style={styles.stat}>
          {certsLoading ? (
            <ActivityIndicator size="small" color={colors.teal} />
          ) : avgProgress === 0 ? (
            <>
              <Text style={styles.statNum}>-</Text>
              <Text style={styles.statLabel}>Start Now</Text>
            </>
          ) : (
            <>
              <Text style={styles.statNum}>{avgProgress}%</Text>
              <Text style={styles.statLabel}>Avg Progress</Text>
            </>
          )}
        </View>
        <View style={[styles.statDivider, { backgroundColor: colors.line }]} />
        <View style={styles.stat}>
          {certsLoading ? (
            <ActivityIndicator size="small" color={colors.teal} />
          ) : (
            <Text style={styles.statNum}>{completedCourses.length}</Text>
          )}
          <Text style={styles.statLabel}>Certificates</Text>
        </View>
      </View>

      {/* Learning Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.slate }]} accessibilityRole="header">Learning</Text>
        <View style={[styles.menuCard, { backgroundColor: colors.card, borderColor: colors.outline }]}>
          {learningMenuItems.map((item, idx) => menuRow(item, idx, learningMenuItems.length))}
        </View>
      </View>

      {/* Achievements & Certificates */}
      <View style={styles.section}>
        <View style={styles.achievementsHeader}>
          <View style={styles.achievementsTitleRow}>
            <Ionicons name="ribbon-outline" size={14} color={colors.slate} />
            <Text style={[styles.sectionTitle, { marginBottom: 0, color: colors.slate }]} accessibilityRole="header">
              Achievements & Certificates
            </Text>
          </View>
          {unviewedCount > 0 && (
            <View
              style={[styles.certCountBadge, { backgroundColor: colors.sprout }]}
              accessibilityLabel={`${unviewedCount} new ${unviewedCount === 1 ? "certificate" : "certificates"}`}
            >
              <Text style={[styles.certCountText, { color: colors.sproutInk }]}>{unviewedCount} new</Text>
            </View>
          )}
        </View>

        {certsLoading ? (
          <View style={[styles.certsCard, { backgroundColor: colors.card, borderColor: colors.outline, padding: 16 }]}>
            <CertificateSkeleton />
            <CertificateSkeleton />
          </View>
        ) : completedCourses.length === 0 ? (
          <View style={[styles.certsCard, styles.emptyCertsCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.butter, borderColor: colors.outline }]}>
              <Ionicons name="medal-outline" size={26} color={colors.butterInk} />
            </View>
            <Text style={[styles.emptyCertsText, { color: colors.foreground }]}>
              No certificates yet
            </Text>
            <Text style={[styles.emptyCertsSub, { color: colors.slate }]}>
              Complete a course to earn your certificate
            </Text>
            <MFButton title="Browse Courses" variant="navy" onPress={() => router.push("/(tabs)/courses")} style={{ marginTop: 6 }} />
          </View>
        ) : (
          <View style={[styles.certsCard, { backgroundColor: colors.card, borderColor: colors.outline }]}>
            {completedCourses.map((course, idx) => (
              <React.Fragment key={course.courseId}>
                <View style={styles.certRow}>
                  <View style={[styles.medalBox, { backgroundColor: colors.butter }]}>
                    <Ionicons name="medal" size={20} color={colors.butterInk} />
                  </View>

                  <View style={styles.certInfo}>
                    <Text style={[styles.certCourseTitle, { color: colors.foreground }]} numberOfLines={2}>
                      {course.courseTitle}
                    </Text>
                    <Text style={[styles.certDate, { color: colors.slate }]}>
                      Completed · {formatDate(course.completedAt)}
                    </Text>
                  </View>

                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {/* View Button */}
                    <Pressable
                      style={({ pressed }) => [styles.certBtn, { borderColor: colors.outline, backgroundColor: pressed ? colors.cloud : colors.card }]}
                      accessibilityRole="button"
                      accessibilityLabel={`View certificate for ${course.courseTitle}`}
                      onPress={() => {
                        handleMarkAsViewed(course.courseId);
                        router.push({
                          pathname: "/certificate",
                          params: {
                            courseId: course.courseId,
                            courseName: course.courseTitle,
                            studentName: user?.name ?? "",
                            completionDate: course.completedAt,
                            level: (course as any).level,
                            instructor: (course as any).instructor,
                          },
                        });
                      }}
                    >
                      <Ionicons name="eye-outline" size={16} color={colors.foreground} />
                    </Pressable>

                    {/* Download Button */}
                    <Pressable
                      style={({ pressed }) => [styles.certBtn, { borderColor: colors.outline, backgroundColor: pressed ? colors.line : colors.cloud }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Download certificate for ${course.courseTitle}`}
                      onPress={() => {
                        handleMarkAsViewed(course.courseId);
                        router.push({
                          pathname: "/certificate",
                          params: {
                            courseId: course.courseId,
                            courseName: course.courseTitle,
                            studentName: user?.name ?? "",
                            completionDate: course.completedAt,
                            autoDownload: "true",
                            level: (course as any).level,
                            instructor: (course as any).instructor,
                          },
                        });
                      }}
                    >
                      <Ionicons name="download-outline" size={16} color={colors.foreground} />
                    </Pressable>
                  </View>
                </View>
                {idx < completedCourses.length - 1 && (
                  <View style={[styles.menuDivider, { backgroundColor: colors.line }]} />
                )}
              </React.Fragment>
            ))}
          </View>
        )}
      </View>

      {/* Wishlist Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.slate }]} accessibilityRole="header">My Wishlist</Text>
        {wishlistLoading ? (
          <WishlistSkeleton />
        ) : wishlistProducts.length === 0 ? (
          <View style={[styles.certsCard, styles.emptyCertsCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.blush, borderColor: colors.outline }]}>
              <Ionicons name="heart-outline" size={26} color={colors.blushInk} />
            </View>
            <Text style={[styles.emptyCertsText, { color: colors.foreground }]}>
              Your wishlist is empty
            </Text>
            <Text style={[styles.emptyCertsSub, { color: colors.slate }]}>
              Tap the heart on a kit to save it here.
            </Text>
            <MFButton title="Browse kits" variant="navy" onPress={() => router.push("/(tabs)/store")} style={{ marginTop: 6 }} />
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingVertical: 4 }}
          >
            {wishlistProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ScrollView>
        )}
      </View>

      {appearanceSection}

      {/* Other Sections */}
      {otherSections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.slate }]} accessibilityRole="header">{section.title}</Text>
          <View style={[styles.menuCard, { backgroundColor: colors.card, borderColor: colors.outline }]}>
            {section.items.map((item, idx) => menuRow(item, idx, section.items.length))}
          </View>
        </View>
      ))}

      <Text style={[styles.version, { color: colors.slate }]}>
        {appVersion ? `MakersFlow v${appVersion} · ` : ""}Member since {user?.joinedDate}
      </Text>

      {/* Account Deletion Modal */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !isDeleting && setDeleteModalVisible(false)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.outline }]}>
            {deleteStep === "password" ? (
              <>
                <View style={styles.modalHeader}>
                  <Text style={[styles.modalTitle, { color: colors.foreground }]} accessibilityRole="header">Confirm account deletion</Text>
                  <Pressable
                    onPress={() => setDeleteModalVisible(false)}
                    disabled={isDeleting}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={24} color={colors.slate} />
                  </Pressable>
                </View>
                <Text style={[styles.modalSubtitle, { color: colors.slate }]}>
                  This permanently deletes your account and learning progress. Type DELETE to continue.
                </Text>

                <View style={[
                  styles.modalInput,
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    borderColor: deleteError ? colors.peachInk : colors.line,
                    backgroundColor: colors.card,
                    paddingHorizontal: 16,
                    paddingVertical: 0,
                    height: 52,
                  }
                ]}>
                  <TextInput
                    style={[{ color: colors.foreground, flex: 1, fontSize: 16, fontFamily: "Inter_400Regular" }]}
                    placeholder="Type DELETE"
                    placeholderTextColor={colors.slate}
                    autoCorrect={false}
                    accessibilityLabel="Type DELETE to confirm account deletion"
                    value={deletePassword}
                    onChangeText={setDeletePassword}
                    autoCapitalize="none"
                    editable={!isDeleting}
                  />
                </View>

                {deleteError ? <Text style={[styles.errorText, { color: colors.peachInk }]} accessibilityRole="alert">{deleteError}</Text> : null}

                <MFButton title="Continue" variant="navy" fullWidth onPress={handleVerifyPassword} loading={isDeleting} />
              </>
            ) : (
              <>
                <View style={styles.modalHeader}>
                  <Text style={[styles.modalTitle, { color: removeColor, flex: 1 }]} accessibilityRole="header">Permanently Delete Account?</Text>
                  <Pressable
                    onPress={() => setDeleteModalVisible(false)}
                    disabled={isDeleting}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={24} color={colors.slate} />
                  </Pressable>
                </View>
                <Text style={[styles.modalSubtitle, { color: colors.foreground }]}>
                  This action is <Text style={{ fontFamily: "Inter_600SemiBold" }}>irreversible</Text>. All your data, including progress, courses, and settings will be permanently removed from our servers.
                </Text>

                {deleteError ? <Text style={[styles.errorText, { color: colors.peachInk }]} accessibilityRole="alert">{deleteError}</Text> : null}

                <View style={styles.modalBtnRow}>
                  <MFButton
                    title="Cancel"
                    variant="secondary"
                    onPress={() => setDeleteModalVisible(false)}
                    disabled={isDeleting}
                    style={{ flex: 1 }}
                  />
                  <Pressable
                    style={[styles.modalBtnHalf, { backgroundColor: colors.destructive, borderColor: colors.outline, opacity: isDeleting ? 0.7 : 1 }]}
                    onPress={handleConfirmDelete}
                    disabled={isDeleting}
                    accessibilityRole="button"
                    accessibilityLabel="Yes, delete my account"
                    accessibilityState={{ disabled: isDeleting, busy: isDeleting }}
                  >
                    {isDeleting ? <ActivityIndicator color={colors.destructiveForeground} /> : <Text style={[styles.modalBtnHalfText, { color: colors.destructiveForeground }]}>Yes, Delete</Text>}
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  container: { flex: 1 },
  profileCard: {
    marginHorizontal: 20,
    borderRadius: 22,
    borderWidth: 2,
    padding: 20,
    alignItems: "center",
    marginBottom: 16,
    gap: 2,
  },
  avatarContainer: {
    position: "relative",
    marginBottom: 10,
  },
  avatarEditPen: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  avatarImage: { width: 76, height: 76, borderRadius: 38, borderWidth: 2 },
  initials: { fontSize: 28, fontFamily: "Fredoka_700Bold" },
  name: { fontSize: 22, fontFamily: "Fredoka_700Bold", marginBottom: 2 },
  email: { fontSize: 13, fontFamily: "Inter_400Regular", marginBottom: 8 },
  badges: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  badgeText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  statsRow: {
    marginHorizontal: 20,
    borderRadius: 18,
    borderWidth: 2,
    flexDirection: "row",
    paddingVertical: 16,
    marginBottom: 24,
  },
  stat: { flex: 1, alignItems: "center" },
  statNum: { fontSize: 22, fontFamily: "Fredoka_700Bold" },
  statLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", marginTop: 2 },
  statDivider: { width: 1.5 },
  section: { paddingHorizontal: 20, marginBottom: 20 },
  sectionTitle: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 8,
  },
  menuCard: { borderRadius: 18, borderWidth: 2, overflow: "hidden" },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  menuLabel: { flex: 1, fontSize: 16, fontFamily: "Inter_600SemiBold" },
  menuDivider: { height: 1, marginLeft: 66 },
  version: { textAlign: "center", fontSize: 12, fontFamily: "Inter_400Regular", paddingBottom: 8 },
  segment: { flexDirection: "row", borderRadius: 999, borderWidth: 1.5, padding: 4, gap: 4 },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 999,
  },
  segmentText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  segmentNote: { fontSize: 12, fontFamily: "Inter_400Regular", paddingHorizontal: 4 },

  achievementsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  achievementsTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  certCountBadge: {
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  certCountText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  certsCard: {
    borderRadius: 18,
    borderWidth: 2,
    overflow: "hidden",
  },
  emptyCertsCard: {
    padding: 24,
    alignItems: "center",
    gap: 6,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyCertsText: {
    fontSize: 17,
    fontFamily: "Fredoka_700Bold",
  },
  emptyCertsSub: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 18,
  },
  certRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  medalBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  certInfo: { flex: 1, gap: 3 },
  certCourseTitle: { fontSize: 15, fontFamily: "Fredoka_600SemiBold", lineHeight: 19 },
  certDate: { fontSize: 12, fontFamily: "Inter_400Regular" },
  certBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.6)",
    justifyContent: "center",
    padding: 20,
  },
  modalContent: {
    borderRadius: 24,
    borderWidth: 2,
    padding: 24,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  modalTitle: { fontSize: 20, fontFamily: "Fredoka_700Bold" },
  modalSubtitle: { fontSize: 15, fontFamily: "Inter_400Regular", lineHeight: 22, marginBottom: 20 },
  modalInput: {
    borderWidth: 2,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    marginBottom: 16,
  },
  errorText: { fontSize: 14, fontFamily: "Inter_500Medium", marginBottom: 16 },
  modalBtnRow: { flexDirection: "row", gap: 12 },
  modalBtnHalf: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnHalfText: { fontSize: 16, fontFamily: "Fredoka_600SemiBold" },
});