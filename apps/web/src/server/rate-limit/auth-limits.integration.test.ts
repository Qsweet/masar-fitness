import { randomBytes, randomUUID } from "node:crypto";
import { clearRateLimits, createDb, issueCustomerOtpChallenge, type Db } from "@masar/db";
import { createTestClub, resetCommerceTables, testDatabaseUrl } from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LINK_SEND_LIMITS,
  OTP_COOLDOWN_MS,
  OTP_SEND_LIMITS,
  OTP_VERIFY_LIMITS,
  PARTNER_PIN_LIMITS,
  STAFF_LIMITS,
} from "@/config/auth-limits";

/**
 * حدود المصادقة على قاعدة حقيقية (EA-008، EA-009). كل اختبار يبدأ بمفتاح بصمة جديد، فعدّاداته فارغة
 * دون لمس عدّادات غيره.
 */
const KEY_BYTES = 32;
const PHONE = "+966500000777";
const DAY_MS = 86_400_000;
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
const { decideOtpSend } = await import("../account/throttle");
const { allowCurrentPasswordCheck, allowLoginAttempt, allowMfaAttempt } =
  await import("../admin/throttle");
const { allowSignInLink } = await import("../online/throttle");
const { findLockedPartners, partnerLockCounters, reachesPartnerLock, reservePartnerPinAttempt } =
  await import("../partner/throttle");
const { releaseLimits } = await import("./shared");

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

describe("رمز دخول العميل: العدّاد عبر الرموز المعاد إصدارها", () => {
  it("إصدار رمز جديد لا يصفّر المحاولات، والصحيح مرفوض من العنوان نفسه بعد الحد", async () => {
    const limit = OTP_VERIFY_LIMITS.pairHour.limit;
    let code = "";
    for (let attempt = 0; attempt < limit; attempt += 1) {
      // رمز جديد كل محاولتين: لا يبلغ أي رمز حدّه الخاص (5)
      if (attempt % 2 === 0) {
        ({ code } = await issueCustomerOtpChallenge(db, clubId, PHONE));
      }
      const wrong = code === "111111" ? "222222" : "111111";
      const result = await verifyMemberOtpAction(PHONE, wrong, "ar");
      expect(result.message).toContain("غير صحيح");
    }
    ({ code } = await issueCustomerOtpChallenge(db, clubId, PHONE));
    const refused = await verifyMemberOtpAction(PHONE, code, "ar");
    expect(refused).toMatchObject({ ok: false, snapshot: null });
    expect(refused.message).toContain("محاولات كثيرة");
    const row = await db.customerOtpChallenge.findFirstOrThrow({
      where: { clubId, phoneE164: PHONE },
      orderBy: { createdAt: "desc" },
    });
    expect(row).toMatchObject({ attempts: 0, consumedAt: null });
  });

  it("50 تخمينًا متزامنًا على رقم غير مسجَّل: الحد نفسه والردود نفسها", async () => {
    const messages = await Promise.all(
      Array.from({ length: 50 }, () => verifyMemberOtpAction("+966500000888", "123456", "ar")),
    );
    const compared = messages.filter((result) => result.message.includes("غير صحيح"));
    expect(compared).toHaveLength(OTP_VERIFY_LIMITS.pairHour.limit);
  });

  it("عطل القاعدة يرفض بنص «غير متاحة» لا «محاولات كثيرة»", async () => {
    state.dbDown = true;
    const refused = await verifyMemberOtpAction(PHONE, "123456", "ar");
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain("الخدمة غير متاحة حاليًا");
    expect(await decideOtpSend(ATTACKER, PHONE, START)).toBe("unavailable");
    expect(await allowLoginAttempt(ATTACKER, "a@example.test")).toBe(false);
  });
});

