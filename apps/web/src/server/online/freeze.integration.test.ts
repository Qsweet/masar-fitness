import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import type * as MasarDb from "@masar/db";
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
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/** بوابة يلا ستارت وإجراءات التجميد على قاعدة حقيقية (EA-006، القرار 138). */
const DAY = 86_400_000;
const PRICE = 49_900;
const at = (days: number) => new Date(TEST_NOW.getTime() + days * DAY);

let db: Db;
let clubId = "";
let offer: ApprovedDigitalProgram;
let phone = 800;
const jar = new Map<string, string>();

class Redirected extends Error {}

const settle = vi.hoisted(() => ({ broken: false }));
vi.mock("@masar/db", async (load) => {
  const actual = await load<typeof MasarDb>();
  return {
    ...actual,
    endDigitalEnrollmentFreeze: (...args: Parameters<typeof actual.endDigitalEnrollmentFreeze>) =>
      settle.broken
        ? Promise.reject(new Error("write refused"))
        : actual.endDigitalEnrollmentFreeze(...args),
  };
});
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL: "http://127.0.0.1:3100" }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ host: "127.0.0.1:3100" })),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
      set: (name: string, value: string) => jar.set(name, value),
      delete: (name: string) => jar.delete(name),
    }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (path: string) => {
    throw new Redirected(path);
  },
}));

const { issueClaim } = await import("./claims");
const { currentEnrollment, issueSessionForOrder, requireEnrollment, requireMember } =
  await import("./auth");
const { readAccountPortal, readPortal } = await import("./portal");
const { closeLegacyFreezeAction, resumeFreezeAction, startFreezeAction } =
  await import("./freeze-actions");
const { reportLegacyFreezes } = await import("./legacy-freezes");
const { listAdminDigitalEnrollments } = await import("../admin/online/queries");
const { protect } = await import("./vault");

beforeAll(async () => {
  vi.stubEnv("ONLINE_ENABLED", "yes");
  vi.stubEnv("ONLINE_PREVIEW", "");
  vi.stubEnv("ONLINE_DATA_KEYS", "");
  vi.stubEnv("ONLINE_DATA_KEY", "ab".repeat(32));
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  offer = await createApprovedDigitalProgram(db, clubId, PRICE, demoProgram);
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await resetCommerceTables(db);
  await db.$disconnect();
});

function travel(days: number): void {
  vi.useFakeTimers({ toFake: ["Date"], now: at(days) });
}

async function signedInMember(email = "subscriber@example.test") {
  phone += 1;
  const { orderId } = unwrap(
    await createOrder(
      db,
      orderInput(offer.program.slug, PRICE, {
        buyer: testBuyer(testPhone(phone)),
        digital: { ...offer.checkout, email },
      }),
    ),
  );
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now: TEST_NOW, actor: "provider" }));
  return orderId;
}

async function target(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof Redirected) return error.message;
    throw error;
  }
  return "stayed";
}

function freezeForm(days: string, confirm = "yes"): FormData {
  const form = new FormData();
  form.set("days", days);
  form.set("confirm", confirm);
  return form;
}

