import { Feather, Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useRef, useCallback, useState, useEffect } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { apiRequest } from "@/lib/auth/apiClient";
import { getCourseModules } from "@/services/courseDataProvider";
import { fetchEnrolledCourses, fetchMyEnrollmentRows } from "@/services/enrollmentService";
import { earnedCertificatesNotCurrentlyCompleted, type EarnedCertificateEntry } from "@/lib/certificateEntries";
import { fetchCourseProgress } from "@/lib/progressStorage";
import { fetchMyCertificatesStrict, type Certificate } from "@/services/certificateService";
import { resolveCompletionDate } from "@/lib/courseCompletion";
import { TEXT_STYLES, TYPOGRAPHY } from "@/constants/typography";
import { AchievementsSkeleton } from "@/components/SkeletonLoader";

interface CompletedCourse {
  courseId: string;
  courseTitle: string;
  completedAt: string | null;
  level?: string;
  instructor?: string;
  certificateNumber?: string;
}

export default function AchievementsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [completedCourses, setCompletedCourses] = useState<CompletedCourse[]>([]);
  const [issuedCertificates, setIssuedCertificates] = useState<Certificate[]>([]);
  const [earnedCertificates, setEarnedCertificates] = useState<EarnedCertificateEntry[]>([]);
  const [leaderboard, setLeaderboard] = useState<Array<{ id: string; name: string }>>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedOnce = useRef(false);

  const [viewedCerts, setViewedCerts] = useState<string[]>([]);
  const [longestStreak, setLongestStreak] = useState(0);

  useEffect(() => {
    let isMounted = true;
    const loadViewedAndLeaderboard = async () => {
      setLeaderboardLoading(true);
      try {
        const stored = await AsyncStorage.getItem("viewed_certificates");
        if (stored && isMounted) setViewedCerts(JSON.parse(stored));

        // Fetch Leaderboard from Backend /leaderboard
        try {
          const lbRes = await apiRequest<any>('/leaderboard');
          const lbData = lbRes?.data ?? (Array.isArray(lbRes) ? lbRes : []);
          if (Array.isArray(lbData) && isMounted) {
            const mapped = lbData.map((item: any, idx: number) => ({
              id: item.user_id || String(idx + 1),
              name: item.name || "MakersFlow Learner",

            }));
            setLeaderboard(mapped.slice(0, 10));
          }
        } catch (lbErr) {
          console.warn('[Achievements] Error loading leaderboard from backend:', lbErr);
          if (isMounted) {
            setLeaderboard([]);
          }
        }
      } catch (err) {
        console.error("Error loading leaderboard:", err);
      } finally {
        if (isMounted) setLeaderboardLoading(false);
      }
    };
    loadViewedAndLeaderboard();
    return () => { isMounted = false; };
  }, [user?.id]);

  useEffect(() => {
    let isMounted = true;

    const loadStreak = async () => {
      if (!user?.id) {
        setLongestStreak(0);
        return;
      }

      try {
        const streakRes = await apiRequest<any>('/streaks/me');
        const streakData = streakRes?.data ??
          (streakRes && typeof streakRes.longest_streak === "number" ? streakRes : null);
        const value = Number(streakData?.longest_streak ?? 0);

        if (isMounted) {
          setLongestStreak(Number.isFinite(value) && value > 0 ? value : 0);
        }
      } catch (error) {
        console.warn("[Achievements] Could not load streak data:", error);
        if (isMounted) setLongestStreak(0);
      }
    };

    loadStreak();
    return () => {
      isMounted = false;
    };
  }, [user?.id]);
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

  useFocusEffect(
    useCallback(() => {
      async function loadCompletedCourses() {
        if (!user?.id) {
          setCompletedCourses([]);
          setIssuedCertificates([]);
          setEarnedCertificates([]);
          setIsLoading(false);
          hasLoadedOnce.current = false;
          return;
        }
        if (!hasLoadedOnce.current) setIsLoading(true);
        try {
          // Certificate issue dates are the stable "first completed" dates.
          const certIssuedAt = new Map<string, string>();
          let certificates: Certificate[] = [];
          try {
            certificates = await fetchMyCertificatesStrict();
            setIssuedCertificates(certificates);
            certificates.forEach((c) => certIssuedAt.set(String(c.course_id), c.issued_at));
          } catch (certificateError) {
            console.error("[Achievements] certificate loading error:", certificateError);
          }

          const validEnrollments = await fetchEnrolledCourses(user.id);
          const results: CompletedCourse[] = [];

          for (const enr of validEnrollments) {
            const courseId = String(enr.course_id || enr.courses?.id);
            const courseTitle = (enr.courses as any)?.title ?? "Unknown Course";
            const level = (enr.courses as any)?.level;
            const instructor = undefined;

            // Status is live (current lessons); completed_at alone never means
            // "completed now" (an admin may have added lessons since).
            const prog = await fetchCourseProgress(user.id, courseId);
            if (prog.isCompleted) {
              results.push({
                courseId,
                courseTitle,
                // FIRST completion date: enrollments.completed_at (stamped once),
                // else the certificate issue date, else the last lesson date.
                completedAt: resolveCompletionDate({
                  enrollmentCompletedAt: enr.completed_at,
                  certificateIssuedAt: certIssuedAt.get(courseId),
                  lessonCompletedAt: prog.completedAt,
                }),
                level,
                instructor,
              });
            }
          }

          setCompletedCourses(results);
          // Certificates earned for courses that are not complete right now
          // (lessons added since): real title and first-completion date.
          setEarnedCertificates(
            earnedCertificatesNotCurrentlyCompleted(
              certificates,
              results.map((r) => r.courseId),
              await fetchMyEnrollmentRows().catch(() => validEnrollments),
            ),
          );
        } catch (err) {
          console.error("[Achievements] error:", err);
        } finally {
          setIsLoading(false);
          hasLoadedOnce.current = true;
        }
      }
      loadCompletedCourses();
    }, [user?.id])
  );

  const certificateCourses: CompletedCourse[] = [
    ...completedCourses.map((course) => {
      const certificate = issuedCertificates.find(
        (item) => String(item.course_id) === course.courseId
      );
      return {
        ...course,
        certificateNumber: certificate?.certificate_number,
      };
    }),
    // Earned certificates whose course is In Progress again stay listed with
    // their real title and original date (never revoked or re-issued).
    ...earnedCertificates
      .filter((entry) => !completedCourses.some((course) => course.courseId === entry.courseId))
      .map((entry) => ({
        courseId: entry.courseId,
        courseTitle: entry.courseTitle,
        completedAt: entry.completedAt,
        level: entry.level,
        certificateNumber: entry.certificateNumber,
      })),
  ];

  const formatDate = (iso: string | null) => {
    if (!iso) return "Completion date unavailable";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "Completion date unavailable";
    return date.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  const badges = [
    { id: "1", title: "First Steps", description: "Completed 1st course", icon: "trophy", unlocked: completedCourses.length >= 1 },
    { id: "2", title: "Scholar", description: "Completed 3 courses", icon: "medal", unlocked: completedCourses.length >= 3 },
    { id: "3", title: "Streak Master", description: "Maintained a streak", icon: "flash", unlocked: longestStreak > 0 },
    { id: "4", title: "Perfect Score", description: "Got 100% on a quiz", icon: "ribbon", unlocked: false },
    { id: "5", title: "LMS Champion", description: "Completed 5 courses", icon: "school", unlocked: completedCourses.length >= 5 },
  ];

  const earnedBadgesCount = badges.filter(b => b.unlocked).length;
  const totalBadgesCount = badges.length;

  const progressPercent = Math.min((completedCourses.length / 3) * 100, 100);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/(tabs)/profile");
          }}
          style={styles.backBtn}
        >
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.headerTitle, TEXT_STYLES.pageTitle, { color: colors.foreground, fontSize: 18 }]}>
          Achievements
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {isLoading ? (
        <AchievementsSkeleton />
      ) : (
        <ScrollView
          contentContainerStyle={{
            padding: 20,
            gap: 20,
            paddingBottom: Platform.OS === "web" ? 80 : insets.bottom + 80,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Deep Sea Stat Card */}
          <LinearGradient
            colors={[colors.primary, colors.deepSeaDark]}
            style={styles.statsCard}
          >
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>BADGES</Text>
              <Text style={styles.statValue}>{earnedBadgesCount}/{totalBadgesCount}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>COURSES</Text>
              <Text style={styles.statValue}>{completedCourses.length}</Text>
            </View>
          </LinearGradient>

          {/* Progress Bar */}
          <View style={[styles.progressCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.progressHeader}>
              <Text style={[styles.progressTitle, TEXT_STYLES.cardTitle, { color: colors.foreground }]}>Next Rank Progress</Text>
              <Text style={[styles.progressText, TEXT_STYLES.label, { color: colors.primary }]}>{Math.round(progressPercent)}%</Text>
            </View>
            <View style={[styles.progressBarTrack, { backgroundColor: colors.muted }]}>
              <View style={[styles.progressBarFill, { width: `${Math.max(progressPercent, 5)}%`, backgroundColor: colors.primary }]} />
            </View>
          </View>

          {/* Badges Section */}
          <Text style={[styles.sectionTitle, TEXT_STYLES.sectionTitle, { color: colors.foreground }]}>Badges</Text>
          <View style={styles.badgesGrid}>
            {badges.map((badge) => {
              if (badge.unlocked) {
                return (
                  <View key={badge.id} style={styles.badgeItem}>
                    <LinearGradient
                      colors={[colors.accent, colors.accent]}
                      style={styles.badgeIconCircle}
                    >
                      <Ionicons name={badge.icon as any} size={28} color={colors.primary} />
                    </LinearGradient>
                    <Text style={[styles.badgeName, TEXT_STYLES.cardTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {badge.title}
                    </Text>
                    <Text style={[styles.badgeDesc, TYPOGRAPHY.caption, { color: colors.mutedForeground }]} numberOfLines={2}>
                      {badge.description}
                    </Text>
                  </View>
                );
              } else {
                return (
                  <View key={badge.id} style={[styles.badgeItem, { opacity: 0.4 }]}>
                    <View style={[styles.badgeIconCircle, { backgroundColor: colors.muted }]}>
                      <Ionicons name={badge.icon as any} size={28} color={colors.slate} />
                      <View style={[styles.lockOverlay, { backgroundColor: "rgba(0,0,0,0.1)" }]}>
                        <Ionicons name="lock-closed" size={14} color="#FFF" />
                      </View>
                    </View>
                    <Text style={[styles.badgeName, TEXT_STYLES.cardTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {badge.title}
                    </Text>
                    <Text style={[styles.badgeDesc, TYPOGRAPHY.caption, { color: colors.mutedForeground }]} numberOfLines={2}>
                      {badge.description}
                    </Text>
                  </View>
                );
              }
            })}
          </View>

          {/* Leaderboard Section */}
          <Text style={[styles.sectionTitle, TEXT_STYLES.sectionTitle, { color: colors.foreground, marginTop: 24 }]}>
            Top Learners Leaderboard
          </Text>
          <View style={[styles.leaderboardCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {leaderboardLoading ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ padding: 16 }} />
            ) : leaderboard.length === 0 ? (
              <Text style={{ color: colors.mutedForeground, textAlign: "center", padding: 16 }}>
                Leaderboard is currently unavailable.
              </Text>
            ) : (
              leaderboard.map((item, idx) => {
                const isMe = item.id === user?.id;
                const medalColors = ["#F59E0B", "#94A3B8", "#D97706"];
                return (
                  <View
                    key={item.id || idx}
                    style={[
                      styles.leaderboardRow,
                      isMe && { backgroundColor: colors.mint },
                      idx < leaderboard.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                    ]}
                  >
                    <View style={styles.rankBadge}>
                      {idx < 3 ? (
                        <Ionicons name="trophy" size={16} color={medalColors[idx]} />
                      ) : (
                        <Text style={[styles.rankNum, { color: colors.mutedForeground }]}>#{idx + 1}</Text>
                      )}
                    </View>
                    <Text style={[styles.leaderName, { color: isMe ? colors.primary : colors.foreground, fontWeight: isMe ? "700" : "500" }]} numberOfLines={1}>
                      {item.name} {isMe ? "(You)" : ""}
                    </Text>
                  </View>
                );
              })
            )}
          </View>

          {/* Certificates Section */}
          <Text style={[styles.sectionTitle, TEXT_STYLES.sectionTitle, { color: colors.foreground, marginTop: 24 }]}>Certificates</Text>

          {certificateCourses.length === 0 ? (
            <View style={[styles.emptyCertCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Feather name="award" size={48} color={colors.mutedForeground} style={{ opacity: 0.3 }} />
              <Text style={[styles.emptyTitle, TEXT_STYLES.cardTitle, { color: colors.foreground }]}>
                No certificates yet
              </Text>
              <Text style={[styles.emptySubtitle, TEXT_STYLES.description, { color: colors.mutedForeground }]}>
                Complete a course to earn your first certificate!
              </Text>
              <Pressable
                style={[styles.exploreBtn, { backgroundColor: colors.primary }]}
                onPress={() => router.push("/(tabs)/courses")}
              >
                <Text style={[styles.exploreBtnText, TEXT_STYLES.button, { color: colors.primaryForeground, fontSize: 13 }]}>Browse Courses</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ gap: 16 }}>
              {certificateCourses.map((course) => (
                <View
                  key={course.courseId}
                  style={[styles.certCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={[styles.certIconBg, { backgroundColor: colors.accent }]}>
                    <Feather name="award" size={24} color={colors.sunshine} />
                  </View>

                  <View style={styles.certBody}>
                    <Text style={[styles.certTitle, TEXT_STYLES.cardTitle, { color: colors.foreground }]} numberOfLines={2}>
                      {course.courseTitle}
                    </Text>
                    <Text style={[styles.certDate, TYPOGRAPHY.caption, { color: colors.mutedForeground }]}>
                      Completed · {formatDate(course.completedAt)}
                    </Text>

                    <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                      {/* View Button */}
                      <Pressable
                        style={[styles.viewCertBtn, { backgroundColor: colors.primary, marginTop: 0 }]}
                        onPress={() => {
                          handleMarkAsViewed(course.courseId);
                          router.push({
                            pathname: "/certificate",
                            params: {
                              courseId: course.courseId,
                              courseName: course.courseTitle,
                              studentName: user?.name ?? "",
                              completionDate: course.completedAt ?? '',
                              certNumber: course.certificateNumber ?? "",
                              level: (course as any).level,
                              instructor: (course as any).instructor,
                            },
                          });
                        }}
                      >
                        <Feather name="eye" size={12} color={colors.primaryForeground} style={{ marginRight: 4 }} />
                        <Text style={[styles.viewCertText, TEXT_STYLES.label, { color: colors.primaryForeground, fontSize: 12 }]}>View</Text>
                      </Pressable>

                      {/* Download Button */}
                      <Pressable
                        style={[styles.viewCertBtn, { backgroundColor: colors.primary, marginTop: 0 }]}
                        onPress={() => {
                          handleMarkAsViewed(course.courseId);
                          router.push({
                            pathname: "/certificate",
                            params: {
                              courseId: course.courseId,
                              courseName: course.courseTitle,
                              studentName: user?.name ?? "",
                              completionDate: course.completedAt ?? '',
                              certNumber: course.certificateNumber ?? "",
                              autoDownload: "true",
                              level: (course as any).level,
                              instructor: (course as any).instructor,
                            },
                          });
                        }}
                      >
                        <Feather name="download" size={12} color={colors.primaryForeground} style={{ marginRight: 4 }} />
                        <Text style={[styles.viewCertText, TEXT_STYLES.label, { color: colors.primaryForeground, fontSize: 12 }]}>Download</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontWeight: "700",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
  },
  statsCard: {
    flexDirection: "row",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
  },
  statCol: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  statLabel: {
    color: "rgba(255, 255, 255, 0.7)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "800",
  },
  statDivider: {
    width: 1,
    height: "100%",
    backgroundColor: "rgba(255, 255, 255, 0.2)",
  },
  progressCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  progressTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  progressText: {
    fontSize: 14,
    fontWeight: "700",
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 4,
  },
  badgesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 12,
  },
  badgeItem: {
    width: "47%",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E6EDF0",
    gap: 6,
  },
  badgeIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  lockOverlay: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeName: {
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 4,
  },
  badgeDesc: {
    fontSize: 11,
    textAlign: "center",
  },
  emptyCertCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 18,
  },
  exploreBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    marginTop: 4,
  },
  exploreBtnText: {
    fontWeight: "700",
  },
  certCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    flexDirection: "row",
    gap: 14,
    alignItems: "flex-start",
  },
  certIconBg: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  certBody: {
    flex: 1,
    gap: 4,
  },
  certTitle: {
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 18,
  },
  certDate: {
    fontSize: 12,
  },
  viewCertBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginTop: 6,
  },
  viewCertText: {
    fontWeight: "700",
  },
  leaderboardCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    marginTop: 8,
  },
  leaderboardRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rankBadge: {
    width: 28,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  rankNum: {
    fontSize: 12,
    fontWeight: "700",
  },
  leaderName: {
    flex: 1,
    fontSize: 14,
  },
  xpBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  xpText: {
    fontSize: 12,
    fontWeight: "700",
  },
});
