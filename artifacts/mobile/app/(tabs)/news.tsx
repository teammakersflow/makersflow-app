import React, { useRef, useState, useCallback } from "react";
import { Platform, ScrollView, StyleSheet, Text, View, ActivityIndicator, RefreshControl } from "react-native";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NewsCard } from "@/components/NewsCard";
import { SearchBar } from "@/components/SearchBar";
import { fetchAllNews, type NewsArticle } from "@/services/newsService";
import { useColors } from "@/hooks/useColors";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";

export default function NewsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState("");
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedOnce = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  // A failed load must not look like "No results found".
  const [loadError, setLoadError] = useState(false);

  const loadNews = useCallback(async () => {
    try {
      const data = await fetchAllNews();
      // Always mirror the server so admin-deleted articles disappear too.
      setNews(data);
      setLoadError(false);
    } catch (err) {
      console.error('[NewsScreen] Error loading news:', err);
      setLoadError(true);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
      hasLoadedOnce.current = true;
    }
  }, []);

  // BUG FIX: news was fetched once per app launch (useEffect []), so articles
  // added or deleted in the admin panel never appeared/disappeared until the
  // app restarted. Refetch every time the tab gains focus + pull-to-refresh.
  useFocusEffect(
    useCallback(() => {
      loadNews();
    }, [loadNews])
  );

  const retry = () => {
    setRefreshing(true);
    loadNews();
  };

  const query = search.trim().toLowerCase();
  const filtered = news.filter(
    (n) =>
      n.title.toLowerCase().includes(query) ||
      n.category.toLowerCase().includes(query)
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Redesign: shared large header; the cart button now opens the cart
          (it used to open the Kits tab). News is reached from Home, so it has
          a back button. */}
      <ScreenHeader title="News" variant="large" subtitle="Updates from the MakersFlow team" cart />
      <View style={{ paddingHorizontal: 20, paddingBottom: 4 }}>
        <SearchBar value={search} onChangeText={setSearch} placeholder="Search news" />
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.teal} />
          <Text style={{ marginTop: 12, fontSize: 14, color: colors.slate, fontFamily: "Inter_500Medium" }}>Loading news…</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.list,
            { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 100 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={retry}
              tintColor={colors.teal}
              colors={[colors.teal]}
            />
          }
        >
          {loadError && news.length > 0 && (
            <View style={{ marginBottom: 14 }}>
              <LoadErrorNotice
                message="Couldn't refresh the news. Showing what was loaded before."
                onRetry={retry}
                retrying={refreshing}
              />
            </View>
          )}
          {loadError && news.length === 0 ? (
            <LoadErrorNotice
              variant="card"
              message="We couldn't load the news. Please try again."
              onRetry={retry}
              retrying={refreshing}
            />
          ) : filtered.length === 0 ? (
            query ? (
              <EmptyState
                icon="search-outline"
                title="No matching news"
                message={`Nothing matches "${search.trim()}". Try another word.`}
                actionLabel="Clear search"
                onAction={() => setSearch("")}
                style={styles.empty}
              />
            ) : (
              <EmptyState
                icon="newspaper-outline"
                title="No news yet"
                message="Updates from the MakersFlow team will show up here."
                tint="butter"
                style={styles.empty}
              />
            )
          ) : (
            filtered.map((item) => <NewsCard key={item.id} item={item} />)
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingHorizontal: 20, paddingTop: 14, flexGrow: 1 },
  empty: { flex: 1, paddingVertical: 50 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
});