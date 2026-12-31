// Google Play Billing for courses (M1-2). Run: node --test artifacts/mobile/tests/*.test.ts
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("Google Play Billing service", () => {
  const svc = read("services/playBillingService.ts");
  const commerce = read("constants/commerce.ts");

  test("the new switch exists and is off; the old Razorpay course switch stays off", () => {
    assert.match(commerce, /export const PLAY_BILLING_COURSES = true as const;/);
    assert.match(commerce, /export const DIGITAL_COURSE_PURCHASES_IN_APP = false as const;/);
  });

  test("the course API's play_product_id reaches the course page", () => {
    // Without it the course page never asks Google for the price and shows "Premium".
    const provider = read("services/courseDataProvider.ts");
    assert.match(provider, /play_product_id: typeof raw\.play_product_id === 'string'/);
  });

  test("billing only runs on Android with the switch on", () => {
    assert.match(svc, /PLAY_BILLING_COURSES && Platform\.OS === 'android'/);
    assert.match(svc, /if \(!isPlayBillingEnabled\(\)\) return false;/);
  });

  test("purchases are sent to the server's verify route, tagged with the student's account", () => {
    assert.match(svc, /'\/payments\/google-play\/verify'/);
    assert.match(svc, /purchase_token: token/);
    assert.match(svc, /CryptoDigestAlgorithm\.SHA256, String\(userId\)/);
    assert.match(svc, /obfuscatedAccountId: accountHash/);
    assert.doesNotMatch(svc, /obfuscatedAccountId: String\(userId\)/);
  });

  test("the app never confirms delivery itself: only the server acknowledges", () => {
    assert.doesNotMatch(svc, /\bfinishTransaction\s*\(/);
    assert.doesNotMatch(svc, /import\s*\{[^}]*\bfinishTransaction\b[^}]*\}\s*from 'expo-iap'/);
  });

  test("pending purchases are not unlocked, and restore only resends unconfirmed purchases", () => {
    assert.match(svc, /purchaseState === 'pending'[\s\S]{0,200}status: 'pending'/);
    assert.match(svc, /isAcknowledgedAndroid === true\) continue;/);
  });

  test("cancel and already-owned are handled", () => {
    assert.match(svc, /ErrorCode\.UserCancelled/);
    assert.match(svc, /ErrorCode\.AlreadyOwned[\s\S]{0,200}restorePurchases\(\)/);
  });
});

describe("Google Play Billing restore at launch (M1-3)", () => {
  const gate = read("components/AppGate.tsx");

  test("AppGate resends unconfirmed purchases when signed in and when the app returns to the front", () => {
    assert.match(gate, /from "@\/services\/playBillingService"/);
    assert.match(gate, /if \(!user\?\.id \|\| !isPlayBillingEnabled\(\)\) return;\s*restorePurchases\(\)/);
    assert.match(gate, /nextState === "active"\) restorePurchases\(\)/);
  });
});

describe("Google Play Billing on the course page (M1-4)", () => {
  const page = read("app/course/[id].tsx");
  const buyBlock = page.slice(page.indexOf("not_owned + Google Play Billing"), page.indexOf("// not_owned: informational only"));

  test("the Buy button only shows with billing on, a Play product ID and Google's price", () => {
    assert.match(page, /isPlayBillingEnabled\(\) && course\.playProductId && playPrice \?/);
    assert.ok(buyBlock.includes("handleBuyCourse"));
  });

  test("with billing off, the old informational text is still there", () => {
    assert.match(page, /This course is not available on this account\./);
  });

  test("the buy flow never mentions the website or Razorpay", () => {
    assert.ok(buyBlock.length > 0);
    // Check what students see, not our own code comments.
    const visible = buyBlock.replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(visible, /website|makersflow\.in|razorpay|www\./i);
  });

  test("pending and failed states are shown, and owned reloads the course", () => {
    assert.match(page, /Payment pending\. The course unlocks as soon as Google Play confirms your payment\./);
    assert.match(page, /result\.status === "owned"\)[\s\S]{0,120}loadCourseData\(true\)/);
  });

  test("the course page re-checks unconfirmed purchases once per course", () => {
    assert.match(page, /playRestoreTried\.has\(pid\)/);
  });
});

describe("Google Play Billing server answers (verify route)", () => {
  const svc = read("services/playBillingService.ts");

  test("only 'unlocked' counts as owned; 'cancelled' is not owned", () => {
    assert.match(svc, /status === 'unlocked'\) return \{ status: 'owned'/);
    assert.match(svc, /status === 'cancelled'\)[\s\S]{0,80}status: 'failed'/);
    assert.doesNotMatch(svc, /return \{ status: 'owned', courseId: data\?\.course_id \?\? data\?\.courseId/);
  });

  test("409 and 503 get clear messages", () => {
    assert.match(svc, /status === 409\)/);
    assert.match(svc, /status === 503\)/);
  });
});

describe("Help and FAQ for in-app purchases (M1-7)", () => {
  const help = read("app/settings/help.tsx");
  const playFaqs = help.slice(help.indexOf("const PLAY_FAQS"), help.indexOf("const ENROLL_FAQ"));

  test("the purchase FAQs only show when Google Play billing is on", () => {
    assert.match(help, /const VISIBLE_FAQS = isPlayBillingEnabled\(\)/);
    assert.match(help, /\{VISIBLE_FAQS\.map\(/);
  });

  test("they never mention the website or Razorpay, and refunds go through Google Play", () => {
    assert.ok(playFaqs.length > 0);
    const visible = playFaqs.replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(visible, /website|makersflow\.in|razorpay|www\./i);
    assert.match(visible, /refunds are handled by Google Play/);
  });
});