describe("تجميد يلا ستارت من الواجهة إلى القاعدة", () => {
  it("يحجب البرنامج ويبقي الحساب، والاستئناف يعيده ويضيف المنقضي", async () => {
    const orderId = await signedInMember();
    travel(20);
    await issueSessionForOrder(orderId);
    expect(await target(requireEnrollment())).toBe("stayed");

    expect(await target(startFreezeAction(freezeForm("30")))).toContain("notice=unavailable");
    expect(await target(startFreezeAction(freezeForm("7", "")))).toContain("notice=unavailable");
    expect(await db.digitalEnrollmentFreeze.count({ where: { orderId } })).toBe(0);
    expect(await target(startFreezeAction(freezeForm("7")))).toContain("notice=frozen");

    travel(23);
    expect(await target(requireEnrollment())).toBe("/online/account?notice=frozen");
    expect(await target(readPortal())).toBe("/online/account?notice=frozen");
    expect((await readAccountPortal()).enrollment.orderId).toBe(orderId);

    expect(await target(resumeFreezeAction())).toContain("notice=resumed");
    expect((await requireEnrollment()).expiresAt).toEqual(at(TEST_DIGITAL_ACCESS_DAYS + 3));
    expect(await target(startFreezeAction(freezeForm("14")))).toContain("notice=unavailable");
  });

  it("من لم يستأنف وفاتت نهايته المخزَّنة يدخل ويعود برنامجه بأيامه كاملة", async () => {
    const orderId = await signedInMember("late@example.test");
    travel(TEST_DIGITAL_ACCESS_DAYS - 2);
    await issueSessionForOrder(orderId);
    await target(startFreezeAction(freezeForm("14")));

    travel(TEST_DIGITAL_ACCESS_DAYS + 5);
    expect(await issueClaim("late@example.test")).not.toBeNull();
    expect((await requireMember()).orderId).toBe(orderId);

    // انقضت 14 يومًا بلا استئناف: أول دخول يغلق التجميد ويمدّد المدة كلها
    travel(TEST_DIGITAL_ACCESS_DAYS + 13);
    expect((await requireEnrollment()).expiresAt).toEqual(at(TEST_DIGITAL_ACCESS_DAYS + 14));
    expect(
      await db.digitalEnrollmentFreeze.findUniqueOrThrow({ where: { orderId } }),
    ).toMatchObject({ endedAt: at(TEST_DIGITAL_ACCESS_DAYS + 12) });
    travel(TEST_DIGITAL_ACCESS_DAYS + 14);
    expect(await currentEnrollment()).toBeNull();
  });

  it("فشل كتابة الإغلاق لا يُسقط الصفحة: القيم المحسوبة نفسها، ثم يُعاد في الطلب التالي", async () => {
    const orderId = await signedInMember();
    travel(10);
    await issueSessionForOrder(orderId);
    await target(startFreezeAction(freezeForm("7")));
    travel(20);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    settle.broken = true;
    const fallback = await requireEnrollment();
    settle.broken = false;
    expect(errors.mock.calls.flat().join("")).toContain("online.freeze_settle_failed");
    errors.mockRestore();
    const stored = () => db.digitalEnrollmentFreeze.findUniqueOrThrow({ where: { orderId } });
    expect((await stored()).endedAt).toBeNull();
    const settled = await requireEnrollment();
    expect(fallback).toEqual(settled);
    expect(settled.expiresAt).toEqual(at(TEST_DIGITAL_ACCESS_DAYS + 7));
    expect((await stored()).endedAt).toEqual(at(17));
  });

  it("الموظفون يرون التجميد والنهاية الفعلية", async () => {
    const orderId = await signedInMember();
    travel(10);
    await issueSessionForOrder(orderId);
    await target(startFreezeAction(freezeForm("14")));
    travel(12);
    const row = (await listAdminDigitalEnrollments(clubId)).find((one) => one.orderId === orderId);
    expect(row).toMatchObject({
      expiresAt: at(TEST_DIGITAL_ACCESS_DAYS + 2),
      freeze: { requestedDays: 14, startedAt: at(10), endedAt: null },
    });
  });
});

describe("طلبات التجميد القديمة", () => {
  const legacy = {
    days: 14,
    reasonAr: "سبب لا يُطبع",
    requestedAtIso: "2026-06-20T08:00:00.000Z",
    status: "active",
  };

  async function seal(orderId: string, profile: string) {
    await db.digitalEnrollment.update({
      where: { orderId },
      data: { profile, profileRevision: { increment: 1 } },
    });
  }

  it("لا تحجب الوصول ولا تستهلك التجميد، والحصر يطبع المرجع والمدة والتاريخ والحالة وحدها", async () => {
    const orderId = await signedInMember();
    const broken = await signedInMember();
    await seal(orderId, protect({ gender: "male", freezeRequest: legacy }, `profile:${orderId}`));
    await seal(broken, "not-a-sealed-profile");
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    const brokenOrder = await db.order.findUniqueOrThrow({ where: { id: broken } });
    const expected = {
      reference: order.reference,
      requestedDays: 14,
      requestedAt: legacy.requestedAtIso,
      status: "active",
    };
    const before = await db.digitalEnrollment.findMany({ orderBy: { orderId: "asc" } });
    expect(await reportLegacyFreezes(db)).toEqual({
      scanned: 2,
      rows: [expected],
      unreadable: [brokenOrder.reference],
    });
    expect(await db.digitalEnrollment.findMany({ orderBy: { orderId: "asc" } })).toEqual(before);

    travel(20);
    await issueSessionForOrder(orderId);
    expect(await target(requireEnrollment())).toBe("stayed");
    expect(await target(closeLegacyFreezeAction())).toContain("notice=saved");
    expect((await reportLegacyFreezes(db)).rows).toEqual([{ ...expected, status: "dismissed" }]);
    expect(await target(startFreezeAction(freezeForm("7")))).toContain("notice=frozen");
  });
});
