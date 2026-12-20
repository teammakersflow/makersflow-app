import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Dimensions,
  FlatList,
  ImageBackground,
  RefreshControl,
  Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SCREEN_WIDTH = Dimensions.get("window").width;
const CARD_WIDTH = (SCREEN_WIDTH - 48) / 2;
// Card width + the CourseCard's right margin (8px since the sticker redesign)
const SNAP_INTERVAL = CARD_WIDTH + 8;
import { CourseCard } from "@/components/CourseCard";
import { SectionHeader } from "@/components/SectionHeader";
import { WatchlistCard } from "@/components/WatchlistCard";
import { ProductCard } from "@/components/ProductCard";
import { HomeSkeleton } from "@/components/SkeletonLoader";
import { HeaderCartButton, HeaderIconButton, useHeaderTopPad } from "@/components/ScreenHeader";
import { MFButton, Overline, StatTile, Sticker, type Tint } from "@/components/mf";
import { useAuth } from "@/context/AuthContext";
import { Product } from "@/data/mockData";
import { useColors } from "@/hooks/useColors";
import { useProgress } from "@/context/ProgressContext";
import { homeRepository, EMPTY_HOME_DATA } from "@/repositories/homeRepository";
import { useNetwork } from "@/context/NetworkContext";
import { useTabSwipe } from "@/hooks/useTabSwipe";
import { getProgressVersion } from "@/lib/courseCompletion";
import { notificationService } from "@/services/notificationService";
import { announcementService } from "@/services/announcementService";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { classifyApiError, loadErrorMessage, type ApiErrorKind } from "@/lib/apiErrorKind";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** Tinted icon circle used across the Home cards. */
function TintIcon({ icon, tint, size = 48 }: { icon: IconName; tint: Tint; size?: number }) {
  const c = useColors();
  return (
    <View
      style={[
        styles.tintIcon,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: c[tint], borderColor: c.outline },
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.46)} color={c[`${tint}Ink` as const]} />
    </View>
  );
}

const CATEGORY_DETAILS: { name: string; icon: IconName; desc: string; tint: Tint }[] = [
  { name: "Robotics", icon: "construct-outline", desc: "Build and program smart robots", tint: "peach" },
  { name: "IoT", icon: "wifi-outline", desc: "Connect devices to the cloud", tint: "mint" },
  { name: "Coding", icon: "code-slash-outline", desc: "Logic, syntax and app building", tint: "ice" },
  { name: "Embedded Systems", icon: "hardware-chip-outline", desc: "Microcontrollers and sensors", tint: "butter" },
];

function CategoryGrid({ onCategoryPress }: { onCategoryPress: (category: string) => void }) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      <SectionHeader
        title="Browse by category"
        onSeeAll={() => onCategoryPress("all")}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryCardsScroll}
      >
        {CATEGORY_DETAILS.map((cat) => (
          <Sticker
            key={cat.name}
            onPress={() => onCategoryPress(cat.name)}
            accessibilityLabel={`Explore ${cat.name}`}
            style={styles.catCardOuter}
            contentStyle={styles.catCard}
          >
            <TintIcon icon={cat.icon} tint={cat.tint} size={52} />
            <Text style={[styles.catCardName, { color: colors.foreground }]} numberOfLines={1}>
              {cat.name}
            </Text>
            <Text style={[styles.catCardDesc, { color: colors.slate }]} numberOfLines={2}>
              {cat.desc}
            </Text>
            <View style={styles.catCardLink}>
              <Text style={[styles.catCardLinkText, { color: colors.teal }]}>Explore</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.teal} />
            </View>
          </Sticker>
        ))}
      </ScrollView>
    </View>
  );
}

