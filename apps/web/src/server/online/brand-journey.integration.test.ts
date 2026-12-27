import { parsePaymentsConfig } from "@masar/payments";
import { BnplSimulator, SIM_TAMARA } from "@masar/payments/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  closeProgram,
  form,
  jar,
  mockRuntime,
  openProgramFor,
  payMember,
  pendingMember,
  target,
} from "@/test/online-member-harness";

/**
 * رحلة يلا ستارت على مضيف واحد (EA-021، القرار 144): عناوين عودة البوابات الثلاث ورابط البريد لكل مضيف،
 * بقاعدة حقيقية ومزوّدين محاكين. لا شبكة.
 */
const CLUB = "https://club.example";
const YALLA = "https://yalla.example";
const MAIL_URL = "https://mail.example/send";
const PURCHASE = "__Host-masar_online_purchase";
const SESSION = "__Host-masar_online_session";
const MIN_MINUTES = "10";

const payments = parsePaymentsConfig({
  ...{ PAYMENTS_MODE: "test", PAYMENTS_PROVIDER: "fake" },
  ...{ PAYMENTS_MIN_PAYMENT_MINUTES: MIN_MINUTES, PAYMENTS_FAKE_WEBHOOK_SECRET: "f".repeat(32) },
});
if (!payments.ok) throw new Error("fixture");
const env = {
  SITE_URL: CLUB,
  YALLA_START_DOMAIN: "yalla.example" as string | null,
  DATABASE_URL: process.env.DATABASE_URL ?? "",
  PAYMENTS: payments.value,
  // مفتاح محدِّد المحاولات المشترك (القرار 147)
  ADMIN_SECRET_KEY: new Uint8Array(32).fill(3),
};
let host = "yalla.example";
let clientIp = 0;
let sent: { readonly url: string; readonly body: string }[] = [];

mockRuntime();
// الإرسال يجري بعد الرد (`after`)، فيُجمع هنا ويُنتظر قبل قراءة ما أُرسل.
const deferred: Promise<void>[] = [];
vi.doMock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    deferred.push(task());
  },
}));
const flushDeferred = () => Promise.all(deferred.splice(0));
vi.doMock("@/server/env", () => ({ getEnv: () => env }));
vi.doMock("next/headers", () => ({
  headers: () => {
    clientIp += 1;
    const forwarded = `203.0.113.${String(clientIp % 250)}`;
    return Promise.resolve(
      new Headers({ host, "x-forwarded-host": "evil.test", "x-forwarded-for": forwarded }),
    );
  },
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
      set: (name: string, value: string) => jar.set(name, value),
      delete: (name: string) => jar.delete(name),
    }),
}));

const { startOnlinePayment } = await import("./purchase-actions");
const { activate, enterAfterPayment, sendSignIn } = await import("./auth-actions");
const { setPurchase } = await import("./auth");
const { getPayments } = await import("../payments/runtime");

beforeAll(async () => {
  await openProgramFor(365);
  vi.stubEnv("ONLINE_SALES_ENABLED", "yes");
  vi.stubEnv("ONLINE_DATA_KEYS", "");
  vi.stubEnv("ONLINE_DATA_KEY", "ab".repeat(32));
  vi.stubEnv("ONLINE_MAIL_URL", MAIL_URL);
  vi.stubEnv("ONLINE_MAIL_TOKEN", "mail-fixture");
  vi.stubEnv("PAYMENTS_MIN_PAYMENT_MINUTES", MIN_MINUTES);
  vi.stubEnv("TABBY_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("TABBY_MERCHANT_CODE", "SIM");
  vi.stubEnv("TABBY_API_BASE", "");
  vi.stubEnv("TABBY_WEBHOOK_HEADER_NAME", "");
  vi.stubEnv("TABBY_WEBHOOK_HEADER_VALUE", "");
  vi.stubEnv("TAMARA_API_TOKEN", SIM_TAMARA.apiToken);
  vi.stubEnv("TAMARA_NOTIFICATION_TOKEN", SIM_TAMARA.notificationToken);
  vi.stubEnv("TAMARA_SANDBOX", "true");
});

beforeEach(() => {
  jar.clear();
  sent = [];
  env.YALLA_START_DOMAIN = "yalla.example";
  host = "yalla.example";
  const sim = new BnplSimulator();
  vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => {
    const address = url instanceof Request ? url.url : String(url);
    sent.push({ url: address, body: typeof init?.body === "string" ? init.body : "" });
    return address === MAIL_URL ? Promise.resolve(new Response("{}")) : sim.fetch(address, init);
  });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await closeProgram();
});

/** ضغطة دفع لطلب جديد وكوكي الشراء على المضيف الحالي؛ ترجع نص ما وصل إلى البوابة. */
async function pay(method: string): Promise<string> {
  const { publicToken } = await pendingMember();
  jar.set(PURCHASE, publicToken);
  const location = await target(startOnlinePayment(form({ method })));
  expect(location).not.toContain("notice=");
  if (method !== "moyasar") return sent.map((call) => call.body).join("\n");
  const session = getPayments()?.fakeStore?.get(location.split("/").at(-1) ?? "");
  return JSON.stringify(session?.request);
}

