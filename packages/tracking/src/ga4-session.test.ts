import type { PurchaseContext } from "@masar/db";
import { GA_SESSION_WINDOW_MS } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { buildPurchase, type PurchaseInput } from "./payloads";

/** القرار 172: `session_id` جلسة الوسم مع شراء GA4، وغيابه لا يوقف الإرسال. */
const SESSION = "1763629000";
const SESSION_START = new Date(Number(SESSION) * 1000);
const PAID_AT = new Date(SESSION_START.getTime() + 5 * 60_000);

const purchase: PurchaseContext = {
  orderId: "0193a1b2-0000-7000-8000-000000000001",
  reference: "MSR-0000042",
  customerId: "0193a1b2-0000-7000-8000-0000000000aa",
  phoneE164: "+966512345678",
  locale: "ar",
  totalMinor: 149_950,
  currency: "SAR",
  paidAt: PAID_AT,
  items: [{ slug: "six-months", nameAr: "ستة أشهر", nameEn: "Six months", totalMinor: 149_950 }],
  consentAnalytics: true,
  consentAds: false,
  firstTouch: null,
  lastTouch: null,
  gaClientId: "1234567890.1700000000",
  gaSessionId: SESSION,
  fbp: null,
  fbc: null,
  scid: null,
  ttp: null,
  obref: null,
  opprefCookie: null,
  clientIp: null,
  userAgent: null,
  pageUrl: null,
  purgedAt: null,
};

function build(overrides: Partial<PurchaseContext>, now: Date) {
  const input: PurchaseInput = {
    purchase: { ...purchase, ...overrides },
    eventId: `purchase.${purchase.orderId}`,
    config: { measurementId: "G-ABC1234" },
    secret: "server-token-1234",
    siteUrl: "https://masar.test",
    now,
  };
  const built = buildPurchase("ga4", input);
  if (built.kind !== "request") {
    throw new Error(`لم يُبنَ: ${built.reason}`);
  }
  const body = JSON.parse(built.request.body) as {
    client_id: string;
    timestamp_micros: number;
    events: { name: string; params: Record<string, unknown> }[];
  };
  return { body, params: body.events[0]?.params ?? {} };
}

describe("GA4: رقم الجلسة في حدث الشراء", () => {
  it("برقم جلسة مختوم وداخل المهلة: session_id نصًّا كما خُتم، وبقية الحمولة كما هي", () => {
    const { body, params } = build({}, PAID_AT);
    expect(params.session_id).toBe(SESSION);
    expect(params).toMatchObject({ transaction_id: "MSR-0000042", value: 1499.5, currency: "SAR" });
    expect(body.client_id).toBe("1234567890.1700000000");
    expect(body.timestamp_micros).toBe(PAID_AT.getTime() * 1000);
  });

  it("بلا رقم جلسة: الشراء يُرسل والمعامل غائب لا null", () => {
    const { body, params } = build({ gaSessionId: null }, PAID_AT);
    expect("session_id" in params).toBe(false);
    expect(body.events[0]?.name).toBe("purchase");
    expect(params.transaction_id).toBe("MSR-0000042");
  });

  it("إرسال بعد 24 ساعة من بدء الجلسة (إعادة محاولة أو دفع متأخر): يُحذف المعامل ويُرسل الشراء", () => {
    const late = new Date(SESSION_START.getTime() + GA_SESSION_WINDOW_MS + 1000);
    const { params } = build({}, late);
    expect("session_id" in params).toBe(false);
    expect(params.transaction_id).toBe("MSR-0000042");
    const edge = new Date(SESSION_START.getTime() + GA_SESSION_WINDOW_MS);
    expect(build({}, edge).params.session_id).toBe(SESSION);
  });

  it("لا engagement_time_msec مختلق", () => {
    expect("engagement_time_msec" in build({}, PAID_AT).params).toBe(false);
  });
});
