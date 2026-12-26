import { createElement } from "react";
import { prerender } from "react-dom/static";
import { createPaymentAttempt, markOrderPaid, markSessionOpened } from "@masar/db";
import { unwrap } from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkoutAr } from "@/i18n/dictionaries/checkout-ar";
import { online as t, orderStateText } from "@/i18n/dictionaries/online-ar";
import { paymentAr } from "@/i18n/dictionaries/payment-ar";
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
  onlineSalesOpen: () => salesOpen,
  mailConfig: () => null,
}));
let salesOpen = true;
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
  salesOpen = true;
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
      await testDb()
        .$executeRaw`UPDATE orders SET status = 'refunded', refunded_at = now() WHERE id = ${id}::uuid`;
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

/** محاولة مفتوحة عند المزوّد، كما يتركها عميل فتح صفحة الدفع. */
async function openAttempt(orderId: string): Promise<string> {
  const { attempt } = unwrap(
    await createPaymentAttempt(testDb(), {
      orderId,
      provider: "test",
      providerMode: "test",
      minPaymentMinutes: 5,
      now: new Date(),
    }),
  );
  await markSessionOpened(testDb(), {
    attemptId: attempt.id,
    providerSessionId: `session-${attempt.id}`,
    providerStatus: "initiated",
    resumeUrl: "https://pay.example.test/s",
    now: new Date(),
  });
  return attempt.id;
}

async function openIncident(orderId: string, attemptId: string): Promise<void> {
  const { clubId } = await testDb().order.findUniqueOrThrow({ where: { id: orderId } });
  const incident = { clubId, orderId, attemptId, kind: "stuck_pending", data: {} };
  await testDb().paymentIncident.create({ data: { ...incident, openedAt: new Date() } });
}

async function passDeadline(orderId: string): Promise<void> {
  const { expiresAt } = await testDb().order.findUniqueOrThrow({ where: { id: orderId } });
  vi.useFakeTimers({ toFake: ["Date"], now: expiresAt.getTime() + 60_000 });
}

function expectNoWayToPayAgain(html: string): void {
  expect(html).not.toContain("<form");
  expect(html).not.toContain("#subscribe");
  expect(html).not.toContain(review.startAgain);
  expect(html).not.toContain(review.expiredTitle);
  expect(html).not.toContain(t.failed);
  expect(html).toContain(t.help);
}

it("فاتت المهلة وله محاولة حيّة: «نتحقق من دفعتك»، ثم يصل الدفع ويُقبل فعلًا", async () => {
  const orderId = await pending();
  await openAttempt(orderId);
  await passDeadline(orderId);
  for (const html of [await page(true, "failed"), await page(false)]) {
    expect(html).toContain(paymentAr.headline.verifyingTitle);
    expect(html).toContain(paymentAr.headline.verifyingLead);
    expect(html).toContain('href="/online/status"');
    expectNoWayToPayAgain(html);
  }
  const { totalMinor } = await testDb().order.findUniqueOrThrow({ where: { id: orderId } });
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: totalMinor,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(testDb(), { orderId, payment, now: new Date(), actor: "provider" }));
  expect(await page()).toContain(t.accepted);
});

it.each(["pending_payment", "expired", "cancelled"] as const)(
  "%s وعليه حادثة مفتوحة: قيد المراجعة، بلا دفع ولا طلب جديد",
  async (status) => {
    const orderId = await pending();
    const attemptId = await openAttempt(orderId);
    await openIncident(orderId, attemptId);
    if (status !== "pending_payment") {
      await testDb()
        .$executeRaw`UPDATE payment_attempts SET status = 'expired', ended_at = now() WHERE id = ${attemptId}::uuid`;
      await testDb().$executeRaw`UPDATE orders SET status = ${status}::order_status,
        cancelled_at = CASE WHEN ${status} = 'cancelled' THEN now() END,
        expired_at = CASE WHEN ${status} = 'expired' THEN expires_at END WHERE id = ${orderId}::uuid`;
    }
    const html = await page();
    expect(html).toContain(paymentAr.headline.reviewTitle);
    expect(html).toContain(paymentAr.headline.reviewLead);
    expectNoWayToPayAgain(html);
  },
);

it("لا يبقى وقت للدفع: الصفحة تقول السبب بلا زر يعيد بصمت، والخادم يرفض", async () => {
  const orderId = await pending();
  const { expiresAt } = await testDb().order.findUniqueOrThrow({ where: { id: orderId } });
  vi.useFakeTimers({ toFake: ["Date"], now: expiresAt.getTime() - 60_000 });
  expect(await target(startOnlinePayment())).toBe("/online/status");
  expect(createHostedPayment).not.toHaveBeenCalled();
  const html = await page();
  expect(html).toContain(orderStateText.tooLate.title);
  expect(html).toContain(orderStateText.tooLate.body);
  expect(html).toContain(review.startAgain);
  expect(html).not.toContain("<form");
});

it("البيع مغلق: لا زر ولا وعد بإعادة المحاولة بضغطة", async () => {
  await pending();
  salesOpen = false;
  const html = await page(true, "failed");
  expect(html).toContain(t.serviceOff);
  expect(html).not.toContain(t.failed);
  expect(html).not.toContain("<form");
});

it("المعلّق القابل للدفع وحده يعرض زر الدفع، والخادم يصل به إلى المزوّد", async () => {
  const orderId = await pending();
  const html = await page(true, "failed");
  expect(html).toContain(t.goProvider);
  expect(html).toContain(t.failed);
  expect(html).not.toContain(CONFIRMING);
  await target(startOnlinePayment());
  expect(createHostedPayment).toHaveBeenCalledTimes(1);
  expect(await testDb().paymentAttempt.count({ where: { orderId } })).toBe(1);
});

it("جلسة دفع مفتوحة قبل موعدها: يُكملها الزر نفسه مع سطر التأكيد", async () => {
  await openAttempt(await pending());
  const html = await page(true, "session_open");
  expect(html).toContain(t.goProvider);
  expect(html).toContain(CONFIRMING);
  expect(html).toContain(t.sessionOpen);
});

it("المدفوع الساري: شاشة الدخول كما كانت", async () => {
  await paid();
  const html = await page();
  expect(html).toContain(t.accepted);
  expect(html).toContain(t.enter);
});
