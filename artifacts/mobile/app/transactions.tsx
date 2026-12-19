import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import React, { useRef, useState, useCallback } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { orderService } from "@/services/orderService";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import type { Tint } from "@/components/mf";

// Statuses where the payment went through (the money was taken).
const PAID_STATUSES = new Set(["paid", "packed", "shipped", "out_for_delivery", "delivered", "completed", "refund_requested"]);

type PaymentKind = "paid" | "refunded" | "pending" | "failed" | "cancelled";

/**
 * What happened to the money for one order. A refund is only claimed when the
 * order is marked refunded or has a refund id; a cancelled order without one
 * is shown as cancelled, not as refunded.
 */
function paymentKind(t: { status?: string; refund_id: string | null }): PaymentKind {
  const s = (t.status ?? "").toLowerCase();
  if (t.refund_id !== null || s === "refunded") return "refunded";
  if (s === "cancelled") return "cancelled";
  if (s === "failed") return "failed";
  if (PAID_STATUSES.has(s)) return "paid";
  return "pending";
}

const KIND_UI: Record<PaymentKind, { label: string; amountLabel: string; tint: Tint; icon: React.ComponentProps<typeof Ionicons>["name"] }> = {
  paid:      { label: "Paid",            amountLabel: "Amount paid",     tint: "sprout", icon: "arrow-up-circle-outline" },
  refunded:  { label: "Refunded",        amountLabel: "Amount refunded", tint: "ice",    icon: "arrow-down-circle-outline" },
  pending:   { label: "Payment pending", amountLabel: "Order total",     tint: "butter", icon: "time-outline" },
  failed:    { label: "Payment failed",  amountLabel: "Order total",     tint: "peach",  icon: "close-circle-outline" },
  cancelled: { label: "Cancelled",       amountLabel: "Order total",     tint: "peach",  icon: "close-circle-outline" },
};