describe("عناوين عودة البوابة", () => {
  it.each([
    ["moyasar", "yalla.example", YALLA, CLUB],
    ["tabby", "yalla.example", YALLA, CLUB],
    ["tamara", "yalla.example", YALLA, CLUB],
    ["moyasar", "club.example", CLUB, YALLA],
    ["tabby", "club.example", CLUB, YALLA],
    ["tamara", "club.example", CLUB, YALLA],
    ["moyasar", "evil.test", YALLA, CLUB],
  ])("%s من %s يعود إلى %s", async (method, from, origin, other) => {
    host = from;
    const request = await pay(method);
    expect(request).toContain(`${origin}/online/status`);
    expect(request).not.toContain(`${other}/online`);
    expect(request).not.toContain("evil.test");
    if (method !== "moyasar") expect(request).toContain(`${origin}/online/payment`);
    // الإشعار الخادمي عنوان واحد مسجَّل عند المزوّد، على مضيف النادي دائمًا
    if (method === "tamara") {
      expect(request).toContain(`${CLUB}/api/payments/webhooks/tamara`);
    }
  });

  it("بلا مضيف مستقل: العودة إلى SITE_URL", async () => {
    env.YALLA_START_DOMAIN = null;
    host = "club.example";
    expect(await pay("moyasar")).toContain(`${CLUB}/online/status`);
  });
});

describe("الدخول بعد الدفع", () => {
  it("شراء اكتمل على مضيف النادي ينتقل برابط لمرة واحدة إلى مضيف يلا ستارت", async () => {
    host = "club.example";
    const member = await pendingMember();
    await payMember(member.orderId);
    // كوكي مختوم كما يضعه الخادم بعد الشراء: الرمز الخام من رابط الطلب لا يفتح الحساب (EA-041)
    await setPurchase(member.publicToken);
    const [address = "", proof = ""] = (await target(enterAfterPayment())).split("#");
    expect(address).toBe(`${YALLA}/online/activate`);
    expect(jar.has(SESSION)).toBe(false);
    // تبويب قديم على مضيف النادي لا يستهلك الرابط
    expect(await target(activate(form({ proof })))).toBe("/online/sign-in?notice=expired");
    host = "yalla.example";
    expect(await target(activate(form({ proof })))).toBe("/online/today");
    expect(jar.has(SESSION)).toBe(true);
  });

  it("رمز الطلب الخام في الكوكي لا يدخل الحساب على أي مضيف", async () => {
    const member = await pendingMember();
    await payMember(member.orderId);
    jar.set(PURCHASE, member.publicToken);
    expect(await target(enterAfterPayment())).toBe("/online/sign-in");
    host = "club.example";
    expect(await target(enterAfterPayment())).toBe("/online/sign-in");
    expect(jar.has(SESSION)).toBe(false);
  });

  it("وعلى مضيف يلا ستارت يدخل مباشرة", async () => {
    const member = await pendingMember();
    await payMember(member.orderId);
    // كوكي مختوم كما يضعه الخادم بعد الشراء: الرمز الخام من رابط الطلب لا يفتح الحساب (EA-041)
    await setPurchase(member.publicToken);
    expect(await target(enterAfterPayment())).toBe("/online/today");
    expect(jar.has(SESSION)).toBe(true);
  });
});

describe("رابط الدخول بالبريد", () => {
  async function linkFor(email: string): Promise<string> {
    expect(await target(sendSignIn(form({ email })))).toBe("/online/sign-in?notice=sent");
    await flushDeferred();
    const mail = sent.find((call) => call.url === MAIL_URL);
    return (JSON.parse(mail?.body ?? "{}") as { url?: string }).url ?? "";
  }

  it.each(["yalla.example", "club.example", "evil.test"])(
    "من %s: على مضيف يلا ستارت، ويفتح جلسة عليه مرة واحدة",
    async (from) => {
      host = from;
      const member = await pendingMember();
      await payMember(member.orderId);
      const [address = "", proof = ""] = (await linkFor(member.email)).split("#");
      expect(address).toBe(`${YALLA}/online/activate`);
      host = "yalla.example";
      expect(await target(activate(form({ proof })))).toBe("/online/today");
      expect(jar.has(SESSION)).toBe(true);
      expect(await target(activate(form({ proof })))).toBe("/online/sign-in?notice=expired");
    },
  );

  it("بلا مضيف مستقل: على SITE_URL", async () => {
    env.YALLA_START_DOMAIN = null;
    const member = await pendingMember();
    await payMember(member.orderId);
    expect(await linkFor(member.email)).toContain(`${CLUB}/online/activate#`);
  });
});
