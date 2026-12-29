import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useRef, useState, useEffect, useCallback } from "react";
import { Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, ActivityIndicator, Modal, TextInput } from "react-native";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { MFButton, type Tint } from "@/components/mf";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SPACING } from "@/constants/spacing";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import {
  buildInvoiceHtml,
  generateInvoiceNumber,
  fetchSellerSettings,
  type InvoiceLineItem,
} from "@/lib/invoiceUtils";


import { orderService } from "@/services/orderService";

// ── Order Tracking Timeline ───────────────────────────────────────────────────
const TRACKING_STEPS = [
  // M-13: an unpaid order is not "placed"; it is waiting for payment confirmation.
  { key: "pending",   label: "Payment pending",   icon: "time-outline" },
  { key: "paid",      label: "Payment Confirmed", icon: "card-outline" },
  { key: "packed",    label: "Packed",            icon: "cube-outline" },
  { key: "shipped",         label: "Shipped",            icon: "airplane-outline" },
  { key: "out_for_delivery",  label: "Out for Delivery",   icon: "bicycle-outline" },
  { key: "delivered",         label: "Delivered",          icon: "checkmark-circle-outline" },
];

// Map various status strings to our step keys
function normalizeStatus(raw: string | undefined): string {
  const s = (raw ?? "").toLowerCase().replace(/ /g, "_");
  // Match exact admin statuses: pending, paid, packed, shipped, delivered, completed, cancelled, refund_requested
  if (s === "delivered" || s === "completed") return "delivered";
  if (s === "out_for_delivery" || s === "out for delivery") return "out_for_delivery";
  if (s === "shipped") return "shipped";
  if (s === "packed") return "packed";
  if (s === "paid") return "paid";
  if (s.includes("refund") || s === "cancelled" || s === "failed") return "cancelled";
  return "pending";
}