/** Quick links, as on the website Dashboard. */
function FeatureActionCards() {
  const colors = useColors();
  const actions: { title: string; sub: string; icon: IconName; tint: Tint; target: string }[] = [
    {
      title: "My courses",
      sub: "Pick up where you left off",
      icon: "book-outline",
      tint: "mint",
      target: "/(tabs)/courses",
    },
    {
      title: "Browse kits",
      sub: "Hands-on kits for your projects",
      icon: "bag-handle-outline",
      tint: "peach",
      target: "/(tabs)/store",
    },
    {
      title: "My progress",
      sub: "Streaks, lessons and certificates",
      icon: "trophy-outline",
      tint: "butter",
      target: "/(tabs)/progress",
    },
  ];

  return (
    <View style={styles.featureCardsSection}>
      {actions.map((act) => (
        <Sticker
          key={act.title}
          onPress={() => router.push(act.target as any)}
          accessibilityLabel={act.title}
          contentStyle={styles.featureActionCard}
          radius={18}
        >
          <TintIcon icon={act.icon} tint={act.tint} size={44} />
          <View style={styles.featureCardContent}>
            <Text style={[styles.featureCardTitle, { color: colors.foreground }]}>{act.title}</Text>
            <Text style={[styles.featureCardSub, { color: colors.slate }]} numberOfLines={1}>
              {act.sub}
            </Text>
          </View>
          <View style={[styles.featureCardArrowBtn, { borderColor: colors.outline }]}>
            <Ionicons name="chevron-forward" size={16} color={colors.foreground} />
          </View>
        </Sticker>
      ))}
    </View>
  );
}

function HeroResumeCard({ item }: { item: any }) {
  const colors = useColors();
  if (!item) return null;

  // "% completed" is the course's progress; the resume lesson itself may be
  // new (0% watched) when the learner just finished the previous lesson.
  const pct = item.courseProgress ?? item.videoProgress?.watchedPercentage ?? 0;
  const roundedPct = Math.min(100, Math.max(0, Math.round(pct)));

  return (
    <Sticker style={styles.heroResumeOuter} contentStyle={styles.heroResumeCard}>
      <View style={styles.heroResumeHeaderRow}>
        <View style={[styles.heroResumeBadge, { backgroundColor: colors.mint }]}>
          <Ionicons name="play-circle" size={14} color={colors.mintInk} />
          <Text style={[styles.heroResumeBadgeText, { color: colors.mintInk }]}>Continue learning</Text>
        </View>
        <Text style={[styles.heroResumePctText, { color: colors.slate }]}>{roundedPct}% done</Text>
      </View>

      <View style={styles.heroResumeBodyRow}>
        <View style={[styles.heroResumeImageContainer, { borderColor: colors.outline }]}>
          <Image
            source={
              item.courseThumbnail
                ? typeof item.courseThumbnail === "string"
                  ? { uri: item.courseThumbnail }
                  : item.courseThumbnail
                : require("@/assets/images/courses/course_robotics.webp")
            }
            style={styles.heroResumeImage}
          />
        </View>

        <View style={styles.heroResumeTextContent}>
          <Text style={[styles.heroResumeCourseTitle, { color: colors.foreground }]} numberOfLines={1}>
            {item.courseTitle}
          </Text>
          <Text style={[styles.heroResumeLessonTitle, { color: colors.slate }]} numberOfLines={1}>
            Lesson: {item.moduleTitle}
          </Text>

          <View
            style={[styles.heroResumeProgressTrack, { backgroundColor: colors.cloud }]}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: roundedPct }}
          >
            <View style={[styles.heroResumeProgressFill, { width: `${roundedPct}%` as any, backgroundColor: colors.teal }]} />
          </View>
        </View>
      </View>

      <MFButton
        title="Resume lesson"
        fullWidth
        icon={<Ionicons name="play" size={16} color={colors.onOrange} />}
        onPress={async () => {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          router.push({
            pathname: "/course/learn",
            params: { courseId: item.courseId, moduleId: item.moduleId, lessonId: item.lessonId ?? item.moduleId },
          });
        }}
      />
    </Sticker>
  );
}

interface GuestWelcomeCardProps {
  colors: any;
  onSignIn: () => void;
  onBrowseCourses: () => void;
}

