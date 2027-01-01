import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { ScreenHeader } from "@/components/ScreenHeader";
import { isPlayBillingEnabled } from "@/services/playBillingService";

const FAQS = [
  { q: "How do I create an account on MakersFlow?", a: "Download the MakersFlow app and tap Sign Up. Enter your name, email, phone number, grade, and school. You can also sign up using your Google account for faster registration." },
  { q: "How do I reset my password?", a: "On the login screen, tap Forgot Password and enter your registered email. You will receive a password reset link within a few minutes. Check your spam folder if you do not see it." },
  { q: "How do I enroll in a course?", a: "Open any free course and tap Enroll for Free. It is available instantly. Premium courses that your account already has access to appear automatically after you sign in. If a course you have access to does not appear, make sure you are signed in with the same account and pull down to refresh, or contact support." },
  { q: "Can I download course resources and study materials?", a: "Yes. Once enrolled, open the course and go to the Resources tab to download PDFs, notes, and study material for offline use." },
  { q: "How do I get my course completion certificate?", a: "Complete all modules and pass the final quiz of a course. Your certificate will be generated automatically and available to download from Profile → Achievements & Certificates." },
  { q: "How do I track my order?", a: "Go to Profile → My Orders and tap on your order. You will see a tracking timeline showing Payment pending, Payment Confirmed, Packed, Shipped, Out for Delivery, and Delivered stages." },
  { q: "How long does delivery take?", a: "Standard delivery takes 3–7 business days depending on your location. Remote areas may take 7–14 business days. You will receive a tracking number once your order is shipped." },
  { q: "What payment methods are accepted in the store?", a: "For physical products and kits in the store, we accept UPI, Debit Cards, Credit Cards, Net Banking, and popular wallets via Razorpay. All transactions are encrypted." },
  {
    q: "What is the refund and replacement policy?",
    a: "All kit and store product sales are final. We do not offer refunds or replacements after a purchase is completed. Courses bought in the Android app through Google Play follow Google Play's refund policy.\n\nIf you receive a damaged, defective, or incorrect product, contact our Support Team within 48 hours of delivery with your order details, clear photos, and an unboxing video (mandatory). After verification, we will review and resolve if eligible.",
  },
  { q: "The app is not loading or showing an error. What should I do?", a: "Try these steps:\n1. Check your internet connection.\n2. Close and reopen the app.\n3. Clear the app cache from phone settings.\n4. Update the app from the Play Store.\nIf the issue persists, contact us at team.makersflow@gmail.com." },
];

// Shown only when course purchases through Google Play are switched on.
// Never mention the website or its prices here (Google Play payments policy).
const PLAY_FAQS = [
  { q: "How do I buy a premium course?", a: "Open the course and tap Buy course. Payment is handled securely by Google Play, using the payment methods Google Play offers you. The course unlocks as soon as Google Play confirms your payment." },
  { q: "My payment is pending. What happens?", a: "Some payment methods, such as UPI, can take a little while to complete. You don't need to pay again: the course unlocks automatically once Google Play confirms your payment. Opening the app again also checks for it." },
  { q: "I bought a course, but it's still locked.", a: "Make sure you are signed in with the same account you used to buy it, then close and reopen the app or pull down to refresh on the course page. If it's still locked, contact us at team.makersflow@gmail.com with your Google Play order ID (it starts with GPA.), which you'll find in your Google Play order history." },
  { q: "Can I get a refund for a course bought in the app?", a: "Course purchases made in the app are processed by Google Play, so refunds are handled by Google Play under Google Play's refund policy. You can request one from your Google Play order history. If a purchase is refunded, access to that course is removed." },
];

const ENROLL_FAQ = FAQS.findIndex((f) => f.q === "How do I enroll in a course?");
const VISIBLE_FAQS = isPlayBillingEnabled()
  ? [...FAQS.slice(0, ENROLL_FAQ + 1), ...PLAY_FAQS, ...FAQS.slice(ENROLL_FAQ + 1)]
  : FAQS;