describe("إرسال رمز الدخول", () => {
  it("تهدئة لكل جوال، ثم سقف 24 ساعة من أي عنوان، ثم تُفتح النافذة", async () => {
    const limit = OTP_SEND_LIMITS.phoneDay.limit;
    for (let sent = 0; sent < limit; sent += 1) {
      const at = new Date(START.getTime() + sent * OTP_COOLDOWN_MS);
      expect(await decideOtpSend(address(sent), PHONE, at)).toBe("allowed");
      expect(await decideOtpSend(address(sent), PHONE, at)).toBe("cooldown");
    }
    const after = new Date(START.getTime() + limit * OTP_COOLDOWN_MS);
    expect(await decideOtpSend(address(99), PHONE, after)).toBe("daily");
    const nextDay = new Date(START.getTime() + DAY_MS);
    expect(await decideOtpSend(address(99), PHONE, nextDay)).toBe("allowed");
  });

  it("سقف 24 ساعة لكل عنوان مهما اختلفت الأرقام، وIPv6 يُعدّ بشبكته", async () => {
    const { ipDay, ipWindow } = OTP_SEND_LIMITS;
    let allowed = 0;
    for (let attempt = 0; attempt < ipDay.limit + 5; attempt += 1) {
      const at = new Date(
        START.getTime() + Math.floor(attempt / ipWindow.limit) * ipWindow.windowMs,
      );
      const phone = `+9665100${String(attempt).padStart(5, "0")}`;
      const ip = `2001:db8:1:2::${String(attempt + 1)}`;
      if ((await decideOtpSend(ip, phone, at)) === "allowed") allowed += 1;
    }
    expect(allowed).toBe(ipDay.limit);
  });

  it("رابط يلا ستارت: حد البريد من أي عنوان", async () => {
    const limit = LINK_SEND_LIMITS.emailWindow.limit;
    const email = "member@example.test";
    expect(
      await countAllowed(
        limit * 3,
        async (index) => (await allowSignInLink(address(index), email)) === "allowed",
      ),
    ).toBe(limit);
  });
});

describe("دخول الموظفين", () => {
  const VICTIM = "owner@example.test";

  it("عنوان تجاوز حدّه لا يستهلك من نافذة بريد الضحية", async () => {
    const ipLimit = STAFF_LIMITS.loginIp.limit;
    const filled = await countAllowed(ipLimit * 2, (index) =>
      allowLoginAttempt(ATTACKER, `filler-${String(index)}@example.test`),
    );
    expect(filled).toBe(ipLimit);
    expect(await allowLoginAttempt(ATTACKER, VICTIM)).toBe(false);
    const emailLimit = STAFF_LIMITS.loginEmail.limit;
    expect(
      await countAllowed(emailLimit * 2, (index) => allowLoginAttempt(address(index), VICTIM)),
    ).toBe(emailLimit);
  });

  it("الخطوة الثانية وكلمة المرور الحالية: حدود مستقلة لكل حساب", async () => {
    const staff = randomUUID();
    const { mfaStaff, currentPassword } = STAFF_LIMITS;
    expect(
      await countAllowed(mfaStaff.limit * 2, (index) => allowMfaAttempt(address(index), staff)),
    ).toBe(mfaStaff.limit);
    expect(
      await countAllowed(currentPassword.limit * 2, () => allowCurrentPasswordCheck(staff)),
    ).toBe(currentPassword.limit);
    expect(await allowLoginAttempt(address(1), VICTIM)).toBe(true);
  });
});

describe("قفل دخول الشريك وفكّه", () => {
  const SLUG = "cafe-riyadh";
  const limit = PARTNER_PIN_LIMITS.slugWindow.limit;

  it("محاولات متزامنة من عناوين كثيرة وبأي كتابة للمعرّف: الحد بالضبط، والأخيرة تُعلَّم قفلًا", async () => {
    const outcomes = await Promise.all(
      Array.from({ length: limit * 4 }, (_, index) =>
        reservePartnerPinAttempt(address(index), index % 2 === 0 ? SLUG : ` ${SLUG.toUpperCase()}`),
      ),
    );
    expect(outcomes.filter((outcome) => outcome.allowed)).toHaveLength(limit);
    expect(outcomes.filter(reachesPartnerLock)).toHaveLength(1);
    const now = new Date();
    expect([...(await findLockedPartners([SLUG, "other"], now))]).toEqual([SLUG]);
    expect((await reservePartnerPinAttempt(address(100), "other")).allowed).toBe(true);
  });

  it("المحو من اللوحة يفتح الدخول، والمحاولات الناجحة لا تستهلك الحد", async () => {
    for (let attempt = 0; attempt < limit; attempt += 1) {
      await reservePartnerPinAttempt(address(attempt), SLUG);
    }
    expect((await reservePartnerPinAttempt(address(50), SLUG)).allowed).toBe(false);
    await clearRateLimits(db, partnerLockCounters(SLUG));
    for (let attempt = 0; attempt < limit * 2; attempt += 1) {
      const outcome = await reservePartnerPinAttempt(address(60 + attempt), SLUG);
      expect(outcome.allowed).toBe(true);
      if (outcome.allowed) await releaseLimits(outcome.leases);
    }
    expect((await findLockedPartners([SLUG], new Date())).size).toBe(0);
  });
});
