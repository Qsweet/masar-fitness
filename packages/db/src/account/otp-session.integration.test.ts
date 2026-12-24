import { CUSTOMER_OTP_MAX_ATTEMPTS } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "../client";
import { createTestClub } from "../test-support/commerce-fixtures";
import {
  issueCustomerOtpChallenge,
  issueCustomerOtpChallengeAfterCooldown,
  verifyCustomerOtpChallenge,
} from "./otp-session";

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
  throw new Error(
    "اختبارات التكامل تحتاج DATABASE_URL لقاعدة اختبار مُرحَّلة (انظر docs/TESTING.md)",
  );
}

const NOW = new Date("2026-12-24T09:00:00Z");
const PARALLEL_GUESSES = 50;
const PARALLEL_REQUESTS = 20;
const COOLDOWN_MS = 60_000;
const SECOND_MS = 1_000;
const OTP_SPACE = 1_000_000;
const OTP_DIGITS = 6;

let db: Db;
// فارغ حتى ينجح الإنشاء: التنظيف لا يعمل بمعرّف غائب (شرط غائب في Prisma يطابق كل الصفوف)
let clubId = "";
let phoneSeq = 0;

beforeAll(async () => {
  db = createDb(url);
  clubId = await createTestClub(db);
});

afterAll(async () => {
  // تنظيف ما أنشأه هذا الملف وحده: يصلح على أي قاعدة اختبار ولا يفرّغ جدولًا
  if (clubId !== "") {
    await db.customerOtpChallenge.deleteMany({ where: { clubId } });
    await db.club.delete({ where: { id: clubId } });
  }
  await db.$disconnect();
});

/** جوال اختباري فريد لكل حالة (نطاق أرقام وهمي). */
function nextPhone(): string {
  phoneSeq += 1;
  return `+9665000${String(phoneSeq).padStart(5, "0")}`;
}

/** رمز خاطئ مضمون: يختلف عن الصحيح بإزاحة ثابتة داخل فضاء الرموز. */
function wrongCode(correct: string, offset: number): string {
  return String((Number(correct) + offset) % OTP_SPACE).padStart(OTP_DIGITS, "0");
}

async function attemptsOf(challengeId: string): Promise<number> {
  const row = await db.customerOtpChallenge.findUniqueOrThrow({ where: { id: challengeId } });
  return row.attempts;
}

describe("حد محاولات رمز التحقق تحت التزامن", () => {
  it("50 تخمينًا متوازيًا: 5 مقارنات على الأكثر، والرمز الصحيح بعدها مرفوض", async () => {
    const phone = nextPhone();
    const issued = await issueCustomerOtpChallenge(db, clubId, phone, NOW);
    const guesses = Array.from({ length: PARALLEL_GUESSES }, (_, index) =>
      verifyCustomerOtpChallenge(db, clubId, phone, wrongCode(issued.code, index + 1), NOW),
    );
    expect(await Promise.all(guesses)).toEqual(guesses.map(() => false));
    // العدّاد هو عدد المحاولات المحجوزة، ولا مقارنة بلا حجز
    expect(await attemptsOf(issued.challengeId)).toBe(CUSTOMER_OTP_MAX_ATTEMPTS);
    expect(await verifyCustomerOtpChallenge(db, clubId, phone, issued.code, NOW)).toBe(false);
    const row = await db.customerOtpChallenge.findUniqueOrThrow({
      where: { id: issued.challengeId },
    });
    expect(row.consumedAt).toBeNull();
    expect(row.attempts).toBe(CUSTOMER_OTP_MAX_ATTEMPTS);
  });

  it("الرمز الصحيح من طلبات متوازية يُقبل مرة واحدة فقط", async () => {
    const phone = nextPhone();
    const issued = await issueCustomerOtpChallenge(db, clubId, phone, NOW);
    const results = await Promise.all(
      Array.from({ length: PARALLEL_GUESSES }, () =>
        verifyCustomerOtpChallenge(db, clubId, phone, issued.code, NOW),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await verifyCustomerOtpChallenge(db, clubId, phone, issued.code, NOW)).toBe(false);
  });

  it("محاولات خاطئة دون الحد لا تمنع الرمز الصحيح، والخاطئة تُعدّ", async () => {
    const phone = nextPhone();
    const issued = await issueCustomerOtpChallenge(db, clubId, phone, NOW);
    for (let index = 1; index < CUSTOMER_OTP_MAX_ATTEMPTS; index += 1) {
      const wrong = wrongCode(issued.code, index);
      expect(await verifyCustomerOtpChallenge(db, clubId, phone, wrong, NOW)).toBe(false);
    }
    expect(await attemptsOf(issued.challengeId)).toBe(CUSTOMER_OTP_MAX_ATTEMPTS - 1);
    expect(await verifyCustomerOtpChallenge(db, clubId, phone, issued.code, NOW)).toBe(true);
  });

  it("بعد نجاح الرمز الأحدث لا يعمل رمز أقدم ما زال في مهلته", async () => {
    const phone = nextPhone();
    const older = await issueCustomerOtpChallenge(db, clubId, phone, NOW);
    const later = new Date(NOW.getTime() + COOLDOWN_MS);
    const newer = await issueCustomerOtpChallenge(db, clubId, phone, later);
    expect(await verifyCustomerOtpChallenge(db, clubId, phone, newer.code, later)).toBe(true);
    expect(await verifyCustomerOtpChallenge(db, clubId, phone, older.code, later)).toBe(false);
  });

  it("الرمز المنتهي مرفوض ولا تُحجز عليه محاولة", async () => {
    const phone = nextPhone();
    const issued = await issueCustomerOtpChallenge(db, clubId, phone, NOW);
    const late = new Date(issued.expiresAt.getTime() + SECOND_MS);
    expect(await verifyCustomerOtpChallenge(db, clubId, phone, issued.code, late)).toBe(false);
    expect(await attemptsOf(issued.challengeId)).toBe(0);
  });
});

describe("تهدئة إصدار الرمز تحت التزامن", () => {
  it("طلبات إصدار متوازية للجوال نفسه تنتج رمزًا واحدًا", async () => {
    const phone = nextPhone();
    const results = await Promise.all(
      Array.from({ length: PARALLEL_REQUESTS }, () =>
        issueCustomerOtpChallengeAfterCooldown(db, clubId, phone, COOLDOWN_MS, NOW),
      ),
    );
    expect(results.filter((result) => result !== null)).toHaveLength(1);
    expect(await db.customerOtpChallenge.count({ where: { clubId, phoneE164: phone } })).toBe(1);
  });

  it("يُرفض داخل نافذة التهدئة ويصدر بعدها", async () => {
    const phone = nextPhone();
    const first = await issueCustomerOtpChallengeAfterCooldown(db, clubId, phone, COOLDOWN_MS, NOW);
    expect(first).not.toBeNull();
    const inside = new Date(NOW.getTime() + COOLDOWN_MS - SECOND_MS);
    expect(
      await issueCustomerOtpChallengeAfterCooldown(db, clubId, phone, COOLDOWN_MS, inside),
    ).toBeNull();
    const after = new Date(NOW.getTime() + COOLDOWN_MS + SECOND_MS);
    expect(
      await issueCustomerOtpChallengeAfterCooldown(db, clubId, phone, COOLDOWN_MS, after),
    ).not.toBeNull();
  });
});
