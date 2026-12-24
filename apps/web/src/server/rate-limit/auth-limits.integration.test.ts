import { randomBytes, randomUUID } from "node:crypto";
import { clearRateLimits, createDb, issueCustomerOtpChallenge, type Db } from "@masar/db";
import { createTestClub, resetCommerceTables, testDatabaseUrl } from "@masar/db/test-support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
 *
 * المفتاح وحده لا يعزل: كل نافذة جديدة تنظّف المنتهية **بساعة المستدعي**، فاختبار بساعة مستقبلية (`START`)
 * يحذف عدّادات غيره الحيّة إن بقي يعمل بعده. Vitest لا يوقف جسم اختبار انتهت مهلته، فـ`isolated` يحفظه
 * و`afterEach` يغلق عنه القاعدة وينتظر نهايته قبل الاختبار التالي.
 */
const KEY_BYTES = 32;
const PHONE = "+966500000777";
const DAY_MS = 86_400_000;
const START = new Date("2026-12-26T09:00:00Z");
const ATTACKER = "198.51.100.9";

const state = vi.hoisted(() => ({
  key: null as Uint8Array | null,
  dbDown: false,
  ended: false,
  ip: "",
}));
let db: Db;
let clubId = "";
let running: Promise<void> = Promise.resolve();

/** اختبار يعرف `afterEach` جسمه، فلا يبقى منه شيء يعمل أثناء الاختبار التالي. */
function isolated(name: string, body: () => Promise<void>): void {
  it(name, () => {
    running = body();
    return running;
  });
}

/** القاعدة الحقيقية، ونادي الاختبار هو «أول نادٍ» مهما وُجد غيره. */
function testDb(): Db {
  if (state.ended) throw new Error("the test that asked for the database has ended");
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
const { rateLimitKey, releaseLimits } = await import("./shared");
const { addressSubject } = await import("../http/client-ip");

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  clubId = await createTestClub(db);
});

beforeEach(() => {
  state.key = new Uint8Array(randomBytes(KEY_BYTES));
  state.dbDown = false;
  state.ended = false;
  state.ip = "203.0.113.7";
});

afterEach(async () => {
  state.ended = true;
  await Promise.allSettled([running]);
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
  isolated(
    "إصدار رمز جديد لا يصفّر المحاولات، والصحيح مرفوض من العنوان نفسه بعد الحد",
    async () => {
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
    },
  );

  isolated("50 تخمينًا متزامنًا على رقم غير مسجَّل: الحد نفسه والردود نفسها", async () => {
    const messages = await Promise.all(
      Array.from({ length: 50 }, () => verifyMemberOtpAction("+966500000888", "123456", "ar")),
    );
    const compared = messages.filter((result) => result.message.includes("غير صحيح"));
    expect(compared).toHaveLength(OTP_VERIFY_LIMITS.pairHour.limit);
  });

  isolated("عطل القاعدة يرفض بنص «غير متاحة» لا «محاولات كثيرة»", async () => {
    state.dbDown = true;
    const refused = await verifyMemberOtpAction(PHONE, "123456", "ar");
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain("الخدمة غير متاحة حاليًا");
    expect(await decideOtpSend(ATTACKER, PHONE, START)).toBe("unavailable");
    expect(await allowLoginAttempt(ATTACKER, "a@example.test")).toBe(false);
  });
});

describe("إرسال رمز الدخول", () => {
  isolated("تهدئة لكل جوال، ثم سقف 24 ساعة من أي عنوان، ثم تُفتح النافذة", async () => {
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

  isolated("سقف 24 ساعة لكل عنوان مهما اختلفت الأرقام، وIPv6 يُعدّ بشبكته", async () => {
    const { ipDay, ipWindow } = OTP_SEND_LIMITS;
    // كل محاولة بجوال جديد وعنوان جديد من شبكة ‎/64‎ واحدة، وكل دفعة في نافذة عنوان جديدة
    const sendBatch = (window: number, size: number) => {
      const at = new Date(START.getTime() + window * ipWindow.windowMs);
      return Promise.all(
        Array.from({ length: size }, (_, index) => {
          const id = window * ipWindow.limit + index;
          const phone = `+9665100${String(id).padStart(5, "0")}`;
          return decideOtpSend(`2001:db8:1:2::${String(id + 1)}`, phone, at);
        }),
      );
    };
    const network = {
      scope_subjectHash: rateLimitKey(ipDay, addressSubject("2001:db8:1:2::1")),
    };
    const dayHits = async () =>
      (await db.rateLimitCounter.findUniqueOrThrow({ where: network })).hits;

    const first = await sendBatch(0, ipWindow.limit);
    expect(first.every((decision) => decision === "allowed")).toBe(true);
    expect(await dayHits()).toBe(ipWindow.limit);

    // ما بين أول اليوم وآخره محاولات مكررة: يُكتب عددها دفعة واحدة بدل نحو 2000 جملة متتابعة
    const remaining = 10;
    await db.rateLimitCounter.update({
      where: network,
      data: { hits: ipDay.limit - remaining },
    });
    const last = await sendBatch(1, remaining + 5);
    expect(last.filter((decision) => decision === "allowed")).toHaveLength(remaining);
    expect(last.filter((decision) => decision === "daily")).toHaveLength(5);
    expect(await dayHits()).toBe(ipDay.limit);
  });

  isolated("رابط يلا ستارت: حد البريد من أي عنوان", async () => {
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

  isolated("عنوان تجاوز حدّه لا يستهلك من نافذة بريد الضحية", async () => {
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

  isolated("الخطوة الثانية وكلمة المرور الحالية: حدود مستقلة لكل حساب", async () => {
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

  isolated(
    "محاولات متزامنة من عناوين كثيرة وبأي كتابة للمعرّف: الحد بالضبط، والأخيرة تُعلَّم قفلًا",
    async () => {
      const outcomes = await Promise.all(
        Array.from({ length: limit * 4 }, (_, index) =>
          reservePartnerPinAttempt(
            address(index),
            index % 2 === 0 ? SLUG : ` ${SLUG.toUpperCase()}`,
          ),
        ),
      );
      expect(outcomes.filter((outcome) => outcome.allowed)).toHaveLength(limit);
      expect(outcomes.filter(reachesPartnerLock)).toHaveLength(1);
      const now = new Date();
      expect([...(await findLockedPartners([SLUG, "other"], now))]).toEqual([SLUG]);
      expect((await reservePartnerPinAttempt(address(100), "other")).allowed).toBe(true);
    },
  );

  isolated("المحو من اللوحة يفتح الدخول، والمحاولات الناجحة لا تستهلك الحد", async () => {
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
