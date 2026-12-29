import { isPhysicalStoreProduct } from "@/constants/commerce";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFavorites } from "@/context/FavoritesContext";
import { router, useLocalSearchParams, Stack, useFocusEffect } from "expo-router";
import { useRequireAuth } from "@/context/AuthRequireContext";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { createTapGuard, planAddToCart, planBuyNow } from "@/lib/buyNow";
import {
  Alert,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Share,
  Dimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SPACING } from "@/constants/spacing";
import { useCart } from "@/context/CartContext";
import { Product } from "@/data/mockData";
import { useColors } from "@/hooks/useColors";
import { EmptyState } from "@/components/EmptyState";
import { MFButton } from "@/components/mf";
import { DetailSkeleton } from "@/components/SkeletonLoader";
import { cacheManager } from "@/services/cacheManager";
import { productService } from "@/services/productService";
import { StarRating } from "@/components/StarRating";
import { ImageGallery } from "@/components/ImageGallery";
import { parseThumbnailUrls } from "@/lib/thumbnailUtils";
import { useAuth } from "@/context/AuthContext";
import { orderService } from "@/services/orderService";
import {
  fetchProductReviews,
  fetchMyProductReview,
  upsertProductReview,
  type ProductReview,
} from "@/services/productReviewService";
import { ActivityIndicator, TextInput } from "react-native";

const productFallbacks: Record<string, any[]> = {
  physical: [
    require('@/assets/images/products/product_kit_1.webp'),
    require('@/assets/images/products/product_kit_2.webp'),
    require('@/assets/images/products/product_kit_3.webp'),
  ],
  digital: [
    require('@/assets/images/product_notes_1.webp'),
    require('@/assets/images/product_notes_2.webp'),
    require('@/assets/images/product_notes_3.webp'),
  ]
};

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|avi)(\?.*)?$/i;

/**
 * Extract a normalized image list from a product row, tolerating every
 * shape the admin portal may save media in:
 *  - `images` / `media` / `image_urls` / `media_urls` / `gallery` columns
 *  - JSON strings or real arrays
 *  - arrays of URL strings OR arrays of objects ({url|uri|src|publicUrl|public_url|path, type})
 * Videos are filtered out (the slider only renders <Image>).
 * The thumbnail is always included first and duplicates are removed.
 */
function extractProductImages(row: any, thumbnail: any): any[] {
  const candidates = [
    row.images,
    row.media,
    row.image_urls,
    row.media_urls,
    row.gallery,
    row.thumbnail_url,
  ];
  const urls: string[] = [];

  for (let raw of candidates) {
    if (raw == null) continue;
    if (typeof raw === 'string') {
      const parsed = parseThumbnailUrls(raw);
      for (const u of parsed) {
        if (u.startsWith('http') && !VIDEO_EXT_RE.test(u)) {
          urls.push(u);
        }
      }
      continue;
    }
    if (!Array.isArray(raw)) raw = [raw];

    for (const item of raw) {
      let url: string | null = null;
      if (typeof item === 'string') {
        url = item;
      } else if (item && typeof item === 'object') {
        if (typeof item.type === 'string' && item.type.toLowerCase().includes('video')) continue;
        url = item.url || item.uri || item.src || item.publicUrl || item.public_url || item.path || null;
      }
      if (url && typeof url === 'string' && url.startsWith('http') && !VIDEO_EXT_RE.test(url)) {
        urls.push(url);
      }
    }
  }

  // De-dupe while preserving order; put the thumbnail URL first if we have one
  const thumbUrl: string | null = thumbnail && thumbnail.uri ? thumbnail.uri : null;
  const ordered = thumbUrl ? [thumbUrl, ...urls.filter((u) => u !== thumbUrl)] : urls;
  const unique = Array.from(new Set(ordered));

  if (unique.length > 0) return unique.map((u) => ({ uri: u }));
  return [thumbnail];
}

