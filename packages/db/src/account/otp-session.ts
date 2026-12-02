import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { CUSTOMER_OTP_MAX_ATTEMPTS, CUSTOMER_OTP_TTL_MINUTES } from "@masar/domain";
import type { Db } from "../client";

const OTP_MIN = 100_000;
const OTP_MAX = 1_000_000;
const SESSION_TOKEN_BYTES = 32;
const SESSION_TTL_DAYS = 30;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function digestsEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/** يصدر رمز تحقق 6 أرقام ويحفظ بصمته فقط (`SHA-256`) بصلاحية 5 دقائق. */
export async function issueCustomerOtpChallenge(
  db: Db,
  clubId: string,
  phoneE164: string,
  now: Date = new Date(),
): Promise<{ readonly challengeId: string; readonly code: string; readonly expiresAt: Date }> {
  const code = String(randomInt(OTP_MIN, OTP_MAX));
  const expiresAt = new Date(now.getTime() + CUSTOMER_OTP_TTL_MINUTES * MS_PER_MINUTE);
  const row = await db.customerOtpChallenge.create({
    data: {
      clubId,
      phoneE164,
      codeDigest: sha256Hex(code),
      expiresAt,
      createdAt: now,
    },
    select: { id: true },
  });
  return { challengeId: row.id, code, expiresAt };
}

/** يتحقق من رمز OTP بزمن ثابت مع حد 5 محاولات ويستهلك التحدي مرة واحدة فقط. */
export async function verifyCustomerOtpChallenge(
  db: Db,
  clubId: string,
  phoneE164: string,
  code: string,
  now: Date = new Date(),
): Promise<boolean> {
  const latest = await db.customerOtpChallenge.findFirst({
    where: { clubId, phoneE164, consumedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  if (latest === null || latest.attempts >= CUSTOMER_OTP_MAX_ATTEMPTS) {
    return false;
  }
  const matched = digestsEqual(latest.codeDigest, sha256Hex(code.trim()));
  if (!matched) {
    await db.customerOtpChallenge.update({
      where: { id: latest.id },
      data: { attempts: { increment: 1 } },
    });
    return false;
  }
  const consumed = await db.customerOtpChallenge.updateMany({
    where: { id: latest.id, consumedAt: null },
    data: { consumedAt: now },
  });
  return consumed.count === 1;
}

/** ينشئ جلسة عميل موثّقة لمدة 30 يومًا ويعيد التوكن الخام لتخزينه في كوكي `__Host- HttpOnly`. */
export async function createCustomerSession(
  db: Db,
  clubId: string,
  customerId: string,
  now: Date = new Date(),
): Promise<{ readonly token: string; readonly expiresAt: Date }> {
  const token = randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * MS_PER_DAY);
  await db.customerSession.create({
    data: {
      clubId,
      customerId,
      tokenDigest: sha256Hex(token),
      expiresAt,
      createdAt: now,
    },
  });
  return { token, expiresAt };
}

/** يقرأ جلسة عميل نشطة وغير ملغاة من توكن الكوكي الخام. */
export async function readCustomerSession(
  db: Db,
  rawToken: string,
  now: Date = new Date(),
): Promise<{ readonly customerId: string; readonly clubId: string } | null> {
  if (rawToken.length < SESSION_TOKEN_BYTES) {
    return null;
  }
  const row = await db.customerSession.findFirst({
    where: { tokenDigest: sha256Hex(rawToken), revokedAt: null, expiresAt: { gt: now } },
    select: { customerId: true, clubId: true },
  });
  return row;
}
