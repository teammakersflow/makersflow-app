import { coursePriceLabel } from "@/lib/courseAccess";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFavorites } from "@/context/FavoritesContext";
import { useColors } from "@/hooks/useColors";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { Chip, FilterChip } from "@/components/mf";

type TabKey = "favorites" | "watchLater" | "downloads";

// Redesign: website "Saved" page. Filter pills instead of underline tabs,
// outlined cards, theme colours. The saved lists and remove actions are
// unchanged (same FavoritesContext calls).
export default function FavoritesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const {
    favoriteCourses,
    watchLaterLessons,
    downloadedLessons,
    removeFromWatchLater,
    removeFavoriteCourse,
    removeDownloadedLesson,
  } = useFavorites();
  const [activeTab, setActiveTab] = useState<TabKey>("favorites");
  const removeColor = colors.isDark ? colors.orange : colors.destructive;

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "favorites", label: "Favorites", count: favoriteCourses.length },
    { key: "watchLater", label: "Watch later", count: watchLaterLessons.length },
    { key: "downloads", label: "Downloads", count: downloadedLessons.length },
  ];

  const thumb = (src: any, icon: React.ComponentProps<typeof Ionicons>["name"]) =>
    src ? (
      <Image
        source={typeof src === "string" ? { uri: src } : src}
        style={[styles.thumbnail, { borderColor: colors.line, backgroundColor: colors.cloud }]}
      />
    ) : (
      <View style={[styles.thumbnail, { backgroundColor: colors.cloud, borderColor: colors.line, alignItems: "center", justifyContent: "center" }]}>
        <Ionicons name={icon} size={24} color={colors.slate} />
      </View>
    );

  const actionBtn = (
    icon: React.ComponentProps<typeof Ionicons>["name"],
    color: string,
    label: string,
    onPress: () => void,
  ) => (
    <Pressable
      style={({ pressed }) => [styles.removeButton, { borderColor: colors.line, backgroundColor: pressed ? colors.cloud : colors.card }]}
      onPress={(e) => {
        e.stopPropagation();
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      <Ionicons name={icon} size={18} color={color} />
    </Pressable>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Saved" />

      {/* Tab Selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={styles.tabSelector}
        accessibilityRole="tablist"
      >
        {tabs.map((t) => (
          <FilterChip
            key={t.key}
            label={t.count > 0 ? `${t.label} (${t.count})` : t.label}
            selected={activeTab === t.key}
            onPress={() => setActiveTab(t.key)}
          />
        ))}
      </ScrollView>

      <ScrollView
        contentContainerStyle={{
          padding: 20,
          paddingTop: 8,
          paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 100,
          flexGrow: 1,
        }}
        showsVerticalScrollIndicator={false}
      >
        {activeTab === "favorites" ? (
          favoriteCourses.length === 0 ? (
            <EmptyState
              icon="heart-outline"
              title="No favorites yet"
              message="Tap the heart icon on any course to save it here."
              actionLabel="Browse courses"
              onAction={() => router.push("/(tabs)/courses")}
              tint="blush"
              style={styles.empty}
            />
          ) : (
            <View style={styles.list}>
              {favoriteCourses.map((fav) => {
                const label = coursePriceLabel({ isFree: fav.isFree, price: fav.price });
                return (
                  <Pressable
                    key={fav.courseId}
                    style={({ pressed }) => [styles.item, { backgroundColor: pressed ? colors.cloud : colors.card, borderColor: colors.outline }]}
                    onPress={() =>
                      router.push({
                        pathname: "/course/[id]",
                        params: { id: fav.courseId },
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`${fav.courseTitle}, ${label}`}
                  >
                    {thumb(fav.courseThumbnail, "book-outline")}
                    <View style={styles.info}>
                      {fav.category ? (
                        <Text style={[styles.overline, { color: colors.slate }]} numberOfLines={1}>
                          {fav.category}
                        </Text>
                      ) : null}
                      <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={2}>
                        {fav.courseTitle}
                      </Text>
                      <Chip label={label} tint={label === "Free" ? "sprout" : "butter"} style={{ alignSelf: "flex-start", marginTop: 2 }} />

                      {/* C-5: courses cannot be bought in-app; the add-to-cart action for courses was removed. */}
                    </View>
                    {actionBtn("heart", colors.orange, `Remove ${fav.courseTitle} from favorites`, () => removeFavoriteCourse(fav.courseId))}
                  </Pressable>
                );
              })}
            </View>
          )
        ) : activeTab === "watchLater" ? (
          watchLaterLessons.length === 0 ? (
            <EmptyState
              icon="bookmark-outline"
              title="No saved lessons"
              message="Save lessons while watching to find them here later."
              tint="ice"
              style={styles.empty}
            />
          ) : (
            <View style={styles.list}>
              {watchLaterLessons.map((lesson) => (
                <Pressable
                  key={lesson.lessonId}
                  style={({ pressed }) => [styles.item, { backgroundColor: pressed ? colors.cloud : colors.card, borderColor: colors.outline }]}
                  onPress={() =>
                    router.push({
                      pathname: "/course/learn",
                      params: { courseId: lesson.courseId, lessonId: lesson.lessonId },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${lesson.lessonTitle}, from ${lesson.courseTitle}`}
                >
                  {thumb(lesson.courseThumbnail, "play-outline")}
                  <View style={styles.info}>
                    <Text style={[styles.overline, { color: colors.slate }]} numberOfLines={1}>
                      {lesson.courseTitle}
                    </Text>
                    <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={2}>
                      {lesson.lessonTitle}
                    </Text>
                  </View>
                  {actionBtn("bookmark", colors.teal, `Remove ${lesson.lessonTitle} from Watch later`, () => removeFromWatchLater(lesson.lessonId))}
                </Pressable>
              ))}
            </View>
          )
        ) : downloadedLessons.length === 0 ? (
          <EmptyState
            icon="download-outline"
            title="No downloads"
            message="Download lessons to watch them offline."
            tint="mint"
            style={styles.empty}
          />
        ) : (
          <View style={styles.list}>
            {downloadedLessons.map((lesson) => (
              <Pressable
                key={lesson.lessonId}
                style={({ pressed }) => [styles.item, { backgroundColor: pressed ? colors.cloud : colors.card, borderColor: colors.outline }]}
                onPress={() =>
                  router.push({
                    pathname: "/course/learn",
                    params: { courseId: lesson.courseId, lessonId: lesson.lessonId },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`${lesson.lessonTitle}, from ${lesson.courseTitle}, downloaded`}
              >
                {thumb(lesson.courseThumbnail, "download-outline")}
                <View style={styles.info}>
                  <Text style={[styles.overline, { color: colors.slate }]} numberOfLines={1}>
                    {lesson.courseTitle}
                  </Text>
                  <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={2}>
                    {lesson.lessonTitle}
                  </Text>
                </View>
                {actionBtn("trash-outline", removeColor, `Delete download of ${lesson.lessonTitle}`, () => removeDownloadedLesson(lesson.lessonId))}
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabSelector: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  empty: { flex: 1, paddingVertical: 60 },
  list: {
    gap: 12,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 18,
    borderWidth: 2,
    gap: 12,
  },
  thumbnail: {
    width: 72,
    height: 72,
    borderRadius: 12,
    borderWidth: 1,
  },
  info: {
    flex: 1,
    gap: 4,
  },
  overline: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  title: {
    fontSize: 15,
    fontFamily: "Fredoka_600SemiBold",
    lineHeight: 19,
  },
  removeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});