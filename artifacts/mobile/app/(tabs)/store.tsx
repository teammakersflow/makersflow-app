import { isPhysicalStoreProduct } from "@/constants/commerce";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Alert,
  Share,
  RefreshControl,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ProductCard } from "@/components/ProductCard";
import { SearchBar } from "@/components/SearchBar";
import { ProductCardSkeleton } from "@/components/SkeletonLoader";
import { EmptyState } from "@/components/EmptyState";
import { HeaderIconButton, ScreenHeader } from "@/components/ScreenHeader";
import { FilterChip } from "@/components/mf";
import { Product } from "@/data/mockData";
import { useColors } from "@/hooks/useColors";
import { storeRepository } from "@/repositories/storeRepository";
import { useAuth } from "@/context/AuthContext";
import { useNetwork } from "@/context/NetworkContext";
import { useTabSwipe } from "@/hooks/useTabSwipe";

export default function StoreScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { panHandlers, SwipeIndicator } = useTabSwipe("/(tabs)/store");
  const { isOffline } = useAuth();
  const { addReconnectListener } = useNetwork();

  // Debounce ref — prevents rapid reconnect events from triggering repeated refreshes
  const reconnectDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasLoadedOnce = useRef(false);

  const handleShare = async () => {
    try {
      await Share.share({
        title: "MakersFlow Kits",
        message: `Check out the MakersFlow kits!\n\nOpen in app: makersflow://store\n\nDownload MakersFlow: https://play.google.com/store/apps/details?id=com.makersflow.app`,
      });
    } catch (error) {
      console.error("[StoreShare] Share failed error:", error);
    }
  };
  const params = useLocalSearchParams<{ category?: string }>();
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState(params.category || "All");

  useEffect(() => {
    if (params.category) {
      setActiveCategory(params.category);
    }
  }, [params.category]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadProducts = useCallback(async (isRefreshing = false) => {
    if (!isRefreshing && !hasLoadedOnce.current) setIsLoading(true);
    try {
      const result = await storeRepository.get(isOffline, isRefreshing);
      setProducts(result.data.products);
      hasLoadedOnce.current = true;
    } catch (err) {
      console.error('[Store] loadProducts error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isOffline]);

  // ── Reconnect listener with debounce (prevents rapid refresh storms) ──────
  useEffect(() => {
    const unsubscribe = addReconnectListener(() => {
      if (reconnectDebounceRef.current) clearTimeout(reconnectDebounceRef.current);
      reconnectDebounceRef.current = setTimeout(() => {
        loadProducts(true);
      }, 1500);
    });
    return () => {
      unsubscribe();
      if (reconnectDebounceRef.current) clearTimeout(reconnectDebounceRef.current);
    };
  }, [addReconnectListener, loadProducts]);

  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedOnce.current) {
        loadProducts(false); // first load only — cached after that
      }
      // No refetch on tab switch — use pull-to-refresh for fresh data
    }, [loadProducts])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadProducts(true);
    setRefreshing(false);
  };

  // C-5: only physical products are sellable in-app (cached lists may predate the filter).
  const sellable = products.filter((p) => isPhysicalStoreProduct(p as any));

  const storeCategories = [
    "All",
    ...Array.from(new Set(sellable.map((p) => p.subcategory).filter(Boolean))),
  ];

  // A category from a link that no kit uses shows all kits, not an empty
  // "nothing found" screen.
  const currentCategory = storeCategories.includes(activeCategory) ? activeCategory : "All";

  const filtered = sellable.filter((p) => {
    const matchSearch = p.title.toLowerCase().includes(search.toLowerCase());
    const matchCat = currentCategory === "All" || p.subcategory === currentCategory;
    return matchSearch && matchCat;
  });
  const isFiltering = !!search || currentCategory !== "All";

  const handleAddedToCart = useCallback(() => {
    if (Platform.OS === "web") {
      Alert.alert("Added to cart", "Item has been added to your cart");
    }
  }, []);

  const handleClearSearch = () => {
    setSearch("");
    setActiveCategory("All");
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]} {...panHandlers}>
      <SwipeIndicator />
      <ScreenHeader
        variant="large"
        back={false}
        title="Kits"
        subtitle="Real parts for real projects. Pick a kit that matches your course and start building."
        cart
        right={
          <HeaderIconButton icon="share-social-outline" onPress={handleShare} accessibilityLabel="Share kits" />
        }
      />
      <View style={styles.filters}>
        <View style={{ paddingHorizontal: 20 }}>
          <SearchBar value={search} onChangeText={setSearch} placeholder="Search kits" />
        </View>
        {/* Only when kits have more than one real category to choose from */}
        {storeCategories.length > 2 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
            {storeCategories.map((cat) => (
              <FilterChip
                key={cat}
                label={cat}
                selected={currentCategory === cat}
                onPress={() => setActiveCategory(cat)}
              />
            ))}
          </ScrollView>
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.orange]} tintColor={colors.teal} />
        }
      >
        {isLoading ? (
          <View style={styles.section}>
            <View style={styles.gridContainer}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={styles.gridItem}>
                  <ProductCardSkeleton width="100%" style={{ marginRight: 0 }} />
                </View>
              ))}
            </View>
          </View>
        ) : sellable.length === 0 ? (
          <EmptyState
            icon="cube-outline"
            tint="peach"
            title="No kits yet"
            message="New kits are on the way. Pull down to check again."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="search"
            tint="ice"
            title="No kits match"
            message="Try another word or category."
            actionLabel="Show all kits"
            onAction={handleClearSearch}
          />
        ) : (
          <View style={styles.section}>
            <Text style={[styles.count, { color: colors.slate }]}>
              {isFiltering
                ? `${filtered.length} ${filtered.length === 1 ? "kit" : "kits"} found`
                : `${filtered.length} ${filtered.length === 1 ? "kit" : "kits"}`}
            </Text>
            <View style={styles.gridContainer}>
              {filtered.map((p) => (
                <View key={p.id} style={styles.gridItem}>
                  <ProductCard product={p} onAddedToCart={handleAddedToCart} gridMode variant="flat" />
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filters: { paddingBottom: 8, gap: 12 },
  categories: { paddingHorizontal: 20, gap: 8 },
  section: { paddingTop: 12, marginBottom: 24 },
  count: { fontSize: 14, fontFamily: "Inter_500Medium", marginBottom: 12, paddingHorizontal: 20 },
  gridContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 16,
    justifyContent: "space-between",
  },
  gridItem: {
    width: "48.5%",
    marginBottom: 16,
  },
});