import { randomBytes, randomUUID } from "node:crypto";
import {
  clearCustomerSignInLock,
  clearRateLimits,
  createDb,
  isCustomerSignInLocked,
  issueCustomerOtpChallenge,
  type Db,
} from "@masar/db";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { OTP_COOLDOWN_MS, OTP_SEND_LIMITS, OTP_VERIFY_LIMITS } from "@/config/auth-limits";

/**
 * من يُقفل ومن لا يُقفل، وفك القفل، على قاعدة حقيقية (EA-008، EA-009). كل اختبار يبدأ بمفتاح بصمة جديد، فعدّاداته فارغة
 * دون لمس عدّادات غيره.
 */
const KEY_BYTES = 32;
const PHONE = "+966500000777";
const START = new Date("2026-12-26T09:00:00Z");
const ATTACKER = "198.51.100.9";

const state = vi.hoisted(() => ({ key: null as Uint8Array | null, dbDown: false, ip: "" }));
let db: Db;
let clubId = "";

/** القاعدة الحقيقية، ونادي الاختبار هو «أول نادٍ» مهما وُجد غيره. */
function testDb(): Db {
  if (state.dbDown) throw new Error("database unreachable");
  return new Proxy(db, {
    get: (target, name) =>
      name === "club"
        ? { findFirst: () => Promise.resolve({ id: clubId }) }
        : (Reflect.get(target, name) as unknown),
  });
}
vi.mock("@/server/db", () => ({ getDb: () => testDb() }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ ADMIN_SECRET_KEY: state.key }) }));
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed: () => false }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": state.ip })),
  cookies: () => Promise.resolve({ get: () => undefined, set: vi.fn(), delete: vi.fn() }),
}));

const { verifyMemberOtpAction } = await import("../account/actions");
const { customerSignInCounters, customerSignInProbes, decideOtpSend, reserveOtpVerification } =
  await import("../account/throttle");
const { partnerLockCounters, reservePartnerPinAttempt } = await import("../partner/throttle");

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  clubId = await createTestClub(db);
});

beforeEach(() => {
  state.key = new Uint8Array(randomBytes(KEY_BYTES));
  state.dbDown = false;
  state.ip = "203.0.113.7";
});

afterAll(async () => {
  await db.rateLimitCounter.deleteMany({});
  await db.customerOtpChallenge.deleteMany({ where: { clubId } });
  await resetCommerceTables(db);
  await db.$disconnect();
});

function address(index: number): string {
  return `203.0.113.${String(index)}`;
}

async function countAllowed(total: number, run: (index: number) => Promise<boolean>) {
  const results = await Promise.all(Array.from({ length: total }, (_, index) => run(index)));
  return results.filter(Boolean).length;
}

