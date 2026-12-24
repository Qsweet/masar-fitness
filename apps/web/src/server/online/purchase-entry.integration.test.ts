import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  closeProgram,
  jar,
  mockRuntime,
  openProgram,
  paidMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** EA-041: رابط الطلب العام ليس بيانات دخول للحساب الصحي. قاعدة وتشفير حقيقيان. */
mockRuntime();
vi.doMock("../checkout/throttle", () => ({
  allowSubmitForMobile: () => true,
  allowSubmitFromIp: () => true,
  requestIp: () => Promise.resolve("203.0.113.1"),
}));

const { readPurchase, setPurchase } = await import("./auth");
const { enterAfterPayment } = await import("./auth-actions");

const PURCHASE_COOKIE = "masar_online_purchase";
const SESSION_COOKIE = "masar_online_session";
const DAY_MS = 86_400_000;
let orderId = "";
let publicToken = "";

beforeAll(openProgram);
afterAll(closeProgram);
beforeEach(async () => {
  vi.useRealTimers();
  orderId = await paidMember();
  jar.clear();
  ({ publicToken } = await testDb().order.findUniqueOrThrow({ where: { id: orderId } }));
});

function sessions(): Promise<number> {
  return testDb().digitalAuthProof.count({ where: { orderId, purpose: "session" } });
}

describe("الدخول بعد الدفع بكوكي الشراء", () => {
  it("رمز رابط الطلب مكتوبًا في الكوكي باليد: لا جلسة", async () => {
    jar.set(PURCHASE_COOKIE, publicToken);
    expect(await target(enterAfterPayment())).toBe("/online/sign-in");
    expect(await sessions()).toBe(0);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("ويبقى صالحًا لعرض حالة الطلب ودفعه كصفحته العامة", async () => {
    jar.set(PURCHASE_COOKIE, publicToken);
    expect((await readPurchase())?.orderId).toBe(orderId);
  });

  it("متصفح المشتري (الكوكي الذي كتبه الخادم): جلسة واحدة ودخول", async () => {
    await setPurchase(publicToken);
    expect(jar.get(PURCHASE_COOKIE)).not.toContain(publicToken);
    expect((await readPurchase())?.orderId).toBe(orderId);
    expect(await target(enterAfterPayment())).toBe("/online/today");
    expect(await sessions()).toBe(1);
  });

  it("ختم معبوث به: لا طلب ولا جلسة", async () => {
    await setPurchase(publicToken);
    jar.set(PURCHASE_COOKIE, `A${jar.get(PURCHASE_COOKIE) ?? ""}`);
    expect(await readPurchase()).toBeNull();
    expect(await target(enterAfterPayment())).toBe("/online/status");
    expect(await sessions()).toBe(0);
  });

  it("بعد نافذة 30 يومًا: الخادم يرفض ولو أبقى المتصفح الكوكي", async () => {
    const start = Date.now();
    await setPurchase(publicToken);
    vi.useFakeTimers({ toFake: ["Date"], now: start + 30 * DAY_MS });
    expect(await target(enterAfterPayment())).not.toBe("/online/today");
    expect(await sessions()).toBe(0);
  });
});
