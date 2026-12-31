import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeIntent, type IntentScope } from "./intent-codec";

const KEY = "0b6c1a52-8f0e-4c55-9a43-2f8f8d7c1e11";
const NOW = new Date("2027-01-05T10:00:00Z");
const LATER = new Date("2027-01-05T10:20:00Z");
const SCOPE: IntentScope = {
  slug: "three-months",
  addonSlugs: [],
  coupon: "",
  totalMinor: 64_900,
  locale: "ar",
  contractVersion: null,
  payPlan: null,
};

const jar = new Map<string, string>();
const set = vi.fn((name: string, value: string, options: unknown) => {
  jar.set(name, value);
  return options;
});
vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
      set,
    }),
}));
const findUnique = vi.fn();
vi.mock("../db", () => ({ getDb: () => ({ order: { findUnique } }) }));
const site = { url: "https://club.example" };
const summary = vi.fn();
vi.mock("@masar/db", () => ({ getOrderPaymentSummary: summary }));
const MIN_PAYMENT_MINUTES = 10;
const runtime: { value: { deps: { minPaymentMinutes: number } } | null } = { value: null };
vi.mock("../payments/runtime", () => ({ getPayments: () => runtime.value }));
vi.mock("../env", () => ({ getEnv: () => ({ SITE_URL: site.url }) }));
vi.mock("../logger", () => ({ logger: { error: vi.fn() } }));

const { reusableIntent, saveIntent } = await import("./intent");
const COOKIE = "masar_checkout_intent";

afterEach(() => {
  jar.clear();
  set.mockClear();
  findUnique.mockReset();
  summary.mockReset();
  runtime.value = null;
  site.url = "https://club.example";
});

describe("نية الشراء في المتصفح", () => {
  it("بلا كوكي ⇒ مفتاح جديد، ولا قراءة قاعدة", async () => {
    expect(await reusableIntent(SCOPE, NOW)).toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("طلب معلّق في مهلته بالنية نفسها ⇒ مفتاحه يُعاد", async () => {
    jar.set(COOKIE, encodeIntent(KEY, SCOPE));
    findUnique.mockResolvedValueOnce({
      id: "o1",
      status: "pending_payment",
      expiresAt: LATER,
      contract: null,
    });
    expect(await reusableIntent(SCOPE, NOW)).toEqual({ idempotencyKey: KEY, signature: "" });
    expect(findUnique).toHaveBeenCalledWith({
      where: { idempotencyKey: KEY },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        contract: { select: { contractVersion: true, signerName: true } },
      },
    });
    expect(summary).not.toHaveBeenCalled();
  });

  it("موقّع على النسخة المنشورة نفسها ⇒ يعود الاسم معه؛ وعلى غيرها لا يعود", async () => {
    const scope = { ...SCOPE, contractVersion: "v2" };
    jar.set(COOKIE, encodeIntent(KEY, scope));
    for (const [contractVersion, signature] of [
      ["v2", "سارة العتيبي"],
      ["v1", ""],
    ] as const) {
      findUnique.mockResolvedValueOnce({
        id: "o1",
        status: "pending_payment",
        expiresAt: LATER,
        contract: { contractVersion, signerName: "سارة العتيبي" },
      });
      expect(await reusableIntent(scope, NOW)).toEqual({ idempotencyKey: KEY, signature });
    }
  });

  describe("بمزوّد دفع: المفتاح يُعاد ما دام الدفع يستطيع أن يبدأ", () => {
    const pending = (expiresAt: Date) => ({
      id: "o1",
      status: "pending_payment",
      expiresAt,
      contract: null,
    });
    const minutesLeft = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
    const noLive = { liveAttempt: null, lastAttemptFailed: false, hasOpenIncident: false };

    it("وقت كافٍ لمحاولة جديدة بلا جلسة حيّة ⇒ المفتاح نفسه", async () => {
      runtime.value = { deps: { minPaymentMinutes: MIN_PAYMENT_MINUTES } };
      jar.set(COOKIE, encodeIntent(KEY, SCOPE));
      findUnique.mockResolvedValueOnce(pending(LATER));
      summary.mockResolvedValueOnce(noLive);
      expect(await reusableIntent(SCOPE, NOW)).toEqual({ idempotencyKey: KEY, signature: "" });
    });

    it("آخر المهلة بلا جلسة حيّة: الدفع سيُرفض ⇒ مفتاح جديد لا عودة إلى طلب لا يُدفع", async () => {
      runtime.value = { deps: { minPaymentMinutes: MIN_PAYMENT_MINUTES } };
      jar.set(COOKIE, encodeIntent(KEY, SCOPE));
      findUnique.mockResolvedValueOnce(pending(minutesLeft(MIN_PAYMENT_MINUTES)));
      summary.mockResolvedValueOnce(noLive);
      expect(await reusableIntent(SCOPE, NOW)).toBeNull();
      expect(summary).toHaveBeenCalledWith(expect.anything(), "o1");
    });

    it("آخر المهلة وجلسة حيّة عند المزوّد ⇒ المفتاح نفسه فتُستكمل هي", async () => {
      runtime.value = { deps: { minPaymentMinutes: MIN_PAYMENT_MINUTES } };
      jar.set(COOKIE, encodeIntent(KEY, SCOPE));
      findUnique.mockResolvedValueOnce(pending(minutesLeft(MIN_PAYMENT_MINUTES)));
      summary.mockResolvedValueOnce({
        ...noLive,
        liveAttempt: { provider: "fake", status: "pending", deadlineAt: minutesLeft(5) },
      });
      expect(await reusableIntent(SCOPE, NOW)).toEqual({ idempotencyKey: KEY, signature: "" });
    });
  });

  it("نية أخرى (كوبون أو سعر تغيّر) ⇒ مفتاح جديد بلا قراءة قاعدة", async () => {
    jar.set(COOKIE, encodeIntent(KEY, SCOPE));
    expect(await reusableIntent({ ...SCOPE, coupon: "DEMO10" }, NOW)).toBeNull();
    expect(await reusableIntent({ ...SCOPE, totalMinor: 1 }, NOW)).toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("الطلب مدفوع أو مغلق أو فاتت مهلته أو غير موجود ⇒ مفتاح جديد، فلا حلقة إلى طلب منتهٍ", async () => {
    const orders = [
      { id: "o1", status: "fulfilled", expiresAt: LATER },
      { id: "o1", status: "paid", expiresAt: LATER },
      { id: "o1", status: "expired", expiresAt: LATER },
      { id: "o1", status: "cancelled", expiresAt: LATER },
      { id: "o1", status: "pending_payment", expiresAt: NOW },
      null,
    ];
    for (const order of orders) {
      jar.set(COOKIE, encodeIntent(KEY, SCOPE));
      findUnique.mockResolvedValueOnce(order);
      expect(await reusableIntent(SCOPE, NOW), JSON.stringify(order)).toBeNull();
    }
  });

  it("الحفظ: كوكي httpOnly و SameSite=Lax، و Secure على https وحده", async () => {
    await saveIntent(KEY, SCOPE);
    expect(set).toHaveBeenLastCalledWith(COOKIE, encodeIntent(KEY, SCOPE), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 7200,
    });
    site.url = "http://127.0.0.1:3102";
    await saveIntent(KEY, SCOPE);
    expect(set).toHaveBeenLastCalledWith(
      COOKIE,
      expect.any(String),
      expect.objectContaining({ secure: false }),
    );
  });
});
