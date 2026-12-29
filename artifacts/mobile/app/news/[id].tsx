import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams, Stack } from "expo-router";
import React, { useState, useEffect, useCallback } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View, ActivityIndicator, Share } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchNewsById, type NewsArticle } from "@/services/newsService";
import { useColors } from "@/hooks/useColors";
import { ScreenHeader, useHeaderTopPad } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { Chip } from "@/components/mf";

const goBackToNews = () => {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace("/(tabs)/news");
  }
};

export default function NewsDetailScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const topPad = useHeaderTopPad();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<NewsArticle | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // "Not found" (the article doesn't exist) and "couldn't load" (network or
  // server error) are different: only the second one can be retried.
  const [loadError, setLoadError] = useState(false);

  const loadArticle = useCallback(async () => {
    // Before, a missing id returned here without ending the loading state,
    // so the spinner never stopped.
    if (!id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const article = await fetchNewsById(id);
      setItem(article);
      setLoadError(false);
    } catch (err) {
      console.error('[NewsDetailScreen] Error loading article:', err);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadArticle();
  }, [loadArticle]);

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ScreenHeader title="News" onBack={goBackToNews} />
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator size="large" color={colors.teal} />
          <Text style={{ marginTop: 12, fontSize: 14, color: colors.slate, fontFamily: "Inter_500Medium" }}>Loading article…</Text>
        </View>
      </View>
    );
  }

  if (!item) {
    // Before: plain "Article not found." text with no way back.
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ScreenHeader title="News" onBack={goBackToNews} />
        {loadError ? (
          <View style={{ padding: 16 }}>
            <LoadErrorNotice
              variant="card"
              message="We couldn't load this article. Please try again."
              onRetry={loadArticle}
            />
          </View>
        ) : (
          <EmptyState
            icon="newspaper-outline"
            title="Article not found"
            message="It may have been removed. See the latest news instead."
            actionLabel="Go to News"
            onAction={() => router.replace("/(tabs)/news")}
            tint="butter"
            style={{ flex: 1, paddingVertical: 60 }}
          />
        )}
      </View>
    );
  }

  const handleShare = async () => {
    try {
      await Share.share({
        title: item.title,
        message: `Check out "${item.title}" on MakersFlow!\n\nOpen in app: makersflow://news/${id}\n\nDownload MakersFlow: https://play.google.com/store/apps/details?id=com.makersflow.app`,
      });
    } catch (error) {
      console.error("[NewsDetail] Error sharing article:", error);
    }
  };

  const imageSource = typeof item.thumbnail === "string" ? { uri: item.thumbnail } : item.thumbnail;
  const showSummary =
    !!item.summary && !item.content.trim().startsWith(item.summary.replace("...", "").trim());

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: true, fullScreenGestureEnabled: false }} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 110 : insets.bottom + 110 }}
      >
        <View style={[styles.imageContainer, { backgroundColor: colors.cloud, borderBottomColor: colors.outline }]}>
          {imageSource ? <Image source={imageSource} style={styles.image} /> : null}
          <Pressable
            style={[styles.backCircle, { top: topPad + 8, backgroundColor: colors.card, borderColor: colors.outline }]}
            onPress={goBackToNews}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={6}
          >
            <Ionicons name="arrow-back" size={20} color={colors.foreground} />
          </Pressable>
        </View>

        <View style={styles.content}>
          <Chip label={item.category} tint="mint" style={{ alignSelf: "flex-start" }} />
          <Text style={[styles.title, { color: colors.foreground }]} accessibilityRole="header">
            {item.title}
          </Text>

          <View style={styles.metaRow}>
            <Ionicons name="person-outline" size={13} color={colors.slate} />
            <Text style={[styles.meta, { color: colors.slate }]}>{item.author}</Text>
            <Text style={[styles.metaDot, { color: colors.slate }]}>·</Text>
            <Ionicons name="calendar-outline" size={13} color={colors.slate} />
            <Text style={[styles.meta, { color: colors.slate }]}>{item.date}</Text>
            <Text style={[styles.metaDot, { color: colors.slate }]}>·</Text>
            <Ionicons name="time-outline" size={13} color={colors.slate} />
            <Text style={[styles.meta, { color: colors.slate }]}>{item.readTime}</Text>
          </View>

          {/* Render summaryBox ONLY IF summary is a distinct excerpt, not a duplicate prefix of content */}
          {showSummary ? (
            <View style={[styles.summaryBox, { backgroundColor: colors.mint, borderColor: colors.outline }]}>
              <Text style={[styles.summaryText, { color: colors.foreground }]}>
                {item.summary}
              </Text>
            </View>
          ) : null}

          <Text style={[styles.body, { color: colors.bodySlate }]} selectable>
            {item.content}
          </Text>

          {item.tags.length > 0 && (
            <View style={styles.tags}>
              {item.tags.map((tag) => (
                <View key={tag} style={[styles.tag, { backgroundColor: colors.cloud, borderColor: colors.line }]}>
                  <Text style={[styles.tagText, { color: colors.slate }]}>#{tag}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Share button */}
      <Pressable
        style={({ pressed }) => [
          styles.shareFab,
          {
            backgroundColor: colors.orange,
            borderColor: colors.outline,
            bottom: insets.bottom + 16,
            transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
          },
        ]}
        onPress={handleShare}
        accessibilityRole="button"
        accessibilityLabel="Share this article"
      >
        <Ionicons name="share-social-outline" size={20} color={colors.onOrange} />
        <Text style={[styles.shareText, { color: colors.onOrange }]}>Share</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  imageContainer: { position: "relative", height: 240, borderBottomWidth: 2 },
  image: { width: "100%", height: "100%", resizeMode: "cover" },
  backCircle: {
    position: "absolute",
    left: 16,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 26, lineHeight: 32, fontFamily: "Fredoka_700Bold" },
  metaRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  meta: { fontSize: 12, fontFamily: "Inter_500Medium" },
  metaDot: { fontSize: 12, marginHorizontal: 2 },
  summaryBox: { borderWidth: 2, borderRadius: 16, padding: 14 },
  summaryText: { fontSize: 15, fontFamily: "Inter_600SemiBold", lineHeight: 22 },
  body: { fontSize: 16, lineHeight: 26, fontFamily: "Inter_400Regular" },
  tags: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 8 },
  tag: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  tagText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  shareFab: {
    position: "absolute",
    right: 20,
    height: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
    borderWidth: 2,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  shareText: { fontSize: 15, fontFamily: "Fredoka_600SemiBold" },
});