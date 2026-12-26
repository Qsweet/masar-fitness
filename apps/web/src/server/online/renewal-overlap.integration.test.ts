import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createApprovedDigitalProgram,
  createTestClub,
  orderInput,
  resetCommerceTables,
  TEST_DIGITAL_ACCESS_DAYS,
  TEST_NOW,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type ApprovedDigitalProgram,
} from "@masar/db/test-support";
import { demoProgram } from "@/features/online/demo-program";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * خلل تجديد يلا ستارت (القرار 180، غير مبني بعد). `it.fails` = السلوك المطلوب الذي لا يتحقق اليوم: حين يُبنى
 * التجديد تفشل هذه الأسطر، فتُحوَّل إلى `it`.
 */
const DAY = 86_400_000;
const PRICE = 49_900;
const RENEWED_ON = 30;
const ACTIVITY = demoProgram.sessions[0]?.key ?? "";
const at = (days: number) => new Date(TEST_NOW.getTime() + days * DAY);

let db: Db;
let offer: ApprovedDigitalProgram;
const jar = new Map<string, string>();

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL: "http://127.0.0.1:3100" }) }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ host: "127.0.0.1:3100" })),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
      set: (name: string, value: string) => jar.set(name, value),
      delete: (name: string) => jar.delete(name),
    }),
}));

const { claimSession, currentEnrollment } = await import("./auth");
const { issueClaim } = await import("./claims");

beforeAll(async () => {
  vi.stubEnv("ONLINE_ENABLED", "yes");
  vi.stubEnv("ONLINE_PREVIEW", "");
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const clubId = await createTestClub(db, { membershipStartRule: null });
  offer = await createApprovedDigitalProgram(db, clubId, PRICE, demoProgram);
});

beforeEach(() => {
  jar.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function buy(email: string, phone: number, day: number): Promise<string> {
  const input = orderInput(offer.program.slug, PRICE, {
    now: at(day),
    buyer: testBuyer(testPhone(phone)),
    digital: { ...offer.checkout, email },
  });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now: at(day), actor: "provider" }));
  return orderId;
}

/** يدخل برابط البريد كما يفعل المشترك، ويرجع الاشتراك المفتوح. */
async function signInByEmail(email: string, day: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: at(day) });
  const token = await issueClaim(email);
  if (token === null || !(await claimSession(token))) return null;
  return currentEnrollment();
}

/** مشترك له تمرين مكتمل اشترى مدة ثانية وبقي من الأولى 12 يومًا. */
async function renewed(email: string, phone: number) {
  const first = await buy(email, phone, 0);
  await db.digitalActivity.create({
    data: { orderId: first, activityKey: ACTIVITY, startedAt: at(1), completedAt: at(1) },
  });
  const second = await buy(email, phone, RENEWED_ON);
  return { first, second };
}

describe("مشترك ساري يشتري مدة ثانية", () => {
  it("اليوم: اشتراك ثانٍ يبدأ يوم الدفع، فتتداخل الأيام الباقية وتُدفع مرتين", async () => {
    const { first, second } = await renewed("overlap@example.test", 901);
    const rows = await db.digitalEnrollment.findMany({
      where: { orderId: { in: [first, second] } },
      orderBy: { grantedAt: "asc" },
      select: { expiresAt: true },
    });
    expect(rows.map((row) => row.expiresAt)).toEqual([
      at(TEST_DIGITAL_ACCESS_DAYS),
      at(RENEWED_ON + TEST_DIGITAL_ACCESS_DAYS),
    ]);
  });

  it.fails("المطلوب: كل يوم مدفوع محفوظ، فالنهاية مجموع المدتين", async () => {
    const email = "days@example.test";
    await renewed(email, 902);
    const account = await signInByEmail(email, RENEWED_ON + 1);
    expect(account?.expiresAt).toEqual(at(2 * TEST_DIGITAL_ACCESS_DAYS));
  });

  it.fails("المطلوب: الدخول بالبريد يفتح الحساب نفسه بسجله", async () => {
    const email = "history@example.test";
    await renewed(email, 903);
    const account = await signInByEmail(email, RENEWED_ON + 1);
    const orderId = account?.orderId ?? "";
    expect(await db.digitalActivity.count({ where: { orderId } })).toBe(1);
  });

  it.fails("المطلوب: شراء غريب ببريد مكتوب لا يغيّر الحساب الذي يفتحه صاحب البريد", async () => {
    const email = "owner@example.test";
    const own = await buy(email, 904, 0);
    await buy(email, 905, RENEWED_ON);
    expect((await signInByEmail(email, RENEWED_ON + 1))?.orderId).toBe(own);
  });

  it("القاعدة نفسها ترفض تمديد النهاية: لا إصلاح بلا ترحيل", async () => {
    const orderId = await buy("guard@example.test", 906, 0);
    await expect(
      db.digitalEnrollment.update({
        where: { orderId },
        data: { expiresAt: at(2 * TEST_DIGITAL_ACCESS_DAYS) },
      }),
    ).rejects.toThrow(/Granted dates are immutable/u);
  });
});

describe("بعد انتهاء الاشتراك", () => {
  it("اليوم: لا رابط دخول لصاحبه، فلا سبيل لإثبات أن التجديد له", async () => {
    const email = "lapsed@example.test";
    await buy(email, 907, 0);
    expect(await signInByEmail(email, TEST_DIGITAL_ACCESS_DAYS)).toBeNull();
  });
});
