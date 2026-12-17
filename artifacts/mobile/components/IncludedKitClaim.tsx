/**
 * Included-kit claim and shipping payment (2026-11-12).
 *
 * NOT RELEASED: renders nothing unless FEATURE_FLAGS.INCLUDED_KIT_CLAIM is
 * true (it is false). The services refuse to run while the flag is off too.
 *
 * Mobile adaptation of the website's IncludedKitClaim (feat/kit-claim). Rules
 * and messages live in lib/includedKitClaim.ts (unit-tested):
 *   - the claim is the one whose course.id matches this course;
 *   - idempotency key is always "kit-claim-<claimId>";
 *   - retries reuse the order's stored shipping address;
 *   - shipping is paid with the existing RazorpayWebView, then
 *     POST /included-kits/verify-payment (unwrapped response).
 * Shipping for a physical kit is a physical-goods payment (allowed under the
 * Play Payments policy, C-5); no digital content is sold here.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";

import { isIncludedKitClaimEnabled } from "@/constants/featureFlags";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { apiRequest } from "@/lib/auth/apiClient";
import {
  buildClaimRequest,
  claimErrorMessage,
  claimView,
  findClaimForCourse,
  interpretClaimResult,
  KIT_MESSAGES,
  type KitClaim,
} from "@/lib/includedKitClaim";
import { validateCheckoutParams } from "@/lib/razorpayCheckout";
import { RazorpayWebView, type RazorpayPaymentParams } from "@/components/RazorpayWebView";
import { MFButton } from "@/components/mf";
import { claimIncludedKit, fetchMyKitClaims, verifyKitPayment } from "@/services/includedKitService";

type SavedAddress = {
  id: string;
  full_name?: string;
  phone?: string;
  address_line1?: string;
  address_line2?: string | null;
  city?: string;
  state?: string;
  postal_code?: string;
  is_default?: boolean;
};

export function IncludedKitClaim({ courseId }: { courseId: string }) {
  // Build-time constant: the hooks below are never mounted when it is off.
  if (!isIncludedKitClaimEnabled()) return null;
  return <IncludedKitClaimEnabled courseId={courseId} />;
}

function IncludedKitClaimEnabled({ courseId }: { courseId: string }) {
  const colors = useColors();
  const { user } = useAuth();
  const [claim, setClaim] = useState<KitClaim | null>(null);
  const [pickingAddress, setPickingAddress] = useState(false);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [payment, setPayment] = useState<RazorpayPaymentParams | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setClaim(null);
      return;
    }
    try {
      const claims = await fetchMyKitClaims();
      if (mountedRef.current) setClaim(findClaimForCourse(claims, courseId));
    } catch {
      // Optional section: hide it rather than disturb the course page.
      if (mountedRef.current) setClaim(null);
    }
  }, [user?.id, courseId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!pickingAddress || !user?.id) return;
    let cancelled = false;
    setAddressesLoading(true);
    apiRequest<any>("/shipping-addresses")
      .then((res) => {
        const list: SavedAddress[] = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        if (cancelled) return;
        setAddresses(list.map((a) => ({ ...a, id: String(a.id) })));
        setSelectedId((cur) => cur ?? (list.find((a) => a.is_default)?.id ?? list[0]?.id ?? null)?.toString() ?? null);
      })
      .catch(() => {
        if (!cancelled) setAddresses([]);
      })
      .finally(() => {
        if (!cancelled) setAddressesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pickingAddress, user?.id]);

  async function confirm() {
    if (!claim || busyRef.current) return;
    const body = buildClaimRequest(claim, selectedId);
    if (!body) {
      // No stored address and none selected yet: ask for one.
      setPickingAddress(true);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const outcome = interpretClaimResult(await claimIncludedKit(body));
      if (outcome.action === "pay") {
        const address = addresses.find((a) => a.id === body.shippingAddressId);
        const params: RazorpayPaymentParams = {
          orderId: outcome.razorpayOrderId,
          amount: outcome.amountPaise,
          currency: outcome.currency,
          keyId: outcome.razorpayKeyId,
          name: address?.full_name ?? (user as any)?.name ?? "",
          email: (user as any)?.email ?? "",
          phone: address?.phone ?? "",
          description: `${claim.kit.name} kit shipping`,
        };
        if (!validateCheckoutParams(params).ok) {
          Alert.alert("Shipping payment", KIT_MESSAGES.paymentStartFailed);
          return;
        }
        setPayment(params);
        return;
      }
      if (outcome.action === "error") {
        Alert.alert("Shipping payment", outcome.message);
      } else {
        Alert.alert("Course kit", outcome.message);
        setPickingAddress(false);
      }
      await refresh();
    } catch (err) {
      Alert.alert("Course kit", claimErrorMessage(err));
      await refresh();
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }

  async function onPaymentSuccess(paymentId: string, orderId: string, signature: string) {
    setPayment(null);
    setBusy(true);
    try {
      const ok = await verifyKitPayment({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
      });
      Alert.alert(
        "Course kit",
        ok
          ? "Payment received. Your kit order is confirmed."
          : "We could not verify your payment. If money was deducted, contact support with ID: " + paymentId,
      );
    } catch (err) {
      Alert.alert("Course kit", claimErrorMessage(err));
    } finally {
      setPickingAddress(false);
      if (mountedRef.current) setBusy(false);
      await refresh();
    }
  }

  if (!user?.id || !claim) return null;

  const view = claimView(claim);
  // Redesign: theme tints so the box works in light and dark mode.
  const box = (tint: "sprout" | "butter" | "cloud") => ({
    marginTop: 4,
    padding: 14,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: tint === "cloud" ? colors.line : colors.outline,
    backgroundColor: colors[tint],
    gap: 10,
  });
  const ink = (tint: "sprout" | "butter") => colors[`${tint}Ink` as const];

  const paymentModal = (
    <RazorpayWebView
      visible={!!payment}
      params={payment}
      onSuccess={onPaymentSuccess}
      onFailure={() => {
        setPayment(null);
        Alert.alert("Shipping payment", "Payment was not completed. You can try again.");
        void refresh();
      }}
      onDismiss={() => {
        setPayment(null);
        void refresh();
      }}
    />
  );

  if (view.kind === "fulfilled") {
    return (
      <View style={box("sprout")}>
        <Text style={{ color: ink("sprout"), fontFamily: "Fredoka_600SemiBold", fontSize: 15 }}>Kit ordered ✓</Text>
        <Pressable onPress={() => router.push("/store/orders")} accessibilityRole="link" hitSlop={6}>
          <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>Track it in My Orders →</Text>
        </Pressable>
      </View>
    );
  }

  if (view.kind === "processing") {
    return (
      <View style={[box("butter"), { flexDirection: "row", alignItems: "center" }]}>
        <Ionicons name="time-outline" size={18} color={ink("butter")} />
        <Text style={{ color: ink("butter"), fontFamily: "Inter_600SemiBold", fontSize: 13, flex: 1 }}>{KIT_MESSAGES.processing}</Text>
      </View>
    );
  }

  const addressPicker = (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.foreground, fontFamily: "Fredoka_600SemiBold", fontSize: 15 }}>Ship your kit to</Text>
      {addressesLoading ? (
        <ActivityIndicator color={colors.teal} />
      ) : addresses.length === 0 ? (
        <Text style={{ color: colors.slate, fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18 }}>
          No saved addresses yet. Add a delivery address in the Store checkout, then come back here.
        </Text>
      ) : (
        addresses.map((a) => {
          const selected = selectedId === a.id;
          return (
            <Pressable
              key={a.id}
              onPress={() => setSelectedId(a.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              style={{
                flexDirection: "row",
                gap: 10,
                padding: 12,
                borderRadius: 14,
                borderWidth: 2,
                borderColor: selected ? colors.outline : colors.line,
                backgroundColor: selected ? colors.mint : colors.card,
              }}
            >
              <Ionicons
                name={selected ? "checkmark-circle" : "ellipse-outline"}
                size={20}
                color={selected ? colors.mintInk : colors.slate}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  {a.full_name ?? "Address"}
                  {a.is_default ? " (default)" : ""}
                </Text>
                <Text style={{ color: colors.slate, fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 }}>
                  {[a.address_line1, a.address_line2, a.city, a.state, a.postal_code].filter(Boolean).join(", ")}
                </Text>
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );

  if (view.kind === "payment_due") {
    const needsAddress = !view.addressId;
    const off = busy || (needsAddress && pickingAddress && !selectedId);
    return (
      <View style={box("butter")}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="time-outline" size={18} color={ink("butter")} />
          <Text style={{ color: ink("butter"), fontFamily: "Inter_600SemiBold", fontSize: 13, flex: 1 }}>
            Your kit order is waiting for the shipping payment.
          </Text>
        </View>
        {needsAddress && pickingAddress && addressPicker}
        <MFButton
          title={busy ? "Opening payment…" : "Complete shipping payment"}
          variant="primary"
          fullWidth
          disabled={off}
          onPress={() => (needsAddress && !pickingAddress ? setPickingAddress(true) : void confirm())}
        />
        {paymentModal}
      </View>
    );
  }

  // view.kind === "claim"
  if (!pickingAddress) {
    return (
      <MFButton
        title="Claim your free kit"
        variant="primary"
        fullWidth
        icon={<Ionicons name="gift-outline" size={18} color={colors.onOrange} />}
        onPress={() => setPickingAddress(true)}
      />
    );
  }

  return (
    <View style={box("cloud")}>
      {addressPicker}
      <MFButton
        title={busy ? "Confirming…" : "Confirm & order kit"}
        variant="primary"
        fullWidth
        disabled={busy || !selectedId}
        onPress={() => void confirm()}
      />
      <Text style={{ color: colors.slate, fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 }}>
        The kit is free. If shipping has a charge, you'll be asked to pay it next.
      </Text>
      {paymentModal}
    </View>
  );
}