function GuestWelcomeCard({ colors, onSignIn, onBrowseCourses }: GuestWelcomeCardProps) {
  return (
    <Sticker style={styles.guestOuter} contentStyle={styles.guestCard}>
      <TintIcon icon="sparkles" tint="mint" size={64} />
      <Text style={[styles.guestTitle, { color: colors.foreground }]}>Welcome to MakersFlow</Text>
      <Text style={[styles.guestSubtitleText, { color: colors.slate }]}>
        Log in to track your progress, earn certificates, and continue where you left off.
      </Text>
      <View style={styles.guestActions}>
        <MFButton title="Log in" onPress={onSignIn} fullWidth />
        <MFButton title="Browse courses" variant="secondary" onPress={onBrowseCourses} fullWidth />
      </View>
    </Sticker>
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { panHandlers, SwipeIndicator } = useTabSwipe("/(tabs)");
  const { user, isOffline } = useAuth();
  const { addReconnectListener } = useNetwork();
  const { watchlist } = useProgress();
  const sortedWatchlist = useMemo(() => {
    return [...watchlist].sort(
      (a, b) => new Date(b.lastWatchedAt || 0).getTime() - new Date(a.lastWatchedAt || 0).getTime()
    );
  }, [watchlist]);
  const currentTime = useMemo(() => new Date(), []);
  const scrollViewRef = useRef<ScrollView>(null);
  const [popularCoursesY, setPopularCoursesY] = useState(0);

  const [courses, setCourses] = useState<any[]>([]);
  const [enrolledCourses, setEnrolledCourses] = useState<any[]>([]);
  const [popularCourses, setPopularCourses] = useState<any[]>([]);
  const [popularKits, setPopularKits] = useState<Product[]>([]);
  const [learningStreak, setLearningStreak] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedOnce = useRef(false);
  const [promotions, setPromotions] = useState<any[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  // The banner list's real width (measured), so every slide is exactly one page.
  const [bannerWidth, setBannerWidth] = useState(SCREEN_WIDTH);
  const bannerFlatListRef = useRef<any>(null);
  const { refreshProgress } = useProgress();
  // Latest function without making loadData depend on it (it changes on every
  // provider render, which would re-run the focus/sign-in effects).
  const refreshProgressRef = useRef(refreshProgress);
  refreshProgressRef.current = refreshProgress;
  // Home's OWN progress load failed (a background/context failure does not
  // put an error on Home when Home's data loaded).
  const [progressError, setProgressError] = useState(false);
  const [progressErrorKind, setProgressErrorKind] = useState<ApiErrorKind | undefined>(undefined);
  // At least one real progress result has been shown (not just the zeros
  // the screen starts with).
  const [hasProgressData, setHasProgressData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [longestStreak, setLongestStreak] = useState(0);
  const [totalLessonsCompleted, setTotalLessonsCompleted] = useState(0);
  const [totalHoursLearned, setTotalHoursLearned] = useState(0);
  const [categories, setCategories] = useState<string[]>([]);

  // Debounce ref — prevents rapid reconnect events from triggering repeated refreshes
  const reconnectDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Single repository call — screen does not know data origin ─────────────
  const loadedProgressVersion = useRef(getProgressVersion());
  // Only the newest load may update the screen (an older, slower load that hit
  // HTTP 429 must not overwrite a newer success).
  const homeLoadGeneration = useRef(0);
  // The user id the private data was last loaded for (dedupes the first-focus
  // load and the sign-in effect, which used to both run at startup).
  const loadedForUserRef = useRef<string | null>(null);
  /**
   * isRefreshing: bypass Home's saved repository cache.
   * kind: 'user' = pull-to-refresh / Retry (also skips the short shared
   *   progress cache); 'initial' = first load for this user (the progress
   *   context loads itself on sign-in, so it is not reloaded here);
   *   'auto' = reconnect / progress changed elsewhere.
   */
  const loadData = useCallback(async (isRefreshing = false, kind: 'initial' | 'auto' | 'user' = 'auto') => {
    const gen = ++homeLoadGeneration.current;
    const isLatest = () => gen === homeLoadGeneration.current;
    // Recorded before any await so a quick refocus during this load does not
    // start a second one.
    loadedProgressVersion.current = getProgressVersion();
    if (user?.id) loadedForUserRef.current = user.id;
    if (!isRefreshing) setIsLoading(true);
    // A user refresh forces ONE progress request per course (the context
    // refresh below); Home's own repository load then reuses anything fetched
    // since this moment instead of forcing a second request per course.
    const refreshStartedAt = Date.now();
    try {
      if (kind !== 'initial') {
        await refreshProgressRef.current({ force: kind === 'user' }).catch(() => {});
      }

      const result = await homeRepository.get(
        user?.id,
        isOffline,
        isRefreshing,
        (bgData) => {
          if (!isLatest()) return;
          setEnrolledCourses(bgData.progress.enrolledCourses);
          setLearningStreak(bgData.progress.learningStreak);
          setLongestStreak(bgData.progress.longestStreak);
          setTotalLessonsCompleted(bgData.progress.totalLessonsCompleted);
          setTotalHoursLearned(bgData.progress.totalHoursLearned);
          setUnreadNotifCount(bgData.unreadNotifCount);
        },
        kind === 'user' ? { freshSince: refreshStartedAt } : {},
      );
      if (!isLatest()) return;
      const data = result.data;

      setPromotions(data.promotions);
      setCourses(data.courses);
      setPopularCourses(data.popularCourses);
      setPopularKits(data.popularKits as Product[]);
      // A failed progress request with nothing saved must not replace the
      // stats with zeros; keep what is shown and flag the error.
      const progressFailed = !!result.error && !!user?.id;
      setProgressError(progressFailed);
      setProgressErrorKind(progressFailed ? result.errorKind : undefined);
      if (!progressFailed || data.progress.enrolledCourses.length > 0) {
        setEnrolledCourses(data.progress.enrolledCourses);
        setLearningStreak(data.progress.learningStreak);
        setLongestStreak(data.progress.longestStreak);
        setTotalLessonsCompleted(data.progress.totalLessonsCompleted);
        setTotalHoursLearned(data.progress.totalHoursLearned);
        setHasProgressData(true);
      }
      setUnreadNotifCount(data.unreadNotifCount);
    } catch (err) {
      console.error('[Home] loadData error:', err);
      if (user?.id && isLatest()) {
        setProgressError(true);
        setProgressErrorKind(classifyApiError(err));
      }
    } finally {
      // Always reset; a newer load may still be running and will reset again.
      if (isLatest()) setIsLoading(false);
    }
  }, [user?.id, isOffline]);

  // ── Reconnect listener with debounce (prevents rapid refresh storms) ──────
  useEffect(() => {
    const unsubscribe = addReconnectListener(() => {
      if (reconnectDebounceRef.current) clearTimeout(reconnectDebounceRef.current);
      reconnectDebounceRef.current = setTimeout(() => {
        loadData(true);
      }, 1500);
    });
    return () => {
      unsubscribe();
      if (reconnectDebounceRef.current) clearTimeout(reconnectDebounceRef.current);
    };
  }, [addReconnectListener, loadData]);

  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedOnce.current) {
        hasLoadedOnce.current = true;   // mark loaded so we never show the skeleton again
        // Skip if the sign-in effect already loaded for this user (either effect
        // can run first): exactly one startup load.
        if (!(user?.id && loadedForUserRef.current === user.id)) {
          loadData(false, 'initial'); // first load — show skeleton
        }
      } else if (loadedProgressVersion.current !== getProgressVersion()) {
        // Progress or enrollments changed elsewhere (e.g. a course was just
        // finished): reload so the stats are current.
        loadData(true);
      }
      // Otherwise no background refresh on focus — data stays cached in memory
      // User can pull-to-refresh manually if they want fresh data
    }, [loadData])
  );

  // Unread count for the bell, refreshed every time Home is shown so it drops
  // after the learner reads their notifications (moved here from Profile).
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) {
        setUnreadNotifCount(0);
        return;
      }
      let active = true;
      (async () => {
        try {
          const lastSeen = await AsyncStorage.getItem('announcements_last_seen');
          const [unreadCount, broadcast] = await Promise.all([
            notificationService.getUnreadCount().catch(() => 0),
            announcementService.getActiveAnnouncements().catch(() => []),
          ]);
          const unreadBroadcasts = broadcast.filter(
            (a: any) => !lastSeen || new Date(a.created_at) > new Date(lastSeen),
          ).length;
          if (active) setUnreadNotifCount(unreadCount + unreadBroadcasts);
        } catch {
          /* keep the last known count */
        }
      })();
      return () => { active = false; };
    }, [user?.id])
  );

  // ── FIX: reload once the signed-in user resolves ──────────────────────────
  // On a cold start this screen often mounts before Supabase has restored the
  // session, so the first loadData() ran with user?.id === undefined.
  // homeRepository.get() then took its logged-out path and returned
  // EMPTY_PROGRESS — 0 courses, 0 completed, 0% — and because hasLoadedOnce was
  // already true nothing ever re-fetched. The stats sat at zero until a manual
  // pull-to-refresh. Watch for the id arriving and load the private data then.
  // (loadedForUserRef is set by loadData, so when the first-focus load already
  // ran for this user this effect does nothing: one startup load, not two.)
  useEffect(() => {
    const uid = user?.id ?? null;
    if (!uid) {
      loadedForUserRef.current = null;
      return;
    }
    if (loadedForUserRef.current === uid) return;
    // Bypass any logged-out cache entry written earlier.
    loadData(true, 'initial');
  }, [user?.id, loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    // User-initiated: fetch fresh progress (still shared, still rate-limit aware).
    await loadData(true, 'user');
    setRefreshing(false);
  };

  useEffect(() => {
    setActiveBannerIndex(0);
    if (promotions.length > 0) {
      bannerFlatListRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [promotions.length]);

  useEffect(() => {
    if (promotions.length <= 1) return;

    const timer = setInterval(() => {
      const safeCurrent = Math.min(activeBannerIndex, promotions.length - 1);
      const nextIndex = (safeCurrent + 1) % promotions.length;
      setActiveBannerIndex(nextIndex);
      bannerFlatListRef.current?.scrollToOffset({
        offset: nextIndex * bannerWidth,
        animated: true,
      });
    }, 4000);

    return () => clearInterval(timer);
  }, [activeBannerIndex, promotions.length, bannerWidth]);

  const handleBannerScroll = (event: any) => {
    const slideSize = event.nativeEvent.layoutMeasurement.width;
    const index = Math.round(event.nativeEvent.contentOffset.x / slideSize);
    if (index !== activeBannerIndex) {
      setActiveBannerIndex(index);
    }
  };

  // Failed with nothing loaded yet: show "–", not zeros that look real.
  const statsUnknown = progressError && !hasProgressData;
  // Current status is live (isCompleted, backend lesson rule). completedAt is
  // only the first-completion date: after an admin adds lessons it stays set
  // while the course is In Progress. Entries cached by an older build have no
  // isCompleted and fall back to 100%.
  const completedCount = enrolledCourses.filter((p) =>
    typeof p.isCompleted === "boolean" ? p.isCompleted : p.progress === 100,
  ).length;
  const avgProgress =
    enrolledCourses.length > 0
      ? Math.round(
          enrolledCourses.reduce((sum, p) => sum + p.progress, 0) / enrolledCourses.length
        )
      : 0;

  const topPad = useHeaderTopPad();

  if (isLoading) {
    return <HomeSkeleton />;
  }

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return "Good morning";
    if (hour >= 12 && hour < 17) return "Good afternoon";
    if (hour >= 17 && hour < 21) return "Good evening";
    return "Good night";
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]} {...panHandlers}>
      <SwipeIndicator />
      {/* Fixed Header */}
      <View style={[styles.fixedHeader, { backgroundColor: colors.background, paddingTop: topPad + 12, borderBottomColor: colors.line }]}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Overline>{getGreeting()}</Overline>
            <Text style={[styles.userName, { color: colors.foreground }]} numberOfLines={1} accessibilityRole="header">
              {user?.name ?? "Maker"}
            </Text>
          </View>
          <View style={styles.headerButtons}>
            <HeaderIconButton
              icon="newspaper-outline"
              onPress={() => router.push("/(tabs)/news")}
              accessibilityLabel="News and updates"
            />
            <HeaderIconButton
              icon="notifications-outline"
              onPress={() => router.push("/notifications")}
              accessibilityLabel="Notifications"
              badge={unreadNotifCount}
            />
            <HeaderCartButton />
          </View>
        </View>
      </View>

      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={{ paddingTop: 20, paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.orange]} tintColor={colors.teal} />
        }
      >

      {/* Guest Welcome Card or User Stats */}
      {!user ? (
        <GuestWelcomeCard
          colors={colors}
          onSignIn={() => router.push("/(auth)/login")}
          onBrowseCourses={() => {
            scrollViewRef.current?.scrollTo({ y: popularCoursesY, animated: true });
          }}
        />
      ) : (
        <>
          {/* Stats: three tiles, as on the website Dashboard */}
          <View style={styles.statsRow}>
            <StatTile style={styles.statTile} value={statsUnknown ? "–" : String(enrolledCourses.length)} label="Enrolled" />
            <StatTile style={styles.statTile} value={statsUnknown ? "–" : String(completedCount)} label="Completed" />
            <StatTile style={styles.statTile} value={statsUnknown ? "–" : `${avgProgress}%`} label="Avg. progress" />
          </View>

          {progressError && (
            <View style={{ marginHorizontal: 20, marginTop: -8, marginBottom: 20 }}>
              <LoadErrorNotice
                message={loadErrorMessage(progressErrorKind, !statsUnknown)}
                onRetry={onRefresh}
                retrying={refreshing}
              />
            </View>
          )}

          {/* Learning streak and other learning numbers */}
          <StreakCarousel
            learningStreak={learningStreak}
            longestStreak={longestStreak}
            totalLessonsCompleted={totalLessonsCompleted}
            totalHoursLearned={totalHoursLearned}
            colors={colors}
          />

          {/* Hero Resume Card for Most Recent Active Course */}
          {user && sortedWatchlist.length > 0 && (
            <HeroResumeCard item={sortedWatchlist[0]} />
          )}

          {/* Quick links */}
          <FeatureActionCards />
        </>
      )}

      {/* Banner Carousel */}
      {promotions.length > 0 && (
        <View style={styles.promoSection}>
          <FlatList
            ref={bannerFlatListRef}
            data={promotions}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handleBannerScroll}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 0 && w !== bannerWidth) setBannerWidth(w);
            }}
            keyExtractor={(item) => String(item.id)}
            // Each slide is exactly one page wide (the card plus 20px padding
            // each side). The old math used the card width, so the auto-advance
            // stopped short and cut the banner off on the left and right.
            getItemLayout={(_, index) => ({
              length: bannerWidth,
              offset: bannerWidth * index,
              index,
            })}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  const target = item.link ?? item.action_url;
                  if (target) router.push(target);
                }}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                style={[styles.promoCardWrapper, { width: bannerWidth }]}
              >
                <ImageBackground
                  source={{ uri: item.image_url }}
                  style={[styles.promoCard, { borderColor: colors.outline }]}
                  imageStyle={{ borderRadius: 18 }}
                >
                  <View style={styles.promoOverlay}>
                    <Text style={styles.promoTitle}>{item.title}</Text>
                    {item.subtitle && <Text style={styles.promoSubtitle}>{item.subtitle}</Text>}
                    <View style={styles.promoBadge}>
                      <Text style={styles.promoBadgeText}>Learn more</Text>
                      <Ionicons name="arrow-forward" size={14} color="#0F172A" />
                    </View>
                  </View>
                </ImageBackground>
              </Pressable>
            )}
          />
          <View style={styles.dotsContainer}>
            {promotions.map((_, idx) => (
              <View
                key={idx}
                style={[
                  styles.dot,
                  {
                    backgroundColor: idx === activeBannerIndex ? colors.teal : colors.line,
                    width: idx === activeBannerIndex ? 18 : 8,
                  },
                ]}
              />
            ))}
          </View>
        </View>
      )}

      {/* Other In-Progress Courses */}
      {user && sortedWatchlist.length > 1 && (
        <View style={styles.section}>
          <SectionHeader 
            title="In progress" 
            subtitle={`${sortedWatchlist.length - 1} other course${sortedWatchlist.length - 1 > 1 ? 's' : ''} in progress`}
            onSeeAll={() => router.push("/(tabs)/courses")} 
          />
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carouselContent}
          >
            {sortedWatchlist.slice(1).map((item: any) => (
              <WatchlistCard key={`${item.courseId}-${item.moduleId}`} item={item} />
            ))}
          </ScrollView>
        </View>
      )}

      {/* Popular Courses Section */}
      {popularCourses.length > 0 && (
        <View 
          style={styles.section}
          onLayout={(e) => setPopularCoursesY(e.nativeEvent.layout.y)}
        >
          <SectionHeader 
            title="Popular courses" 
            onSeeAll={() => router.push("/(tabs)/courses")} 
          />
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carouselContent}
            snapToInterval={SNAP_INTERVAL}
            decelerationRate="fast"
          >
            {popularCourses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </ScrollView>
        </View>
      )}

      {/* Category cards */}
      <CategoryGrid
        onCategoryPress={(cat) => {
          if (cat === "all") {
            router.push({
              pathname: "/(tabs)/search",
              params: { query: "" }
            });
          } else {
            router.push({
              pathname: "/(tabs)/search",
              params: { category: cat }
            });
          }
        }}
      />

      {/* Popular Kits Section */}
      {popularKits.length > 0 && (
        <View style={styles.section}>
          <SectionHeader 
            title="Popular kits" 
            onSeeAll={() => router.push({ pathname: "/(tabs)/store", params: { category: "Physical Kits" } })} 
          />
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carouselContent}
            snapToInterval={SNAP_INTERVAL}
            decelerationRate="fast"
          >
            {popularKits.map((product) => (
              <ProductCard key={product.id} product={product} variant="flat" />
            ))}
          </ScrollView>
        </View>
      )}

      {/* Ecosystem of MakersFlow */}
      <View style={styles.section}>
        <SectionHeader title="The MakersFlow family" />
        <Sticker style={styles.ecosystemOuter} contentStyle={styles.ecosystemCard}>
          <View style={styles.ecosystemHeader}>
            <TintIcon icon="apps-outline" tint="ice" size={44} />
            <Text style={[styles.ecosystemTitle, { color: colors.foreground }]}>Our partners and brands</Text>
          </View>
          <Text style={[styles.ecosystemDescription, { color: colors.slate }]}>
            Discover the brands and partners that make up the MakersFlow ecosystem.
          </Text>
          <View style={styles.brandsContainer}>
            <View style={[styles.brandPlaceholder, { backgroundColor: colors.cloud, borderColor: colors.line }]}>
              <Image
                source={require('@/assets/images/partners/Flow Logo Gradient- v2.webp')}
                style={{ width: '100%', height: '100%', resizeMode: 'cover' }}
                accessibilityLabel="FLOW logo"
              />
            </View>
            <View style={[styles.brandPlaceholder, { backgroundColor: colors.cloud, borderColor: colors.line }]}>
              <Image
                source={require('@/assets/images/partners/foundation_logo.png')}
                style={{ width: '100%', height: '100%', resizeMode: 'cover' }}
                accessibilityLabel="Foundation logo"
              />
            </View>
          </View>
        </Sticker>
      </View>
      </ScrollView>
    </View>
  );
}

