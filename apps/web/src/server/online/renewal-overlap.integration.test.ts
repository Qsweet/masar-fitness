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

/** تجديد يلا ستارت بلا جلسة (القرار 180): شراء البريد نفسه لا يُربط حتى يُفتح رابطه من البريد، ثم لا يضيع يوم. */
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

const { claimSession, currentEnrollment, openLink } = await import("./auth");
const { issueActivationClaim, issueClaim } = await import("./claims");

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

/** يفتح رابط رسالة التفعيل التي تصل بعد دفع هذا الطلب. */
async function openActivation(orderId: string, day: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: at(day) });
  const issued = await issueActivationClaim(orderId);
  return issued !== null && (await claimSession(issued.token)) ? currentEnrollment() : null;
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
  it("قبل إثبات البريد: اشتراك ثانٍ مستقل، ولا شيء يتغير في الأول", async () => {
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

  it("المطلوب: كل يوم مدفوع محفوظ، فالنهاية مجموع المدتين", async () => {
    const email = "days@example.test";
    const { first, second } = await renewed(email, 902);
    expect((await signInByEmail(email, RENEWED_ON + 1))?.orderId).toBe(first);
    const account = await openActivation(second, RENEWED_ON + 1);
    expect(account?.orderId).toBe(first);
    expect(account?.expiresAt).toEqual(at(2 * TEST_DIGITAL_ACCESS_DAYS));
  });

  it("الدخول بالبريد يفتح الحساب الأول بسجله لا الشراء الجديد", async () => {
    const email = "history@example.test";
    await renewed(email, 903);
    const account = await signInByEmail(email, RENEWED_ON + 1);
    const orderId = account?.orderId ?? "";
    expect(await db.digitalActivity.count({ where: { orderId } })).toBe(1);
  });

  it("شراء غريب ببريد مكتوب لا يغيّر الحساب الذي يفتحه صاحب البريد", async () => {
    const email = "owner@example.test";
    const own = await buy(email, 904, 0);
    await buy(email, 905, RENEWED_ON);
    expect((await signInByEmail(email, RENEWED_ON + 1))?.orderId).toBe(own);
  });

  it("القاعدة نفسها ترفض نهاية بلا تجديد مربوط", async () => {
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
  it("المنتهي بلا شراء جديد: لا رابط دخول", async () => {
    const email = "lapsed@example.test";
    await buy(email, 907, 0);
    expect(await signInByEmail(email, TEST_DIGITAL_ACCESS_DAYS)).toBeNull();
  });

  it("شراء بعد الانتهاء ثم فتح رسالته: الحساب المثبت نفسه بسجله، والمدة كاملة من يوم الدفع", async () => {
    const email = "back@example.test";
    const old = await buy(email, 908, 0);
    expect((await signInByEmail(email, 1))?.orderId).toBe(old);
    const next = await buy(email, 909, 100);
    const account = await openActivation(next, 101);
    expect(account?.orderId).toBe(old);
    expect(account?.programOrderId).toBe(next);
    expect(account?.expiresAt).toEqual(at(100 + TEST_DIGITAL_ACCESS_DAYS));
  });

  it("الأول المنتهي لم يُثبت بريده: الشراء الجديد يُفتح وحده", async () => {
    const email = "unproven@example.test";
    await buy(email, 911, 0);
    const next = await buy(email, 912, 100);
    const account = await openActivation(next, 101);
    expect(account?.orderId).toBe(next);
    expect(account?.accountOrderIds).toEqual([next]);
  });

  it.each([
    ["لم يُثبت أي منهما", 910, false],
    ["الأول مثبت", 913, true],
  ])(
    "انتهت المدتان منفردتين، %s: لا جمع إلا بموافقة، وبها لا يضيع يوم",
    async (_name, n, proven) => {
      const email = `late-${String(n)}@example.test`;
      const first = await buy(email, n, 0);
      if (proven) await signInByEmail(email, 1);
      const second = await buy(email, n, RENEWED_ON);
      const typed = { surveyCompletedAt: at(RENEWED_ON), reminderTime: "18:00" };
      await db.digitalEnrollment.update({ where: { orderId: second }, data: typed });
      await db.digitalActivity.create({ data: { orderId: second, activityKey: "typed" } });
      // الأولى تنتهي في 42، والثانية وحدها في 72، ومعًا في 84
      vi.useFakeTimers({ toFake: ["Date"], now: at(80) });
      jar.clear();
      const token = (await issueClaim(email)) ?? "";
      expect(await openLink(token)).toBe("join");
      expect(await currentEnrollment()).toBeNull();
      expect(
        await db.digitalRenewal.count({
          where: { orderId: { in: [first, second] }, linkedAt: { not: null } },
        }),
      ).toBe(0);
      expect(await openLink(token, true)).toBe(1);
      const account = await currentEnrollment();
      expect(account?.orderId).toBe(proven ? first : second);
      // ما كُتب في الثانية قبل إثبات البريد لا يظهر، حسابًا كانت أو مضافة
      const shown = { surveyCompletedAt: null, reminderTime: null };
      const where = { orderId: account?.orderId ?? "" };
      expect(await db.digitalEnrollment.findUnique({ where })).toMatchObject(shown);
      expect(await db.digitalActivity.count({ where: { orderId: second } })).toBe(0);
      expect(account?.expiresAt).toEqual(at(2 * TEST_DIGITAL_ACCESS_DAYS));
      expect(await openLink(token, true)).toBeNull();
    },
  );

  it("شراء ساري وصل بعد عرض صفحة الجمع: لا يُجمع بالموافقة ولا تُحذف تمارينه", async () => {
    const email = "late-stranger@example.test";
    const first = await buy(email, 914, 0);
    await signInByEmail(email, 1);
    const second = await buy(email, 914, RENEWED_ON);
    vi.useFakeTimers({ toFake: ["Date"], now: at(80) });
    jar.clear();
    const token = (await issueClaim(email)) ?? "";
    expect(await openLink(token)).toBe("join");
    const stranger = await buy(email, 915, 80);
    await db.digitalActivity.create({ data: { orderId: stranger, activityKey: "typed" } });
    expect(await openLink(token, true)).toBe(1);
    expect((await currentEnrollment())?.accountOrderIds.toSorted()).toEqual(
      [first, second].toSorted(),
    );
    expect(await db.digitalActivity.count({ where: { orderId: stranger } })).toBe(1);
  });
});