export default function TransactionsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedOnce = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  // A failed load must not look like "No payments yet".
  const [loadError, setLoadError] = useState(false);

  const loadTransactions = useCallback(async (isRefreshing = false) => {
    if (!user?.id) {
      setIsLoading(false);
      return;
    }
    if (!isRefreshing && !hasLoadedOnce.current) setIsLoading(true);
    try {
      const data = await orderService.getMyOrders();

      if (data) {
        const mapped = data.map((order: any) => {
          let itemsList: any[] = [];
          try {
            itemsList = typeof order.items === "string" ? JSON.parse(order.items) : order.items;
          } catch (e) {
            itemsList = Array.isArray(order.items) ? order.items : [];
          }

          const dateObj = new Date(order.created_at);
          const dateStr = dateObj.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          }) + ", " + dateObj.toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "numeric",
            hour12: true,
          });

          return {
            id: String(order.id),
            date: dateStr,
            items: (itemsList ?? []).map((i: any) => i.title || "Untitled Product").join(", "),
            total: Number(order.total_amount) || 0,
            status: order.status,
            refund_id: order.refund_id || null,
            created_at: order.created_at,
          };
        });
        setTransactions(mapped);
      }
      setLoadError(false);
    } catch (err) {
      console.error("[Transactions] Load error:", err);
      setLoadError(true);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedOnce.current) {
        loadTransactions(false);
      } else {
        loadTransactions(true);
      }
    }, [loadTransactions])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTransactions(true);
  };

  // Money actually spent: paid orders only. Unpaid, failed and cancelled
  // orders were never charged, and a refunded order was charged and returned,
  // so none of them count (the old total subtracted refunds, which could
  // push it below what was really paid).
  const paidCount = transactions.filter((t) => paymentKind(t) === "paid").length;
  const totalSpent = transactions.reduce((sum, t) => sum + (paymentKind(t) === "paid" ? t.total : 0), 0);
  const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Transactions" />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.teal} />
          <Text style={[styles.loadingText, { color: colors.slate }]}>Loading your payments…</Text>
        </View>
      </View>
    );
  }

  const showSummary = transactions.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Transactions" />

      <FlatList
        data={loadError && transactions.length === 0 ? [] : transactions}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 40 }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} colors={[colors.teal]} />
        }
        ListHeaderComponent={
          <>
            {loadError && transactions.length > 0 && (
              <LoadErrorNotice
                message="Couldn't refresh your payments. Showing what was loaded before."
                onRetry={onRefresh}
                retrying={refreshing}
              />
            )}
            {showSummary && (
              <View
                style={[styles.summaryCard, { backgroundColor: colors.mint, borderColor: colors.outline }]}
                accessible
                accessibilityLabel={`Total paid ${inr(totalSpent)} across ${paidCount} ${paidCount === 1 ? "order" : "orders"}`}
              >
                <View style={styles.summaryLeft}>
                  <Text style={[styles.summaryLabel, { color: colors.mintInk }]}>Total paid</Text>
                  <Text style={[styles.summaryValue, { color: colors.foreground }]}>{inr(totalSpent)}</Text>
                  <Text style={[styles.summaryNote, { color: colors.bodySlate }]}>
                    {paidCount} paid {paidCount === 1 ? "order" : "orders"}. Unpaid and refunded orders aren't counted.
                  </Text>
                </View>
                <View style={[styles.iconContainer, { backgroundColor: colors.card, borderColor: colors.outline }]}>
                  <Ionicons name="receipt-outline" size={22} color={colors.foreground} />
                </View>
              </View>
            )}
          </>
        }
        ListEmptyComponent={
          loadError ? (
            <LoadErrorNotice
              variant="card"
              message="We couldn't load your payments. Please try again."
              onRetry={onRefresh}
              retrying={refreshing}
            />
          ) : (
            <EmptyState
              icon="card-outline"
              title="No payments yet"
              message="Your kit payments will show up here."
              actionLabel="Browse kits"
              onAction={() => router.push("/(tabs)/store")}
              tint="peach"
              style={styles.empty}
            />
          )
        }
        renderItem={({ item }) => {
          const kind = paymentKind(item);
          const ui = KIND_UI[kind];
          return (
            <View style={[styles.transactionCard, { backgroundColor: colors.card, borderColor: colors.outline }]}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconCircle, { backgroundColor: colors[ui.tint] }]}>
                  <Ionicons name={ui.icon} size={20} color={colors[`${ui.tint}Ink` as const]} />
                </View>
                <View style={styles.cardHeaderDetails}>
                  <Text style={[styles.transactionId, { color: colors.slate }]} selectable>
                    Order #{item.id.toUpperCase()}
                  </Text>
                  <Text style={[styles.transactionDate, { color: colors.foreground }]}>
                    {item.date}
                  </Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: colors[ui.tint] }]}>
                  <Text style={[styles.statusText, { color: colors[`${ui.tint}Ink` as const] }]}>
                    {ui.label}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.line }]} />

              <View style={styles.cardBody}>
                <Text style={[styles.itemsLabel, { color: colors.slate }]}>Items</Text>
                <Text style={[styles.itemsValue, { color: colors.foreground }]} numberOfLines={2}>
                  {item.items || "Items not listed"}
                </Text>
              </View>

              <View style={[styles.cardFooter, { borderTopColor: colors.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.amountLabel, { color: colors.slate }]}>{ui.amountLabel}</Text>
                  <Text style={[styles.amountValue, { color: colors.foreground }]}>
                    {inr(item.total)}
                  </Text>
                </View>
                <Pressable
                  style={({ pressed }) => [
                    styles.viewBtn,
                    { borderColor: colors.outline, backgroundColor: pressed ? colors.cloud : colors.card },
                  ]}
                  onPress={() => router.push(`/store/orders?id=${item.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`View order ${item.id}`}
                >
                  <Text style={[styles.viewBtnText, { color: colors.foreground }]}>View order</Text>
                  <Ionicons name="arrow-forward" size={14} color={colors.foreground} />
                </Pressable>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center", gap: 12 },
  loadingText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  listContent: { padding: 16, gap: 14, flexGrow: 1 },
  empty: { flex: 1, paddingVertical: 60 },
  summaryCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderRadius: 18,
    borderWidth: 2,
    gap: 12,
  },
  summaryLeft: { gap: 2, flex: 1 },
  summaryLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.6 },
  summaryValue: { fontSize: 28, fontFamily: "Fredoka_700Bold" },
  summaryNote: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  transactionCard: {
    borderRadius: 18,
    borderWidth: 2,
    padding: 16,
    gap: 12,
  },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeaderDetails: {
    flex: 1,
    marginLeft: 12,
  },
  transactionId: { fontSize: 11, fontFamily: "Inter_500Medium" },
  transactionDate: { fontSize: 13, fontFamily: "Inter_600SemiBold", marginTop: 2 },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginLeft: 8,
  },
  statusText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  divider: { height: 1.5 },
  cardBody: { gap: 4 },
  itemsLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.5 },
  itemsValue: { fontSize: 15, fontFamily: "Fredoka_600SemiBold", lineHeight: 20 },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, paddingTop: 12, borderTopWidth: 1.5 },
  amountLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  amountValue: { fontSize: 18, fontFamily: "Fredoka_700Bold", marginTop: 2 },
  viewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 2,
  },
  viewBtnText: { fontSize: 13, fontFamily: "Fredoka_600SemiBold" },
});