interface StreakCarouselProps {
  learningStreak: number;
  longestStreak: number;
  totalLessonsCompleted: number;
  totalHoursLearned: number;
  colors: any;
}

/**
 * Swipeable cards with the learner's real numbers: current streak, best
 * streak, lessons done and hours learned. (The old decorative mini bar chart
 * is gone: its bars were fixed shapes, not data.)
 */
function StreakCarousel({
  learningStreak,
  longestStreak,
  totalLessonsCompleted,
  totalHoursLearned,
  colors,
}: StreakCarouselProps) {
  const [activeStreakIndex, setActiveStreakIndex] = useState(0);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const streakData: { id: string; title: string; value: string; label: string; icon: IconName; tint: Tint }[] = [
    {
      id: "current_streak",
      title: "Learning streak",
      value: plural(learningStreak, "day", "days"),
      icon: "flame",
      tint: "peach",
      label: learningStreak > 0 ? "Keep it going: learn today to add a day." : "Finish a lesson today to start a streak.",
    },
    {
      id: "longest_streak",
      title: "Longest streak",
      value: plural(longestStreak, "day", "days"),
      icon: "trophy",
      tint: "butter",
      label: "Your personal best",
    },
    {
      id: "lessons_completed",
      title: "Lessons completed",
      value: plural(totalLessonsCompleted, "lesson", "lessons"),
      icon: "checkmark-done",
      tint: "mint",
      label: "Across all your courses",
    },
    {
      id: "hours_learned",
      title: "Learning time",
      value: `${totalHoursLearned} hrs`,
      icon: "time",
      tint: "ice",
      label: "Time spent in lessons",
    },
  ];

  const [slideW, setSlideW] = useState(SCREEN_WIDTH);
  return (
    <View style={styles.carouselSection}>
      <FlatList
        data={streakData}
        horizontal
        pagingEnabled
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && w !== slideW) setSlideW(w);
        }}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const slideSize = e.nativeEvent.layoutMeasurement.width;
          const index = Math.round(e.nativeEvent.contentOffset.x / slideSize);
          setActiveStreakIndex(index);
        }}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={[styles.streakCardWrapper, { width: slideW }]}>
            <Sticker contentStyle={styles.streakCard}>
              <TintIcon icon={item.icon} tint={item.tint} size={60} />
              <View style={styles.streakContent}>
                <Text style={[styles.streakTitle, { color: colors.teal }]}>{item.title.toUpperCase()}</Text>
                <Text style={[styles.streakValue, { color: colors.foreground }]}>{item.value}</Text>
                <Text style={[styles.streakLabel, { color: colors.slate }]} numberOfLines={2}>{item.label}</Text>
              </View>
            </Sticker>
          </View>
        )}
      />
      <View style={styles.streakDotsContainer}>
        {streakData.map((_, idx) => (
          <View
            key={idx}
            style={[
              styles.streakDot,
              {
                backgroundColor: idx === activeStreakIndex ? colors.teal : colors.line,
                width: idx === activeStreakIndex ? 18 : 8,
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  fixedHeader: {
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  scrollView: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    gap: 12,
  },
  headerText: { flex: 1, minWidth: 0, gap: 2 },
  userName: { fontSize: 26, lineHeight: 32, fontFamily: "Fredoka_700Bold" },
  headerButtons: {
    flexDirection: "row",
    gap: 10,
  },
  tintIcon: {
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },

  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 24,
  },
  statTile: { flex: 1, padding: 12, alignItems: "center" },

  promoSection: {
    marginBottom: 32,
  },
  promoCardWrapper: {
    paddingHorizontal: 20,
    height: 168,
  },
  promoCard: {
    flex: 1,
    height: 168,
    justifyContent: "flex-end",
    borderRadius: 20,
    borderWidth: 2,
    overflow: "hidden",
  },
  promoOverlay: {
    padding: 16,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    flex: 1,
    justifyContent: "flex-end",
    gap: 4,
  },
  promoTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    lineHeight: 26,
    fontFamily: "Fredoka_700Bold",
  },
  promoSubtitle: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  promoBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  promoBadgeText: {
    color: "#0F172A",
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  dotsContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  section: { marginBottom: 32 },
  carouselContent: { paddingLeft: 20, paddingRight: 20 },

  categoryCardsScroll: {
    paddingLeft: 20,
    paddingRight: 20,
    gap: 12,
  },
  catCardOuter: { width: 168 },
  catCard: {
    padding: 16,
    alignItems: "center",
  },
  catCardName: {
    fontSize: 16,
    fontFamily: "Fredoka_600SemiBold",
    marginTop: 12,
    marginBottom: 4,
    textAlign: "center",
  },
  catCardDesc: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    marginBottom: 12,
    height: 32,
    lineHeight: 16,
  },
  catCardLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  catCardLinkText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },

  ecosystemOuter: { marginHorizontal: 20 },
  ecosystemCard: {
    padding: 20,
  },
  ecosystemHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  ecosystemTitle: {
    flex: 1,
    fontSize: 18,
    fontFamily: "Fredoka_700Bold",
  },
  ecosystemDescription: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    lineHeight: 20,
    marginBottom: 20,
  },
  brandsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  brandPlaceholder: {
    width: 100,
    height: 80,
    borderRadius: 14,
    borderWidth: 2,
    overflow: "hidden",
  },
  carouselSection: {
    marginBottom: 24,
  },
  streakCardWrapper: {
    width: SCREEN_WIDTH,
    paddingHorizontal: 20,
  },
  streakCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 18,
    gap: 16,
  },
  streakContent: {
    flex: 1,
    gap: 2,
  },
  streakTitle: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.6,
  },
  streakValue: {
    fontSize: 26,
    lineHeight: 32,
    fontFamily: "Fredoka_700Bold",
  },
  streakLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: "Inter_400Regular",
  },
  streakDotsContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
  },
  streakDot: {
    height: 8,
    borderRadius: 4,
  },

  guestOuter: { marginHorizontal: 20, marginBottom: 28 },
  guestCard: {
    padding: 24,
    alignItems: "center",
  },
  guestTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: "Fredoka_700Bold",
    marginTop: 14,
    marginBottom: 8,
    textAlign: "center",
  },
  guestSubtitleText: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  guestActions: {
    gap: 10,
    width: "100%",
  },

  // Quick links
  featureCardsSection: {
    marginHorizontal: 20,
    gap: 10,
    marginBottom: 32,
  },
  featureActionCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 14,
  },
  featureCardContent: {
    flex: 1,
  },
  featureCardTitle: {
    fontSize: 16,
    fontFamily: "Fredoka_600SemiBold",
    marginBottom: 2,
  },
  featureCardSub: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  featureCardArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },

  // Continue learning card
  heroResumeOuter: {
    marginHorizontal: 20,
    marginBottom: 24,
  },
  heroResumeCard: {
    padding: 16,
  },
  heroResumeHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  heroResumeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroResumeBadgeText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  heroResumePctText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  heroResumeBodyRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  heroResumeImageContainer: {
    width: 64,
    height: 64,
    borderRadius: 14,
    borderWidth: 2,
    overflow: "hidden",
    marginRight: 14,
  },
  heroResumeImage: {
    width: "100%",
    height: "100%",
  },
  heroResumeTextContent: {
    flex: 1,
  },
  heroResumeCourseTitle: {
    fontSize: 17,
    fontFamily: "Fredoka_700Bold",
    marginBottom: 2,
  },
  heroResumeLessonTitle: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    marginBottom: 10,
  },
  heroResumeProgressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
    width: "100%",
  },
  heroResumeProgressFill: {
    height: "100%",
    borderRadius: 4,
  },
});