function mapSupabaseProduct(row: any): Product {
  const isDigital = row.category?.toLowerCase() === 'digital' || 
                    row.subcategory?.toLowerCase() === 'notes' ||
                    row.subcategory?.toLowerCase() === 'question banks' ||
                    row.subcategory?.toLowerCase() === 'premium resources';
  const category = isDigital ? 'digital' : 'physical';
  
  let subcategory = row.subcategory;
  if (!subcategory) {
    subcategory = isDigital ? "Notes" : "Physical Kits";
  }

  let hash = 0;
  const idStr = String(row.id);
  for (let i = 0; i < idStr.length; i++) {
    hash = idStr.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash);

  const thumbnail = row.thumbnail_url 
    ? { uri: row.thumbnail_url } 
    : (productFallbacks[category] || productFallbacks.physical)[index % 3];

  const images = extractProductImages(row, thumbnail);

  return {
    id: String(row.id),
    title: row.title || "Untitled Product",
    category,
    subcategory,
    price: Number(row.price) || 0,
    originalPrice: Number(row.original_price) || Number(row.price) || 0,
    thumbnail,
    images,
    description: row.description || "No description available.",
    rating: Number(row.rating) || 0,
    reviews: Number(row.total_reviews) || 0,
    inStock: (row.in_stock === false || row.status === 'sold_out' || row.status === 'out_of_stock') ? false : Boolean(row.in_stock ?? true),
    badge: row.badge || undefined,
    features: Array.isArray(row.features) ? row.features : [],
  };
}