describe("من يعرف جوال عضو لا يقفله", () => {
  const VICTIM = "203.0.113.50";
  const correctCode = async () => (await issueCustomerOtpChallenge(db, clubId, PHONE)).code;
  const reserve = async (ip: string) => {
    const outcome = await reserveOtpVerification(ip, PHONE);
    return outcome.allowed ? "allowed" : outcome.scope;
  };

  it("محاولات عنوان واحد حتى الرفض: صاحب الجوال يدخل من عنوانه بالرمز الصحيح", async () => {
    for (let attempt = 0; attempt < 40; attempt += 1) await reserve(ATTACKER);
    expect(await reserve(ATTACKER)).toBe(OTP_VERIFY_LIMITS.pairHour.scope);
    state.ip = VICTIM;
    const result = await verifyMemberOtpAction(PHONE, await correctCode(), "ar");
    expect(result.message).not.toContain("محاولات كثيرة");
    const row = await db.customerOtpChallenge.findFirstOrThrow({
      where: { clubId, phoneE164: PHONE },
      orderBy: { createdAt: "desc" },
    });
    expect(row.consumedAt).not.toBeNull();
  });

  it("طلبات رمز من عنوان واحد طوال اليوم: صاحب الجوال ما زال يطلب رمزه", async () => {
    let allowed = 0;
    for (let minute = 0; minute < 30; minute += 1) {
      const at = new Date(START.getTime() + minute * OTP_COOLDOWN_MS);
      if ((await decideOtpSend(ATTACKER, PHONE, at)) === "allowed") allowed += 1;
    }
    expect(allowed).toBe(OTP_SEND_LIMITS.pairDay.limit);
    const later = new Date(START.getTime() + 30 * OTP_COOLDOWN_MS);
    expect(await decideOtpSend(VICTIM, PHONE, later)).toBe("allowed");
  });

  it("الحد الواسع يوقف عناوين كثيرة، والرسالة تقول 24 ساعة والاستقبال", async () => {
    const limit = OTP_VERIFY_LIMITS.phoneDay.limit;
    expect(
      await countAllowed(limit * 2, async (index) => (await reserve(address(index))) === "allowed"),
    ).toBe(limit);
    state.ip = VICTIM;
    const refused = await verifyMemberOtpAction(PHONE, await correctCode(), "ar");
    expect(refused.message).toContain("24 ساعة");
    expect(refused.message).toContain("استقبال النادي");
    expect((await verifyMemberOtpAction(PHONE, "123456", "en")).message).toContain("24 hours");
  });

  it("الاستقبال يرى القفل ويفكّه بسطر تدقيق بلا جوال، ونادٍ آخر لا يفك شيئًا", async () => {
    const { id: staffId } = await createTestStaff(db, clubId);
    const phoneE164 = `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    const customer = await db.customer.create({ data: { clubId, phoneE164 } });
    const now = new Date();
    const locked = () =>
      isCustomerSignInLocked(db, { clubId, customerId: customer.id }, customerSignInProbes, now);
    const unlock = (club: string) =>
      clearCustomerSignInLock(
        db,
        { clubId: club, customerId: customer.id, actor: `staff:${staffId}`, at: now },
        customerSignInCounters,
      );
    expect(await locked()).toBe(false);
    const sends = Array.from({ length: OTP_SEND_LIMITS.pairDay.limit }, (_, index) => index);
    for (const index of sends) {
      const at = new Date(now.getTime() + index * OTP_COOLDOWN_MS);
      expect(await decideOtpSend(VICTIM, phoneE164, at)).toBe("allowed");
    }
    for (let attempt = 0; attempt < OTP_VERIFY_LIMITS.pairHour.limit; attempt += 1) {
      await reserveOtpVerification(VICTIM, phoneE164);
    }
    expect((await reserveOtpVerification(VICTIM, phoneE164)).allowed).toBe(false);
    expect(await locked()).toBe(true);
    expect(await unlock(randomUUID())).toBe(false);
    expect(await locked()).toBe(true);
    expect(await unlock(clubId)).toBe(true);
    expect(await locked()).toBe(false);
    expect((await reserveOtpVerification(VICTIM, phoneE164)).allowed).toBe(true);
    expect(await decideOtpSend(VICTIM, phoneE164, now)).toBe("allowed");
    const rows = await db.auditLog.findMany({ where: { entityId: customer.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "customer_sign_in_unlocked",
      actor: `staff:${staffId}`,
    });
    expect(JSON.stringify(rows[0]?.data)).not.toContain(phoneE164.slice(4));
  });
});

describe("المرفوضة لا تستهلك حد العنوان", () => {
  it("مكتب شريك أعاد المحاولة وهو مقفل: فك القفل يفتح الدخول فعلًا", async () => {
    const slug = "desk-cafe";
    for (let attempt = 0; attempt < 30; attempt += 1)
      await reservePartnerPinAttempt(ATTACKER, slug);
    await clearRateLimits(db, partnerLockCounters(slug));
    expect(await reservePartnerPinAttempt(ATTACKER, slug)).toMatchObject({ allowed: true });
  });

  it("رفض التهدئة المتكرر لعضو لا يمنع عضوًا آخر على الشبكة نفسها", async () => {
    const refusals = OTP_SEND_LIMITS.ipDay.limit + OTP_SEND_LIMITS.ipWindow.limit;
    expect(await decideOtpSend(ATTACKER, PHONE, START)).toBe("allowed");
    for (let attempt = 0; attempt < refusals; attempt += 1) {
      expect(await decideOtpSend(ATTACKER, PHONE, START)).toBe("cooldown");
    }
    expect(await decideOtpSend(ATTACKER, "+966500000999", START)).toBe("allowed");
  });
});