function OrderTrackingTimeline({ status, trackingNumber }: { status?: string; trackingNumber?: string | null }) {
  const colors = useColors();
  const normalized = normalizeStatus(status);

  // Don't show timeline for cancelled/refund orders
  if (normalized === "cancelled") return null;

  const currentIdx = TRACKING_STEPS.findIndex((s) => s.key === normalized);
  const activeIdx = currentIdx === -1 ? 0 : currentIdx;

  return (
    <View style={{ marginTop: 12, paddingTop: 14, borderTopWidth: 1.5, borderTopColor: colors.line }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12 }}>
        <Ionicons name="cube-outline" size={15} color={colors.foreground} />
        <Text style={{ fontSize: 14, fontFamily: "Fredoka_600SemiBold", color: colors.foreground }}>
          Order tracking
        </Text>
      </View>
      {TRACKING_STEPS.map((step, idx) => {
        const isDone = idx <= activeIdx;
        const isCurrent = idx === activeIdx;
        const isLast = idx === TRACKING_STEPS.length - 1;
        return (
          <View
            key={step.key}
            style={{ flexDirection: "row", alignItems: "flex-start" }}
            accessible
            accessibilityLabel={`${step.label}${isCurrent ? ", current status" : isDone ? ", done" : ""}`}
          >
            {/* Left column: icon + line */}
            <View style={{ alignItems: "center", width: 32 }}>
              <View style={{
                width: 28, height: 28, borderRadius: 14,
                backgroundColor: isDone ? colors.primary : colors.cloud,
                alignItems: "center", justifyContent: "center",
                borderWidth: isCurrent ? 2 : 1.5,
                borderColor: isCurrent ? colors.outline : isDone ? colors.primary : colors.line,
              }}>
                <Ionicons
                  name={step.icon as any}
                  size={14}
                  color={isDone ? colors.primaryForeground : colors.slate}
                />
              </View>
              {!isLast && (
                <View style={{
                  width: 2, flex: 1, minHeight: 20,
                  backgroundColor: idx < activeIdx ? colors.primary : colors.line,
                  marginVertical: 2,
                }} />
              )}
            </View>
            {/* Right column: label */}
            <View style={{ flex: 1, paddingLeft: 10, paddingBottom: isLast ? 0 : 16, paddingTop: 4 }}>
              <Text style={{
                fontSize: 13,
                fontFamily: isCurrent ? "Inter_600SemiBold" : "Inter_400Regular",
                color: isDone ? colors.foreground : colors.slate,
              }}>
                {step.label}
              </Text>
              {isCurrent && (
                <Text style={{ fontSize: 11, color: colors.teal, fontFamily: "Inter_500Medium", marginTop: 2 }}>
                  Current status
                </Text>
              )}
              {isCurrent && (step.key === "shipped" || step.key === "out_for_delivery") && trackingNumber && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6,
                  backgroundColor: colors.ice, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" }}>
                  <Ionicons name="locate-outline" size={12} color={colors.iceInk} />
                  <Text style={{ fontSize: 11, color: colors.iceInk, fontFamily: "Inter_600SemiBold" }} selectable>
                    Tracking: {trackingNumber}
                  </Text>
                </View>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function OrdersScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { id: filterOrderId } = useLocalSearchParams<{ id?: string }>();
  const [orders, setOrders] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedOnce = useRef(false);
  const [sharingId, setSharingId] = useState<string | null>(null);

  // Refund Modal States
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [isSubmittingRefund, setIsSubmittingRefund] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  // A failed load must not look like "No orders yet".
  const [loadError, setLoadError] = useState(false);

  const loadOrders = useCallback(async (isRefreshing = false) => {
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
            itemsList = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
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
            status: order.status === 'refund_requested' ? 'Refund Requested' :
                    order.status ? (order.status.charAt(0).toUpperCase() + order.status.slice(1)) : 'Processing',
            rawStatus: order.status,
            tracking_number: order.tracking_number ?? null,
            items: itemsList.map((i: any) => i.title || "Untitled Product"),
            total: Number(order.total_amount) || 0,
            tax: Number(order.tax_amount) || 0,
            shipping: order.shipping_address ?? null,
            created_at: order.created_at,
            total_amount: Number(order.total_amount) || 0,
          };
        });
        setOrders(mapped);
      }
      setLoadError(false);
    } catch (err) {
      console.error('[Orders] Load error:', err);
      setLoadError(true);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedOnce.current) {
        loadOrders(false);
      } else {
        loadOrders(true);
      }
    }, [loadOrders])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadOrders(true);
  };

  const submitRefundRequest = async () => {
    if (!refundReason.trim()) {
      Alert.alert('Validation Error', 'Reason cannot be blank.');
      return;
    }
    if (!user?.id || !refundOrderId) return;

    setIsSubmittingRefund(true);
    try {
      await orderService.requestRefund(refundOrderId, refundReason.trim());

      Alert.alert('Submitted', 'Your refund request has been submitted. Our team will review it shortly.');
      
      setOrders(prev => prev.map(o => o.id === refundOrderId ? { ...o, status: 'Refund Requested', rawStatus: 'refund_requested' } : o));
      
      setShowRefundModal(false);
      setRefundReason("");
      setRefundOrderId(null);
    } catch (e: any) {
      console.error('[Refund] Error:', e);
      Alert.alert('Error', e.message || 'Failed to submit refund request. Please try again.');
    } finally {
      setIsSubmittingRefund(false);
    }
  };

  const generateInvoice = async (order: any) => {
    setSharingId(order.id);
    try {
      let buyerName = 'Valued Customer';
      let buyerPhone = '';
      let buyerGstin: string | undefined;

      if (user) {
        buyerName = user.name || buyerName;
        buyerPhone = user.phone || '';
      }

      // Resolve shipping address — stored as JSON object in order.shipping
      const addr = order.shipping;
      const billingAddress = {
        name: addr?.name || buyerName,
        line1: addr?.address || '',
        city: addr?.city || '',
        state: addr?.state || 'Andhra Pradesh',
        pincode: addr?.pincode || '',
        phone: addr?.phone || buyerPhone || undefined,
        gstin: buyerGstin,
      };

      // Rebuild line items from order.items (array of title strings)
      // orders table only stores titles, so we reconstruct best-effort items
      const rawItems: string[] = order.items && order.items.length > 0
        ? order.items
        : ['Course/Product Purchase'];

      const perItemTotal = order.total / rawItems.length;
      const invoiceItems: InvoiceLineItem[] = rawItems.map((title: string) => ({
        description: title,
        // Heuristic: titles containing 'kit' or 'board' are physical
        hsnSac: /kit|board|module|sensor|component/i.test(title) ? '84733099' : '999294',
        isService: !/kit|board|module|sensor|component/i.test(title),
        quantity: 1,
        unitPrice: parseFloat(perItemTotal.toFixed(2)),
        discountAmount: 0,
        gstRate: 18,
      }));

      const seller = await fetchSellerSettings();
      const invoiceNumber = await generateInvoiceNumber();

      const html = buildInvoiceHtml(
        {
          invoiceNumber,
          invoiceDate: new Date(order.created_at),
          paymentId: order.id,
          items: invoiceItems,
          billingAddress,
          shippingAddress: addr ? billingAddress : undefined,
          shippingFee: 0,
          totalDiscount: 0,
        },
        seller
      );

      const { uri } = await Print.printToFileAsync({ html, base64: false });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    } catch (e) {
      console.error('[Invoice] Error generating invoice:', e);
      Alert.alert('Error', 'Failed to generate or share invoice.');
    } finally {
      setSharingId(null);
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ScreenHeader title="My orders" />
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator size="large" color={colors.teal} />
          <Text style={{ marginTop: 12, fontSize: 14, color: colors.slate, fontFamily: "Inter_500Medium" }}>Loading your orders…</Text>
        </View>
      </View>
    );
  }

  // Badge colours from the theme tints (work in light and dark).
  const getStatusTint = (status: string): Tint => {
    const s = status.toLowerCase();
    if (s === "paid" || s === "packed" || s === "shipped" || s === "out_for_delivery" || s === "out for delivery") return "ice";
    if (s === "completed" || s === "delivered") return "sprout";
    if (s === "failed" || s === "refunded" || s === "refund requested" || s === "refund_requested") return "peach";
    return "butter";
  };
  // M-13: an unpaid order is shown as "Payment pending", the same words as its tracking.
  const statusLabel = (order: any) =>
    order.rawStatus === "pending" ? "Payment pending" : String(order.status).replace(/_/g, " ");
  const isUnpaid = (order: any) => order.rawStatus === "pending" || order.rawStatus === "failed";
  const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  // Red-orange is too dark on the navy card (2.9:1); dark mode uses orange.
  const removeColor = colors.isDark ? colors.orange : colors.destructive;
  const closeRefundModal = () => {
    setShowRefundModal(false);
    setRefundReason("");
    setRefundOrderId(null);
  };

  const filteredOrders = filterOrderId
    ? orders.filter(o => o.id === filterOrderId)
    : orders;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="My orders" />

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.teal]}
            tintColor={colors.teal}
          />
        }
      >
        {filterOrderId && (
          <View style={[styles.filterBar, { backgroundColor: colors.cloud, borderColor: colors.line }]}>
            <Text style={{ fontSize: 13, color: colors.foreground, fontFamily: "Inter_600SemiBold", flex: 1 }}>
              Showing order #{filterOrderId.toUpperCase()}
            </Text>
            <Pressable
              onPress={() => router.setParams({ id: undefined })}
              accessibilityRole="button"
              accessibilityLabel="Show all orders"
              hitSlop={8}
            >
              <Text style={{ fontSize: 13, color: colors.teal, fontFamily: "Inter_600SemiBold" }}>
                Show all →
              </Text>
            </Pressable>
          </View>
        )}

        {loadError && orders.length > 0 && (
          <View style={{ marginBottom: 14 }}>
            <LoadErrorNotice
              message="Couldn't refresh your orders. Showing what was loaded before."
              onRetry={onRefresh}
              retrying={refreshing}
            />
          </View>
        )}

        {loadError && orders.length === 0 ? (
          <LoadErrorNotice
            variant="card"
            message="We couldn't load your orders. Please try again."
            onRetry={onRefresh}
            retrying={refreshing}
          />
        ) : filteredOrders.length === 0 ? (
          filterOrderId ? (
            <EmptyState
              icon="search-outline"
              title="Order not found"
              message="This order isn't in your order list."
              actionLabel="Show all orders"
              onAction={() => router.setParams({ id: undefined })}
              style={styles.empty}
            />
          ) : (
            <EmptyState
              icon="cube-outline"
              title="No orders yet"
              message="Kits you order will show up here."
              actionLabel="Browse kits"
              onAction={() => router.push("/(tabs)/store")}
              tint="peach"
              style={styles.empty}
            />
          )
        ) : (
          filteredOrders.map((order) => {
            const tint = getStatusTint(order.status);
            return (
              <View key={order.id} style={[styles.orderCard, { backgroundColor: colors.card, borderColor: colors.outline }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <View style={[styles.statusBadge, { backgroundColor: colors[tint] }]}>
                    <Text style={[styles.statusText, { color: colors[`${tint}Ink` as const] }]}>
                      {statusLabel(order)}
                    </Text>
                  </View>
                  <Text style={[styles.date, { color: colors.slate }]}>{order.date}</Text>
                </View>
                <Text style={[styles.orderId, { color: colors.slate }]} selectable>Order #{order.id.toUpperCase()}</Text>
                {order.items.map((item: string, i: number) => (
                  <View key={i} style={styles.itemRow}>
                    <View style={[styles.itemDot, { backgroundColor: colors.teal }]} />
                    <Text style={[styles.item, { color: colors.foreground }]}>{item}</Text>
                  </View>
                ))}
                <View style={[styles.totalRow, { borderTopColor: colors.line }]}>
                  <Text style={[styles.totalLabel, { color: colors.slate }]}>
                    {isUnpaid(order) ? "Order total" : "Total paid"}
                  </Text>
                  <Text style={[styles.totalAmount, { color: colors.foreground }]}>{inr(order.total)}</Text>
                </View>
                {order.tax > 0 && (
                  <Text style={[styles.date, { color: colors.slate }]}>
                    Includes GST: {inr(order.tax)}
                  </Text>
                )}
                {order.shipping?.address && (
                  <View style={{ marginTop: 6, gap: 2 }}>
                    <Text style={[styles.date, { color: colors.foreground, fontFamily: "Inter_600SemiBold" }]}>
                      Ship to: {order.shipping.name}
                    </Text>
                    <Text style={[styles.date, { color: colors.slate }]}>
                      {order.shipping.address}{order.shipping.city ? `, ${order.shipping.city}` : ""}
                    </Text>
                    {order.shipping.phone && (
                      <Text style={[styles.date, { color: colors.slate }]}>
                        {order.shipping.phone}
                      </Text>
                    )}
                    {/* Order Tracking Timeline */}
                    <OrderTrackingTimeline status={order.rawStatus} trackingNumber={order.tracking_number} />
                  </View>
                )}

                <View style={styles.actionRow}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.invoiceBtn,
                      { borderColor: colors.outline, backgroundColor: pressed ? colors.cloud : colors.card },
                    ]}
                    onPress={() => generateInvoice(order)}
                    disabled={sharingId === order.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Download invoice for order ${order.id}`}
                    accessibilityState={{ busy: sharingId === order.id }}
                  >
                    {sharingId === order.id ? (
                      <ActivityIndicator size="small" color={colors.foreground} />
                    ) : (
                      <Ionicons name="download-outline" size={15} color={colors.foreground} />
                    )}
                    <Text style={[styles.invoiceBtnText, { color: colors.foreground }]}>
                      {sharingId === order.id ? 'Generating...' : 'Invoice'}
                    </Text>
                  </Pressable>

                  {(order.rawStatus === 'completed' || order.rawStatus === 'failed') && (
                    <Pressable
                      style={({ pressed }) => [
                        styles.refundBtn,
                        { borderColor: colors.line, backgroundColor: pressed ? colors.cloud : colors.card },
                      ]}
                      onPress={() => {
                        setRefundOrderId(order.id);
                        setRefundReason("");
                        setShowRefundModal(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Request a refund for order ${order.id}`}
                    >
                      <Ionicons name="refresh" size={15} color={removeColor} />
                      <Text style={[styles.refundBtnText, { color: removeColor }]}>Request refund</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Refund Request Modal */}
      <Modal
        visible={showRefundModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isSubmittingRefund) {
            closeRefundModal();
          }
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.outline }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]} accessibilityRole="header">Request a refund</Text>
            <Text style={[styles.modalSubtitle, { color: colors.slate }]}>
              Please describe your reason for requesting a refund (max 200 characters).
            </Text>
            <TextInput
              style={[styles.textArea, { color: colors.foreground, borderColor: colors.line, backgroundColor: colors.card }]}
              multiline
              numberOfLines={4}
              value={refundReason}
              onChangeText={(text) => {
                if (text.length <= 200) {
                  setRefundReason(text);
                }
              }}
              placeholder="Enter reason here..."
              placeholderTextColor={colors.slate}
              accessibilityLabel="Reason for refund"
            />
            <Text style={[styles.charCount, { color: colors.slate }]}>
              {refundReason.trim().length}/200
            </Text>

            <View style={styles.modalBtnRow}>
              <MFButton
                title="Cancel"
                variant="secondary"
                onPress={closeRefundModal}
                disabled={isSubmittingRefund}
                style={{ flex: 1 }}
              />
              <MFButton
                title="Submit"
                accessibilityLabel="Submit refund request"
                variant="primary"
                onPress={submitRefundRequest}
                loading={isSubmittingRefund}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  empty: { flex: 1, paddingVertical: 60 },
  filterBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    marginBottom: 16,
    gap: 10,
  },
  orderCard: { borderRadius: 18, borderWidth: 2, padding: 16, marginBottom: 14, gap: 8 },
  orderId: { fontSize: 12, fontFamily: "Inter_500Medium" },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  date: { fontSize: 12, fontFamily: "Inter_400Regular" },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  itemDot: { width: 6, height: 6, borderRadius: 3 },
  item: { fontSize: 15, fontFamily: "Fredoka_600SemiBold", flex: 1 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 10, borderTopWidth: 1.5, marginTop: 4 },
  totalLabel: { fontSize: 13, fontFamily: "Inter_500Medium" },
  totalAmount: { fontSize: 18, fontFamily: "Fredoka_700Bold" },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  invoiceBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 16, borderRadius: 999, borderWidth: 2 },
  invoiceBtnText: { fontSize: 13, fontFamily: 'Fredoka_600SemiBold' },
  refundBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 16, borderRadius: 999, borderWidth: 2 },
  refundBtnText: { fontSize: 13, fontFamily: 'Fredoka_600SemiBold' },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContent: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 2,
    padding: 24,
    gap: 16,
  },
  modalTitle: {
    fontSize: 20,
    fontFamily: "Fredoka_700Bold",
  },
  modalSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: "Inter_400Regular",
  },
  textArea: {
    borderWidth: 2,
    borderRadius: 14,
    padding: 12,
    height: 100,
    textAlignVertical: "top",
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  charCount: {
    alignSelf: "flex-end",
    fontSize: 11,
    marginTop: -8,
    fontFamily: "Inter_400Regular",
  },
  modalBtnRow: {
    flexDirection: "row",
    gap: 12,
  },
});