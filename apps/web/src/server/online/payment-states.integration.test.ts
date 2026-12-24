import { createElement } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkoutAr } from "@/i18n/dictionaries/checkout-ar";
import { online as t, orderStateText } from "@/i18n/dictionaries/online-ar";
import {
  closeProgram,
  mockRuntime,
  openProgram,
  paidMember,
  pendingMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** EA-063: ما تعرضه صفحة الطلب لكل حالة، ورفض الخادم بدء دفع لطلب غير معلّق. قاعدة وتشفير حقيقيان. */
mockRuntime();
vi.doMock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("203.0.113.1") }));
vi.doMock("../payments/throttle", () => ({
  allowPaymentStart: () => true,
  allowPaymentStartGlobally: () => true,
  allowPaymentCheck: () => true,
}));
vi.doMock("./config", () => ({
  onlineEnabled: () => true,
  onlinePreview: () => false,
  onlineSalesOpen: () => true,
  mailConfig: () => null,
}));
const createHostedPayment = vi.fn(() => Promise.reject(new Error("provider must not be called")));
const quiet = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
vi.doMock("../payments/runtime", () => ({
  getPayments: () => ({
    deps: {
      db: testDb(),
      provider: { id: "test", mode: "test", createHostedPayment },
      logger: quiet,
      clock: () => new Date(),
      minPaymentMinutes: 5,
    },
    fakeStore: null,
  }),
  paymentLogger: quiet,
}));

const { Payment } = await import("@/features/online/store-payment");
const { setPurchase } = await import("./auth");
const { startOnlinePayment } = await import("./purchase-actions");

const { review } = checkoutAr;
const CONFIRMING = "جاري تأكيد عملية الدفع";
const YEARS_LATER = 3 * 366 * 86_400_000;

beforeAll(openProgram);
afterAll(async () => {
  vi.useRealTimers();
  await closeProgram();
});
beforeEach(() => {
  vi.useRealTimers();
  createHostedPayment.mockClear();
});

async function page(status = true, notice?: string): Promise<string> {
  const { prelude } = await prerender(
    createElement("div", null, await Payment({ preview: false, status, notice })),
  );
  return new Response(prelude).text();
}

async function pending(): Promise<string> {
  const { orderId, publicToken } = await pendingMember();
  await setPurchase(publicToken);
  return orderId;
}

async function paid(): Promise<string> {
  const orderId = await paidMember();
  const order = await testDb().order.findUniqueOrThrow({ where: { id: orderId } });
  await setPurchase(order.publicToken);
  return orderId;
}

type State = "cancelled" | "expired" | "overdue" | "refunded" | "ended";
const INACTIVE: Readonly<
  Record<State, { set: () => Promise<string>; title: string; action: string }>
> = {
  cancelled: {
    set: async () => {
      const id = await pending();
      await testDb()
        .$executeRaw`UPDATE orders SET status = 'cancelled', cancelled_at = now() WHERE id = ${id}::uuid`;
      return id;
    },
    title: orderStateText.cancelled.title,
    action: review.startAgain,
  },
  expired: {
    set: async () => {
      const id = await pending();
      await testDb()
        .$executeRaw`UPDATE orders SET status = 'expired', expired_at = expires_at WHERE id = ${id}::uuid`;
      return id;
    },
    title: review.expiredTitle,
    action: review.startAgain,
  },
  overdue: {
    set: async () => {
      const id = await pending();
      const { expiresAt } = await testDb().order.findUniqueOrThrow({ where: { id } });
      vi.useFakeTimers({ toFake: ["Date"], now: expiresAt.getTime() + 1000 });
      return id;
    },
    title: review.expiredTitle,
    action: review.startAgain,
  },
  refunded: {
    set: async () => {
      const id = await paid();
      await testDb().$executeRaw`UPDATE orders SET status = 'refunded' WHERE id = ${id}::uuid`;
      return id;
    },
    title: orderStateText.refunded.title,
    action: review.startAgain,
  },
  ended: {
    set: async () => {
      const id = await paidMember();
      const { publicToken } = await testDb().order.findUniqueOrThrow({ where: { id } });
      vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + YEARS_LATER });
      await setPurchase(publicToken);
      return id;
    },
    title: orderStateText.ended.title,
    action: orderStateText.ended.action,
  },
};

describe.each(Object.entries(INACTIVE))("طلب غير قابل للدفع: %s", (_, { set, title, action }) => {
  it("حالته الحقيقية وخطوة تالية، بلا زر دفع ولا «بانتظار التأكيد»", async () => {
    await set();
    for (const html of [await page(true), await page(false, "failed")]) {
      expect(html).toContain(title);
      expect(html).toContain('href="/online#subscribe"');
      expect(html).toContain(action);
      expect(html).toContain(t.help);
      expect(html).not.toContain("<form");
      expect(html).not.toContain(t.goProvider);
      expect(html).not.toContain(t.pending);
      expect(html).not.toContain(CONFIRMING);
      expect(html).not.toContain(t.failed);
    }
  });

  it("الخادم يرفض بدء الدفع: لا محاولة ولا اتصال بالمزوّد", async () => {
    const orderId = await set();
    expect(await target(startOnlinePayment())).toBe("/online/status");
    expect(createHostedPayment).not.toHaveBeenCalled();
    expect(await testDb().paymentAttempt.count({ where: { orderId } })).toBe(0);
  });
});

it("المعلّق القابل للدفع وحده يعرض زر الدفع، والخادم يصل به إلى المزوّد", async () => {
  const orderId = await pending();
  const html = await page(true, "failed");
  expect(html).toContain(t.goProvider);
  expect(html).toContain(t.pending);
  expect(html).toContain(CONFIRMING);
  expect(html).toContain(t.failed);
  expect(await page(false)).not.toContain(CONFIRMING);
  await target(startOnlinePayment());
  expect(createHostedPayment).toHaveBeenCalledTimes(1);
  expect(await testDb().paymentAttempt.count({ where: { orderId } })).toBe(1);
});

it("المدفوع الساري: شاشة الدخول كما كانت", async () => {
  await paid();
  const html = await page();
  expect(html).toContain(t.accepted);
  expect(html).toContain(t.enter);
});
