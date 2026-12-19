import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useCart } from "@/context/CartContext";
import { EmptyState } from "@/components/EmptyState";
import { MFButton, Sticker } from "@/components/mf";
import { ScreenHeader } from "@/components/ScreenHeader";

// Redesign: website cart. Sticker cards, outlined quantity stepper, and a
// footer that says the total is a subtotal (GST and delivery are added at
// checkout, so "Total Amount" was not the amount the user pays).
// Cart logic is unchanged: same CartContext calls as before.
export default function CartScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { items, addToCart, removeFromCart, decrementQuantity, total, count } = useCart();
  // The red-orange is too dark to read on the navy card (2.9:1), so dark mode uses orange (5.6:1).
  const removeColor = colors.isDark ? colors.orange : colors.destructive;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Cart" />

      {/* Cart Items List */}
      <FlatList
        data={items}
        keyExtractor={(item) => item.product.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: items.length > 0 ? insets.bottom + 190 : insets.bottom + 24 },
        ]}
        ListEmptyComponent={
          <EmptyState
            icon="cart-outline"
            title="Your cart is empty"
            message="Kits you add will show up here."
            actionLabel="Browse kits"
            onAction={() => router.push("/(tabs)/store")}
            tint="peach"
            style={styles.empty}
          />
        }
        renderItem={({ item }) => {
          const { price, originalPrice } = item.product;
          const hasDiscount = originalPrice > 0 && originalPrice > price;
          return (
            <Sticker radius={18} contentStyle={[styles.cartCard, { backgroundColor: colors.card }]}>
              <Image
                source={item.product.thumbnail}
                style={[styles.thumbnail, { borderColor: colors.line, backgroundColor: colors.cloud }]}
              />

              <View style={styles.cardInfo}>
                <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={2}>
                  {item.product.title}
                </Text>

                <View style={styles.priceRow}>
                  <Text style={[styles.price, { color: colors.foreground }]}>
                    ₹{price.toLocaleString("en-IN")}
                  </Text>
                  {hasDiscount && (
                    <Text style={[styles.originalPrice, { color: colors.slate }]}>
                      ₹{originalPrice.toLocaleString("en-IN")}
                    </Text>
                  )}
                </View>

                {/* Quantity Controls */}
                <View style={styles.controlsRow}>
                  <View style={[styles.stepper, { borderColor: colors.outline, backgroundColor: colors.card }]}>
                    <Pressable
                      style={({ pressed }) => [styles.stepBtn, { backgroundColor: pressed ? colors.line : colors.cloud }]}
                      accessibilityRole="button"
                      accessibilityLabel={
                        item.quantity <= 1
                          ? `Remove ${item.product.title} from cart`
                          : `Decrease quantity of ${item.product.title}`
                      }
                      hitSlop={6}
                      onPress={() => decrementQuantity(item.product.id)}
                    >
                      <Ionicons name="remove" size={16} color={colors.foreground} />
                    </Pressable>
                    <Text
                      style={[styles.quantityText, { color: colors.foreground }]}
                      accessibilityLabel={`Quantity ${item.quantity}`}
                    >
                      {item.quantity}
                    </Text>
                    <Pressable
                      style={({ pressed }) => [styles.stepBtn, { backgroundColor: pressed ? colors.line : colors.cloud }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase quantity of ${item.product.title}`}
                      hitSlop={6}
                      onPress={() => addToCart(item.product)}
                    >
                      <Ionicons name="add" size={16} color={colors.foreground} />
                    </Pressable>
                  </View>

                  <Pressable
                    style={({ pressed }) => [styles.removeBtn, pressed && { backgroundColor: colors.cloud }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.product.title} from cart`}
                    hitSlop={6}
                    onPress={() => removeFromCart(item.product.id)}
                  >
                    <Ionicons name="trash-outline" size={18} color={removeColor} />
                    <Text style={[styles.removeText, { color: removeColor }]}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            </Sticker>
          );
        }}
      />

      {/* Checkout Footer */}
      {items.length > 0 && (
        <View
          style={[
            styles.footer,
            { backgroundColor: colors.card, borderTopColor: colors.outline, paddingBottom: insets.bottom + 16 },
          ]}
        >
          <View style={styles.totalRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.totalLabel, { color: colors.foreground }]}>
                Subtotal ({count} {count === 1 ? "item" : "items"})
              </Text>
              <Text style={[styles.totalNote, { color: colors.slate }]}>
                GST and delivery are added at checkout.
              </Text>
            </View>
            <Text style={[styles.totalPrice, { color: colors.foreground }]}>
              ₹{total.toLocaleString("en-IN")}
            </Text>
          </View>

          <MFButton
            title="Proceed to checkout"
            variant="primary"
            fullWidth
            onPress={() => router.push("/store/checkout")}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: { padding: 16, gap: 14, flexGrow: 1 },
  empty: { flex: 1, paddingVertical: 80 },
  cartCard: {
    flexDirection: "row",
    padding: 12,
    gap: 12,
  },
  thumbnail: {
    width: 84,
    height: 84,
    borderRadius: 12,
    borderWidth: 1,
    resizeMode: "cover",
  },
  cardInfo: { flex: 1, gap: 4 },
  title: { fontSize: 15, fontFamily: "Fredoka_600SemiBold", lineHeight: 20 },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  price: { fontSize: 16, fontFamily: "Fredoka_700Bold" },
  originalPrice: { fontSize: 12, fontFamily: "Inter_400Regular", textDecorationLine: "line-through" },
  controlsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 2,
    padding: 3,
    gap: 8,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  quantityText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    minWidth: 20,
    textAlign: "center",
  },
  removeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 999,
  },
  removeText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: 2,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  totalLabel: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  totalNote: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  totalPrice: { fontSize: 22, fontFamily: "Fredoka_700Bold" },
});