export default function HelpScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState<number | null>(null);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Help & Support" />

      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Contact card */}
        <View style={[styles.contactCard, { backgroundColor: colors.mint, borderColor: colors.outline }]}>
          <Text style={[styles.contactTitle, { color: colors.foreground }]} accessibilityRole="header">Contact us</Text>
          <View style={styles.contactRow}>
            <View style={[styles.contactIcon, { backgroundColor: colors.card, borderColor: colors.outline }]}>
              <Ionicons name="mail-outline" size={18} color={colors.foreground} />
            </View>
            <View>
              <Text style={[styles.contactLabel, { color: colors.bodySlate }]}>Email Support</Text>
              <Text style={[styles.contactValue, { color: colors.foreground }]} selectable>team.makersflow@gmail.com</Text>
            </View>
          </View>
          <View style={styles.contactRow}>
            <View style={[styles.contactIcon, { backgroundColor: colors.card, borderColor: colors.outline }]}>
              <Ionicons name="call-outline" size={18} color={colors.foreground} />
            </View>
            <View>
              <Text style={[styles.contactLabel, { color: colors.bodySlate }]}>Phone Support</Text>
              <Text style={[styles.contactValue, { color: colors.foreground }]} selectable>+91 83095 89858</Text>
            </View>
          </View>
        </View>

        {/* Refund policy highlight card */}
        <View style={[styles.policyCard, { backgroundColor: colors.peach, borderColor: colors.outline }]}>
          <View style={styles.policyCardHeader}>
            <Ionicons name="information-circle-outline" size={18} color={colors.peachInk} />
            <Text style={[styles.policyCardTitle, { color: colors.peachInk }]}>Refund & Replacement Policy</Text>
          </View>
          <Text style={[styles.policyCardBody, { color: colors.foreground }]}>
            All kit and store product sales are final. We do not offer refunds or replacements after a purchase has been completed. Courses bought in the Android app through Google Play follow Google Play's refund policy.
          </Text>
          <Text style={[styles.policyCardBody, { color: colors.foreground, marginTop: 6 }]}>
            If you receive a damaged, defective, or incorrect product, contact us within{" "}
            <Text style={{ fontFamily: "Inter_600SemiBold" }}>48 hours of delivery</Text> with order details, clear photos, and an{" "}
            <Text style={{ fontFamily: "Inter_600SemiBold" }}>unboxing video (mandatory)</Text>. After verification, we will review and resolve if eligible.
          </Text>
        </View>

        <Text style={[styles.faqTitle, { color: colors.foreground }]} accessibilityRole="header">Frequently Asked Questions</Text>

        {VISIBLE_FAQS.map((faq, idx) => {
          const open = expanded === idx;
          return (
            <Pressable
              key={idx}
              style={({ pressed }) => [
                styles.faqItem,
                { backgroundColor: pressed ? colors.cloud : colors.card, borderColor: open ? colors.outline : colors.line },
              ]}
              onPress={() => setExpanded(open ? null : idx)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={faq.q}
            >
              <View style={styles.faqHeader}>
                <Text style={[styles.faqQ, { color: colors.foreground, flex: 1 }]}>{faq.q}</Text>
                <Ionicons name={open ? "remove" : "add"} size={20} color={colors.foreground} />
              </View>
              {open && (
                <Text style={[styles.faqA, { color: colors.bodySlate }]}>{faq.a}</Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contactCard: { borderRadius: 18, borderWidth: 2, padding: 18, gap: 12 },
  contactTitle: { fontSize: 18, fontFamily: "Fredoka_700Bold" },
  contactRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  contactIcon: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  contactLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  contactValue: { fontSize: 15, fontFamily: "Fredoka_600SemiBold" },
  policyCard: { borderRadius: 18, borderWidth: 2, padding: 16, gap: 4 },
  policyCardHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  policyCardTitle: { fontSize: 15, fontFamily: "Fredoka_700Bold" },
  policyCardBody: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 20 },
  faqTitle: { fontSize: 20, fontFamily: "Fredoka_700Bold", marginTop: 6 },
  faqItem: { borderRadius: 16, borderWidth: 2, padding: 16, gap: 8 },
  faqHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  faqQ: { fontSize: 15, fontFamily: "Fredoka_600SemiBold", lineHeight: 20 },
  faqA: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 21 },
});
