import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, Alert, Platform, Dimensions } from "react-native";
import { Sticker } from "@/components/mf";
import { Image } from "expo-image";
import { Product } from "@/data/mockData";
import { getOptimizedImageUrl } from "@/lib/thumbnailUtils";
import { useColors } from "@/hooks/useColors";
import { useCart } from "@/context/CartContext";
import { useFavorites } from "@/context/FavoritesContext";
import { useRequireAuth } from "@/context/AuthRequireContext";

const SCREEN_WIDTH = Dimensions.get('window').width;
const CARD_WIDTH = (SCREEN_WIDTH - 48) / 2;

interface ProductCardProps {
  product: Product & { images?: string[] };
  onAddedToCart?: () => void;
  gridMode?: boolean;
  variant?: "flat" | "boxed";
}

export const ProductCard = React.memo(function ProductCard({ product, onAddedToCart, gridMode = false, variant = "boxed" }: ProductCardProps) {
  const colors = useColors();
  const { addToCart } = useCart();
  const { isProductInWishlist, toggleWishlistProduct } = useFavorites();
  const { requireAuth } = useRequireAuth();
  const [isAdding, setIsAdding] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [containerWidth, setContainerWidth] = useState(CARD_WIDTH);
  const discount = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);
  const isWishlisted = isProductInWishlist(product.id);
  const isFlat = variant === "flat";

  // Only show a saving when there is a real higher original price.
  const hasDiscount = product.originalPrice > product.price && discount > 0;
  const saving = hasDiscount ? product.originalPrice - product.price : 0;

  const handleToggleWishlist = async (e: any) => {
    e.preventDefault();
    e.stopPropagation();
    requireAuth(async () => {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const wasWishlisted = isWishlisted;
      try {
        await toggleWishlistProduct(product.id);
        const message = wasWishlisted
          ? `${product.title} removed from wishlist`
          : `${product.title} added to wishlist`;
        if (Platform.OS === 'android') {
          const { ToastAndroid } = require('react-native');
          ToastAndroid.show(message, ToastAndroid.SHORT);
        } else {
          Alert.alert('', message);
        }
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

  const handleAddToCart = async (e: any) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (isAdding) return;
    
    requireAuth(async () => {
      setIsAdding(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      addToCart(product);
      
      if (onAddedToCart) {
        onAddedToCart();
      }
      
      if (Platform.OS !== "web") {
        Alert.alert("Added to cart", `${product.title} has been added to your cart`);
      }
      
      setTimeout(() => setIsAdding(false), 500);
    });
  };

  const productImages = product.images && Array.isArray(product.images) && product.images.length > 0
    ? product.images
    : null;

  const IMAGE_HEIGHT = 124;

  // Redesign: website kit card. Sticker card, discount badge and heart on the
  // photo, category chip, price with "Save ₹x", orange Add button.
  // `variant` is kept for callers; both variants now share the sticker look.
  void isFlat;

  return (
    <Sticker
      style={[styles.card, gridMode && styles.gridCard]}
      contentStyle={{ backgroundColor: colors.card }}
      radius={18}
      fill
      onPress={() => router.push({ pathname: "/store/[id]", params: { id: product.id } })}
      accessibilityLabel={`${product.title}, ₹${product.price}${product.inStock ? "" : ", out of stock"}`}
    >
      <View
        style={[styles.imageContainer, { height: IMAGE_HEIGHT, backgroundColor: colors.cloud }]}
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      >
        {productImages ? (
          <View style={{ flex: 1 }}>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={16}
              onMomentumScrollEnd={(e) => {
                const index = Math.round(e.nativeEvent.contentOffset.x / (containerWidth || CARD_WIDTH));
                setActiveIndex(index);
              }}
              style={{ width: containerWidth || CARD_WIDTH, height: IMAGE_HEIGHT }}
              contentContainerStyle={{ height: IMAGE_HEIGHT }}
            >
              {productImages.map((item: any, index: number) => {
                const src = typeof item === "string" ? { uri: item } : item;
                return (
                  <Image
                    key={`img_${index}`}
                    source={getOptimizedImageUrl(src, { width: 400, height: 260 })}
                    cachePolicy="memory-disk"
                    style={{ width: containerWidth || CARD_WIDTH, height: IMAGE_HEIGHT }}
                    contentFit="cover"
                    transition={200}
                  />
                );
              })}
            </ScrollView>
            {productImages.length > 1 && (
              <View style={styles.paginationDots}>
                {productImages.map((_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.dot,
                      { backgroundColor: i === activeIndex ? colors.turquoise : "rgba(255,255,255,0.7)" },
                    ]}
                  />
                ))}
              </View>
            )}
          </View>
        ) : (
          <Image source={getOptimizedImageUrl(product.thumbnail, { width: 400, height: 260 })} cachePolicy="memory-disk" style={styles.thumbnail} contentFit="cover" transition={200} />
        )}

        {/* Discount, or the product's own badge */}
        {hasDiscount ? (
          <View style={[styles.badge, { backgroundColor: colors.navy }]}>
            <Text style={styles.badgeText}>-{discount}%</Text>
          </View>
        ) : product.badge ? (
          <View style={[styles.badge, { backgroundColor: colors.navy }]}>
            <Text style={styles.badgeText}>{product.badge}</Text>
          </View>
        ) : null}

        {/* Wishlist heart top-right of image */}
        <Pressable
          style={({ pressed }) => [
            styles.imageHeartBtn,
            { backgroundColor: colors.card, borderColor: colors.outline, opacity: pressed ? 0.8 : 1 },
          ]}
          onPress={handleToggleWishlist}
          accessibilityRole="button"
          accessibilityLabel={isWishlisted ? `Remove ${product.title} from saved` : `Save ${product.title}`}
          accessibilityState={{ selected: isWishlisted }}
          hitSlop={6}
        >
          <Ionicons
            name={isWishlisted ? "heart" : "heart-outline"}
            size={16}
            color={isWishlisted ? colors.orange : colors.foreground}
          />
        </Pressable>

        {/* Out of stock */}
        {!product.inStock && (
          <View style={styles.outOfStockOverlay}>
            <View style={[styles.outOfStockPill, { backgroundColor: colors.peach, borderColor: colors.outline }]}>
              <Text style={[styles.outOfStockText, { color: colors.peachInk }]}>Out of stock</Text>
            </View>
          </View>
        )}
      </View>

      <View style={styles.content}>
        {/* Stock status, as on the website kit card (every kit's category is
            "Physical Kits", so a category chip would say nothing) */}
        <View style={[styles.categoryPill, { backgroundColor: product.inStock ? colors.sprout : colors.peach }]}>
          <Text
            style={[styles.categoryText, { color: product.inStock ? colors.sproutInk : colors.peachInk }]}
            numberOfLines={1}
          >
            {product.inStock ? "In stock" : "Out of stock"}
          </Text>
        </View>

        <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={2}>
          {product.title}
        </Text>

        {product.reviews > 0 && product.rating > 0 ? (
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={12} color={colors.orange} />
            <Text style={[styles.ratingNumber, { color: colors.foreground }]}>
              {Number(product.rating).toFixed(1)}
            </Text>
            <Text style={[styles.reviews, { color: colors.slate }]}>({product.reviews})</Text>
          </View>
        ) : null}

        {/* Pushes the price row to the bottom so cards in a row line up. */}
        <View style={{ flexGrow: 1 }} />
        <View style={styles.priceRow}>
          <View style={styles.priceGroup}>
            <Text style={[styles.price, { color: colors.foreground }]} numberOfLines={1}>
              ₹{product.price}
            </Text>
            {hasDiscount && (
              <View style={styles.savingRow}>
                <Text style={[styles.originalPrice, { color: colors.slate }]}>₹{product.originalPrice}</Text>
                <Text style={[styles.saving, { color: colors.teal }]}>Save ₹{saving}</Text>
              </View>
            )}
          </View>

          {/* Add to cart */}
          <Pressable
            onPress={handleAddToCart}
            disabled={!product.inStock}
            accessibilityRole="button"
            accessibilityLabel={product.inStock ? `Add ${product.title} to cart` : `${product.title} is out of stock`}
            accessibilityState={{ disabled: !product.inStock }}
            hitSlop={6}
          >
            {({ pressed }) => (
              <View style={{ marginRight: product.inStock ? 2 : 0, marginBottom: product.inStock ? 2 : 0 }}>
                {product.inStock && !pressed && (
                  <View style={[styles.addShadow, { backgroundColor: colors.outline }]} />
                )}
                <View
                  style={[
                    styles.addCartPillBtn,
                    product.inStock
                      ? { backgroundColor: colors.orange, borderColor: colors.outline }
                      : { backgroundColor: colors.cloud, borderColor: colors.line },
                    product.inStock && pressed && { transform: [{ translateX: 2 }, { translateY: 2 }] },
                  ]}
                >
                  <Ionicons name="cart" size={13} color={product.inStock ? colors.onOrange : colors.slate} />
                  <Text style={[styles.addCartPillText, { color: product.inStock ? colors.onOrange : colors.slate }]}>
                    {product.inStock ? "Add" : "Sold out"}
                  </Text>
                </View>
              </View>
            )}
          </Pressable>
        </View>
      </View>
    </Sticker>
  );
});

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    // Matches the CourseCard gap, so Home's carousels snap one card at a time.
    marginRight: 8,
  },
  gridCard: {
    width: "100%",
    marginRight: 4,
  },
  imageContainer: {
    position: "relative",
    width: "100%",
    overflow: "hidden",
  },
  thumbnail: {
    width: "100%",
    height: "100%",
  },
  badge: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  imageHeartBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  outOfStockOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  outOfStockPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 2,
  },
  outOfStockText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  content: {
    flexGrow: 1,
    padding: 12,
    gap: 6,
  },
  categoryPill: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: "100%",
  },
  categoryText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  title: {
    fontSize: 15,
    fontFamily: "Fredoka_600SemiBold",
    lineHeight: 19,
    minHeight: 38,
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  ratingNumber: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  reviews: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: 2,
    gap: 6,
  },
  priceGroup: {
    flex: 1,
    minWidth: 0,
  },
  price: {
    fontSize: 18,
    lineHeight: 22,
    fontFamily: "Fredoka_700Bold",
  },
  originalPrice: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    textDecorationLine: "line-through",
  },
  savingRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 6,
  },
  saving: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  addShadow: {
    position: "absolute",
    top: 2,
    left: 2,
    right: -2,
    bottom: -2,
    borderRadius: 999,
  },
  addCartPillBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    height: 32,
    borderRadius: 999,
    borderWidth: 2,
    paddingHorizontal: 10,
  },
  addCartPillText: {
    fontSize: 12,
    fontFamily: "Fredoka_600SemiBold",
  },
  paginationDots: {
    position: "absolute",
    bottom: 6,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});