export default function ProductDetailScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string }>();
  // useLocalSearchParams can return string | string[] | undefined — normalise to a clean string
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const id = rawId && rawId !== 'undefined' && !isNaN(Number(rawId)) ? rawId : undefined;
  const { addToCart, addItemsToCart, items, decrementQuantity } = useCart();
  // Buy Now: one add per visit; rapid repeated taps are ignored until the screen is focused again.
  const buyNowGuardRef = useRef(createTapGuard());
  // Add to Cart: held from the add until the confirmation alert is answered
  // (or the screen regains focus), so taps that arrive before the re-render
  // disables the button cannot add the quantity twice.
  const addToCartGuardRef = useRef(createTapGuard());
  useFocusEffect(
    useCallback(() => {
      buyNowGuardRef.current.release();
      addToCartGuardRef.current.release();
    }, []),
  );
  const { isProductInWishlist, toggleWishlistProduct } = useFavorites();
  const { requireAuth } = useRequireAuth();

  const isWishlisted = isProductInWishlist(String(id));
  const [localQty, setLocalQty] = useState(1);
  const [activeSlide, setActiveSlide] = useState(0);
  const { width: screenWidth } = Dimensions.get("window");

  const { user } = useAuth();
  const [allReviews, setAllReviews] = useState<ProductReview[]>([]);
  const [myReview, setMyReview] = useState<ProductReview | null>(null);
  const [avgRating, setAvgRating] = useState<number | null>(null);
  const [hasPurchased, setHasPurchased] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);

  // Review form states
  const [draftRating, setDraftRating] = useState(0);
  const [draftComment, setDraftComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  const handleSubmitReview = async () => {
    if (!user?.id || !id || draftRating === 0) return;
    setReviewSubmitting(true);
    try {
      await upsertProductReview(user.id, id, draftRating, draftComment);
      setReviewSubmitted(true);
      
      // Reload reviews
      const reviewsData = await fetchProductReviews(id);
      setAllReviews(reviewsData);
      
      const myReviewData = await fetchMyProductReview(user.id, id);
      setMyReview(myReviewData);
      
      if (reviewsData.length > 0) {
        const sum = reviewsData.reduce((acc, r) => acc + r.rating, 0);
        setAvgRating(sum / reviewsData.length);
      } else {
        setAvgRating(null);
      }
      
      Alert.alert("Success", "Your review has been submitted for moderation.");
    } catch (e) {
      console.error(e);
      Alert.alert("Error", "Failed to submit review. Please try again.");
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleToggleWishlist = async () => {
    requireAuth(async () => {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      try {
        await toggleWishlistProduct(String(id));
      } catch (err: any) {
        if (Platform.OS === 'android') {
          const { ToastAndroid } = require('react-native');
          ToastAndroid.show('Could not update wishlist', ToastAndroid.SHORT);
        } else {
          Alert.alert('Wishlist', 'Could not update wishlist. Please try again.');
        }
      }
    });
  };

  const handleShare = async () => {
    try {
      await Share.share({
        title: product?.title,
        message: `Check out "${product?.title || "this product"}" on MakersFlow!\n\nOpen in app: makersflow://store/${id}\n\nDownload MakersFlow: https://play.google.com/store/apps/details?id=com.makersflow.app`,
      });
    } catch (error) {
      console.error("[ProductShare] Share failed error:", error);
    }
  };

  const [product, setProduct] = useState<Product | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [isOfflineCached, setIsOfflineCached] = useState(false);

  const loadProduct = useCallback(async (isRefreshing = false, cancelledRef = { current: false }) => {
    if (!id || isNaN(Number(id))) {
      console.warn('[ProductDetail] Invalid or missing product id:', id);
      setIsLoading(false);
      return;
    }
    if (!isRefreshing) {
      setIsLoading(true);
    }

    const cacheKey = `cached_product_detail_${id}`;
    const CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 7 days

    try {
      const data = await productService.getProductById(id);

      if (!data) {
        console.warn('[ProductDetail] Live product query failed or missing, checking offline cache...');
        const cached = await cacheManager.read<any>(cacheKey, CACHE_TTL);
        if (cached && !cancelledRef.current) {
          setIsOfflineCached(true);
          setProduct(cached);
          setIsLoading(false);
          setRefreshing(false);
          return;
        }
        if (!cancelledRef.current) setIsLoading(false);
        return;
      }

      const mapped = data;
      if (!cancelledRef.current) {
        await cacheManager.write(cacheKey, mapped);
        setIsOfflineCached(false);
        setProduct(mapped);
        setIsLoading(false);
        setRefreshing(false);
      }

      // Parallelize secondary below-the-fold requests in a single parallel batch
      const reviewsPromise = fetchProductReviews(id);

      const myReviewPromise = user?.id
        ? fetchMyProductReview(user.id, id)
        : Promise.resolve(null);

      const ordersPromise = user?.id
        ? (async () => {
            try {
              const myOrders = await orderService.getMyOrders();
              return { data: myOrders, error: null };
            } catch (err: any) {
              console.error('[ProductDetail] NestJS /orders/my error:', err);
              return { data: null, error: err };
            }
          })()
        : Promise.resolve({ data: null, error: null });

      Promise.allSettled([reviewsPromise, myReviewPromise, ordersPromise]).then(
        ([reviewsRes, myReviewRes, ordersRes]) => {
          if (cancelledRef.current) return;

          // 1. Reviews
          if (reviewsRes.status === 'fulfilled' && Array.isArray(reviewsRes.value)) {
            const reviewsData = reviewsRes.value;
            setAllReviews(reviewsData);
            if (reviewsData.length > 0) {
              const sum = reviewsData.reduce((acc, r) => acc + r.rating, 0);
              setAvgRating(sum / reviewsData.length);
            } else {
              setAvgRating(null);
            }
          }

          // 3. User Review
          if (myReviewRes.status === 'fulfilled' && myReviewRes.value) {
            const myReviewData = myReviewRes.value;
            setMyReview(myReviewData);
            setDraftRating(myReviewData.rating);
            setDraftComment(myReviewData.comment || "");
          }

          // 4. Purchase Check
          if (ordersRes.status === 'fulfilled' && (ordersRes.value as any)?.data) {
            const userOrders = (ordersRes.value as any).data;
            const bought = userOrders.some((order: any) => {
              if (order.status && !["paid", "completed", "delivered"].includes(order.status)) {
                return false;
              }
              let itemsList: any[] = [];
              try {
                itemsList = typeof order.items === "string" ? JSON.parse(order.items) : order.items;
              } catch (e) {
                itemsList = Array.isArray(order.items) ? order.items : [];
              }
              return Array.isArray(itemsList) && itemsList.some((item: any) => String(item.id) === String(id));
            });
            setHasPurchased(bought);
          }
        }
      );
    } catch (err) {
      console.error('[ProductDetail] load error:', err);
      if (!cancelledRef.current) {
        setIsLoading(false);
        setRefreshing(false);
      }
    }
  }, [id, user?.id]);

  useEffect(() => {
    const cancelledRef = { current: false };
    loadProduct(false, cancelledRef);
    return () => {
      cancelledRef.current = true;
    };
  }, [loadProduct]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadProduct(true);
  };

  if (isLoading) {
    return <DetailSkeleton />;
  }

  if (!product) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, justifyContent: "center" }]}>
        <EmptyState
          icon="cube-outline"
          tint="peach"
          title="Kit not found"
          message="This kit may have been removed. Browse the other kits instead."
          actionLabel="Browse kits"
          onAction={() => router.replace("/(tabs)/store")}
        />
      </View>
    );
  }

  // C-5: digital goods opened by deep link or stale cache are not purchasable in-app.
  if (!isPhysicalStoreProduct(product as any)) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, alignItems: "center", justifyContent: "center", padding: 24 }]}>
        <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 16, textAlign: "center" }}>This item is not available in the app.</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }} accessibilityRole="button">
          <Text style={{ color: colors.teal, fontFamily: "Inter_600SemiBold" }}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const isInCart = items.some((i) => i.product.id === product.id);
  const discount = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);
  // Only show a saving when there is a real higher original price.
  const hasDiscount = product.originalPrice > product.price && discount > 0;
  // Reviews shown: approved list if loaded, else the product's own count.
  const reviewCount = allReviews.length || product.reviews || 0;
  const shownRating = avgRating ?? product.rating ?? 0;
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  function handleAddToCart() {
    if (!product) return;
    requireAuth(() => {
      // Add to Cart (2026-11-12): exact selected quantity in ONE cart update.
      // The old loop of addToCart() calls was cut to 1 unit by addToCart's
      // 500 ms debounce. Rules: lib/buyNow.ts (planAddToCart).
      const plan = planAddToCart({ inStock: product.inStock, selectedQuantity: localQty });
      if (plan.kind === "blocked") return;
      if (!addToCartGuardRef.current.tryAcquire()) return; // rapid repeated tap
      if (!addItemsToCart([{ product, quantity: plan.quantity }])) {
        addToCartGuardRef.current.release();
        Alert.alert("Unavailable", "This item can't be added to your cart right now.");
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Added to Cart", `${product.title} has been added to your cart.`, [
        { text: "Continue Shopping", style: "cancel", onPress: () => addToCartGuardRef.current.release() },
        {
          text: "Checkout",
          onPress: () => {
            addToCartGuardRef.current.release();
            router.push("/store/checkout");
          },
        },
      ]);
    });
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: true, fullScreenGestureEnabled: false }} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 120 : insets.bottom + 120 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.orange]}
            tintColor={colors.teal}
          />
        }
      >
        <View style={{ position: "relative" }}>
          <ImageGallery
            images={product.images && product.images.length > 0 ? product.images : [product.thumbnail]}
            height={320}
          >
            <Pressable
              style={[styles.backCircle, styles.roundBtn, { top: topPad + 8, backgroundColor: colors.card, borderColor: colors.outline }]}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace("/(tabs)/store");
                }
              }}
            >
              <Ionicons name="arrow-back" size={20} color={colors.foreground} />
            </Pressable>
            <Pressable
              style={[styles.shareCircle, styles.roundBtn, { top: topPad + 8, backgroundColor: colors.card, borderColor: colors.outline }]}
              onPress={handleShare}
              accessibilityRole="button"
              accessibilityLabel="Share this kit"
            >
              <Ionicons name="share-social-outline" size={20} color={colors.foreground} />
            </Pressable>
            <Pressable
              style={[styles.heartCircle, styles.roundBtn, { top: topPad + 8, backgroundColor: colors.card, borderColor: colors.outline }]}
              onPress={handleToggleWishlist}
              accessibilityRole="button"
              accessibilityLabel={isWishlisted ? "Remove from saved" : "Save this kit"}
              accessibilityState={{ selected: isWishlisted }}
            >
              <Ionicons
                name={isWishlisted ? "heart" : "heart-outline"}
                size={20}
                color={isWishlisted ? colors.orange : colors.foreground}
              />
            </Pressable>
          </ImageGallery>
          {product.badge && (
            <View style={[styles.badge, { backgroundColor: colors.navy, bottom: 16, left: 16 }]}>
              <Text style={styles.badgeText}>{product.badge}</Text>
            </View>
          )}
        </View>

        <View style={styles.content}>
          {isOfflineCached && (
            <View style={[styles.offlineBanner, { backgroundColor: colors.butter, borderColor: colors.outline }]}>
              <Ionicons name="cloud-offline-outline" size={16} color={colors.butterInk} />
              <Text style={{ flex: 1, color: colors.butterInk, fontSize: 13, fontFamily: "Inter_500Medium" }}>
                You're offline. Showing saved kit details.
              </Text>
            </View>
          )}
          <Text style={[styles.title, { color: colors.foreground }]} accessibilityRole="header">{product.title}</Text>

          <View style={styles.priceRow}>
            <Text style={[styles.price, { color: colors.foreground }]}>₹{product.price}</Text>
            {hasDiscount && (
              <>
                <Text style={[styles.originalPrice, { color: colors.slate }]}>₹{product.originalPrice}</Text>
                <View style={[styles.discountBadge, { backgroundColor: colors.sprout }]}>
                  <Text style={[styles.discountText, { color: colors.sproutInk }]}>
                    Save ₹{product.originalPrice - product.price} ({discount}% off)
                  </Text>
                </View>
              </>
            )}
          </View>
          <Text style={[styles.gstNote, { color: colors.slate }]}>Plus GST and delivery, shown at checkout.</Text>

          {/* Rating only when there are reviews (no "0.0 (0 reviews)") */}
          {reviewCount > 0 && shownRating > 0 && (
            <View style={styles.ratingRow}>
              {[1, 2, 3, 4, 5].map((i) => (
                <Ionicons
                  key={i}
                  name={i <= Math.round(shownRating) ? "star" : "star-outline"}
                  size={16}
                  color={i <= Math.round(shownRating) ? colors.orange : colors.line}
                />
              ))}
              <Text style={[styles.ratingText, { color: colors.slate }]}>
                {shownRating.toFixed(1)} ({reviewCount} review{reviewCount !== 1 ? "s" : ""})
              </Text>
            </View>
          )}

          {/* Stock status badge */}
          <View style={[styles.stockBadge, { backgroundColor: product.inStock ? colors.sprout : colors.peach }]}>
            <Ionicons
              name={product.inStock ? "checkmark-circle" : "close-circle"}
              size={14}
              color={product.inStock ? colors.sproutInk : colors.peachInk}
            />
            <Text style={[styles.stockBadgeText, { color: product.inStock ? colors.sproutInk : colors.peachInk }]}>
              {product.inStock ? "In stock" : "Out of stock"}
            </Text>
          </View>

          {/* Quantity stepper */}
          {product.inStock && (
            <View style={styles.quantityContainer}>
              <Text style={[styles.quantityLabel, { color: colors.foreground }]}>Quantity</Text>
              <View style={[styles.stepperWrapper, { backgroundColor: colors.card, borderColor: colors.outline }]}>
                <Pressable
                  style={[styles.stepperBtn, { backgroundColor: colors.cloud }]}
                  accessibilityRole="button"
                  accessibilityLabel="Decrease quantity"
                  hitSlop={6}
                  onPress={() => {
                    if (isInCart) {
                      decrementQuantity(product.id);
                    } else {
                      setLocalQty(prev => Math.max(1, prev - 1));
                    }
                  }}
                >
                  <Ionicons name="remove" size={18} color={colors.foreground} />
                </Pressable>
                <Text style={[styles.quantityVal, { color: colors.foreground }]} accessibilityLabel="Quantity">
                  {isInCart ? (items.find((i) => i.product.id === product.id)?.quantity || 1) : localQty}
                </Text>
                <Pressable
                  style={[styles.stepperBtn, { backgroundColor: colors.cloud }]}
                  accessibilityRole="button"
                  accessibilityLabel="Increase quantity"
                  hitSlop={6}
                  onPress={() => {
                    if (isInCart) {
                      addToCart(product);
                    } else {
                      setLocalQty(prev => prev + 1);
                    }
                  }}
                >
                  <Ionicons name="add" size={18} color={colors.foreground} />
                </Pressable>
              </View>
            </View>
          )}

          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>About this product</Text>
          <Text style={[styles.description, { color: colors.bodySlate }]}>{product.description}</Text>

          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>What's included</Text>
          {product.features.map((feat, idx) => (
            <View key={idx} style={styles.featureRow}>
              <Ionicons name="checkmark-circle" size={18} color={colors.teal} />
              <Text style={[styles.featureText, { color: colors.foreground }]}>{feat}</Text>
            </View>
          ))}

          {/* Average Rating Block (Muted Background) */}
          {allReviews.length > 0 && (
            <View style={[styles.avgRatingRowBlock, { backgroundColor: colors.cloud, borderRadius: 16, marginTop: 16 }]}>
              <StarRating rating={Math.round(avgRating ?? 0)} size={20} readonly />
              <Text style={[styles.avgRatingText, { color: colors.foreground }]}>
                {(avgRating ?? 0).toFixed(1)}{" "}
                <Text style={{ color: colors.slate, fontFamily: "Inter_400Regular" }}>
                  ({allReviews.length} rating{allReviews.length !== 1 ? "s" : ""})
                </Text>
              </Text>
            </View>
          )}

          {/* Rate Product Card (Only if user has purchased the product) */}
          {hasPurchased && (
            <View style={[styles.rateCard, { backgroundColor: colors.card, borderColor: colors.outline, marginTop: 16 }]}>
              {/* Show current review status badge */}
              {myReview && !reviewSubmitted && (
                <View style={{
                  flexDirection: "row", alignItems: "center", gap: 6,
                  paddingVertical: 6, paddingHorizontal: 12,
                  borderRadius: 20, alignSelf: "flex-start", marginBottom: 10,
                  backgroundColor:
                    myReview.status === "approved" ? colors.sprout :
                    myReview.status === "rejected" ? colors.peach : colors.butter,
                }}>
                  <Ionicons
                    name={myReview.status === "approved" ? "checkmark-circle" : myReview.status === "rejected" ? "close-circle" : "time"}
                    size={14}
                    color={myReview.status === "approved" ? colors.sproutInk : myReview.status === "rejected" ? colors.peachInk : colors.butterInk}
                  />
                  <Text style={{
                    fontSize: 12, fontFamily: "Inter_600SemiBold",
                    color: myReview.status === "approved" ? colors.sproutInk : myReview.status === "rejected" ? colors.peachInk : colors.butterInk,
                  }}>
                    {myReview.status === "approved" ? "Review approved" : myReview.status === "rejected" ? "Review rejected" : "Waiting for approval"}
                  </Text>
                </View>
              )}
              {reviewSubmitted ? (
                <View style={styles.thankYouRow}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.sproutInk} />
                  <Text style={[styles.thankYouText, { color: colors.sproutInk }]}>
                    Review submitted! It will appear after approval.
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={[styles.rateTitle, { color: colors.foreground }]}>
                    {myReview ? "Edit your review" : "Rate this product"}
                  </Text>
                  <StarRating
                    rating={draftRating}
                    onRatingChange={setDraftRating}
                    size={32}
                  />
                  {draftRating > 0 && (
                    <>
                      <TextInput
                        style={[
                          styles.commentInput,
                          {
                            backgroundColor: colors.background,
                            borderColor: colors.outline,
                            color: colors.foreground,
                          },
                        ]}
                        placeholder="Share your thoughts (optional)..."
                        placeholderTextColor={colors.slate}
                        value={draftComment}
                        onChangeText={setDraftComment}
                        multiline
                        numberOfLines={3}
                        maxLength={500}
                      />
                      <MFButton
                        title={myReview ? "Update review" : "Submit review"}
                        onPress={handleSubmitReview}
                        loading={reviewSubmitting}
                        fullWidth
                      />
                    </>
                  )}
                </>
              )}
            </View>
          )}

          {/* Review List */}
          {allReviews.length > 0 && (
            <View style={{ marginTop: 16 }}>
              <Text style={[styles.sectionTitle, { color: colors.foreground, marginBottom: 8 }]}>Reviews</Text>
              {(showAllReviews ? allReviews : allReviews.slice(0, 3)).map((review: any) => (
                <View
                  key={review.id}
                  style={[styles.reviewItem, { backgroundColor: colors.card, borderColor: colors.line }]}
                >
                  <View style={styles.reviewHeader}>
                    <StarRating rating={review.rating} size={14} readonly />
                    <Text style={[styles.reviewMeta, { color: colors.slate }]}>
                      MakersFlow maker ·{" "}
                      {new Date(review.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </Text>
                  </View>
                  {!!review.comment && (
                    <Text style={[styles.reviewComment, { color: colors.foreground }]}>
                      "{review.comment}"
                    </Text>
                  )}
                </View>
              ))}
              {allReviews.length > 3 && (
                <Pressable
                  onPress={() => setShowAllReviews((prev) => !prev)}
                  style={styles.showAllBtn}
                  accessibilityRole="button"
                >
                  <Text style={[styles.showAllText, { color: colors.teal }]}>
                    {showAllReviews ? "Show less" : `Show all ${allReviews.length} reviews →`}
                  </Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* CTA Bottom Bar */}
      <View
        style={[
          styles.cta,
          {
            backgroundColor: colors.card,
            borderTopColor: colors.line,
            paddingBottom: Platform.OS === "web" ? 20 : insets.bottom + 8,
          },
        ]}
      >
        <View style={styles.ctaRow}>
          <Pressable
            style={({ pressed }) => [
              styles.ghostBtn,
              {
                backgroundColor: pressed ? colors.cloud : colors.card,
                borderColor: product.inStock ? colors.outline : colors.line,
                opacity: product.inStock ? 1 : 0.6,
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !product.inStock || isInCart }}
            onPress={handleAddToCart}
            disabled={!product.inStock || isInCart}
          >
            <Ionicons name={isInCart ? "checkmark" : "cart-outline"} size={18} color={colors.foreground} />
            <Text style={[styles.ghostBtnText, { color: colors.foreground }]}>
              {isInCart ? "In Cart" : "Add to Cart"}
            </Text>
          </Pressable>

          <Pressable
            style={{ flex: 1.2, height: 52 }}
            accessibilityRole="button"
            accessibilityLabel="Buy now"
            accessibilityState={{ disabled: !product.inStock }}
            onPress={() => {
              requireAuth(() => {
                if (!product?.id) return;
                // Buy Now (2026-11-12): add the exact selected quantity in ONE cart
                // update. The old loop of addToCart() calls was cut to 1 unit by
                // addToCart's 500 ms debounce. Rules: lib/buyNow.ts.
                const plan = planBuyNow({ inStock: product.inStock, isInCart, selectedQuantity: localQty });
                if (plan.kind === "blocked") return;
                if (!buyNowGuardRef.current.tryAcquire()) return; // rapid repeated tap
                if (plan.kind === "add_then_checkout" && !addItemsToCart([{ product, quantity: plan.quantity }])) {
                  buyNowGuardRef.current.release();
                  Alert.alert("Unavailable", "This item can't be added to your cart right now.");
                  return;
                }
                router.push("/store/checkout");
              });
            }}
            disabled={!product.inStock}
          >
            {({ pressed }) => (
              <View style={{ flex: 1 }}>
                {product.inStock && !pressed && (
                  <View pointerEvents="none" style={[styles.buyNowShadow, { backgroundColor: colors.outline }]} />
                )}
                <View
                  style={[
                    styles.buyNowBtn,
                    product.inStock
                      ? { backgroundColor: colors.orange, borderColor: colors.outline }
                      : { backgroundColor: colors.cloud, borderColor: colors.line },
                    product.inStock && pressed && { transform: [{ translateX: 3 }, { translateY: 3 }] },
                  ]}
                >
                  <Ionicons name="flash" size={18} color={product.inStock ? colors.onOrange : colors.slate} />
                  <Text style={[styles.buyNowText, { color: product.inStock ? colors.onOrange : colors.slate }]}>
                    {product.inStock ? "Buy now" : "Out of stock"}
                  </Text>
                </View>
              </View>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  imageContainer: { position: "relative", height: 280 },
  image: { width: "100%", height: "100%", resizeMode: "cover" },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.2)" },
  // Round outlined buttons on the photo (back, share, save)
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  backCircle: { position: "absolute", left: 16 },
  shareCircle: { position: "absolute", right: 68 },
  heartCircle: { position: "absolute", right: 16 },
  badge: { position: "absolute", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#FFFFFF" },
  content: { padding: 20, gap: 12 },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 14,
    borderWidth: 2,
    marginBottom: 4,
  },
  title: { fontSize: 26, fontFamily: "Fredoka_700Bold", lineHeight: 32 },
  priceRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 },
  price: { fontSize: 30, lineHeight: 36, fontFamily: "Fredoka_700Bold" },
  originalPrice: { fontSize: 16, fontFamily: "Inter_400Regular", textDecorationLine: "line-through" },
  discountBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  discountText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  gstNote: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: -6 },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  ratingText: { fontSize: 13, fontFamily: "Inter_500Medium", marginLeft: 4 },
  sectionTitle: { fontSize: 20, fontFamily: "Fredoka_700Bold", marginTop: 10 },
  description: { fontSize: 15, fontFamily: "Inter_400Regular", lineHeight: 23 },
  featureRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  featureText: { flex: 1, fontSize: 15, lineHeight: 22, fontFamily: "Inter_400Regular" },
  cta: { position: "absolute", bottom: 0, left: 0, right: 0, padding: 16, borderTopWidth: 2 },
  stockBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  stockBadgeText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  stepperWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 2,
    padding: 4,
    gap: 14,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  quantityVal: {
    minWidth: 20,
    textAlign: "center",
    fontSize: 17,
    fontFamily: "Fredoka_700Bold",
  },
  quantityContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 6,
  },
  quantityLabel: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  ctaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  ghostBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 52,
    borderRadius: 999,
    borderWidth: 2,
  },
  ghostBtnText: {
    fontSize: 15,
    fontFamily: "Fredoka_600SemiBold",
  },
  buyNowShadow: {
    position: "absolute",
    top: 3,
    left: 3,
    right: -3,
    bottom: -3,
    borderRadius: 999,
  },
  buyNowBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 2,
    marginRight: 3,
    marginBottom: 3,
  },
  buyNowText: {
    fontSize: 15,
    fontFamily: "Fredoka_600SemiBold",
  },
  avgRatingRowBlock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  avgRatingText: {
    fontSize: 16,
    fontFamily: "Fredoka_700Bold",
  },
  rateCard: {
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 2,
  },
  rateTitle: {
    fontSize: 18,
    fontFamily: "Fredoka_700Bold",
  },
  commentInput: {
    borderWidth: 2,
    borderRadius: 14,
    padding: 12,
    fontSize: 15,
    lineHeight: 21,
    minHeight: 84,
    textAlignVertical: "top",
    fontFamily: "Inter_400Regular",
  },
  thankYouRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
  },
  thankYouText: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  reviewItem: {
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 2,
    marginBottom: 10,
  },
  reviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  reviewMeta: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  reviewComment: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Inter_400Regular",
  },
  showAllBtn: {
    paddingVertical: 10,
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  showAllText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
});