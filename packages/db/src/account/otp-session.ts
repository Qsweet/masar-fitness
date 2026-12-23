import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { CUSTOMER_OTP_MAX_ATTEMPTS, CUSTOMER_OTP_TTL_MINUTES } from "@masar/domain";
import type { Db } from "../client";
import { COMMERCE_TX_OPTIONS, type Tx } from "../commerce/transaction";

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

export interface IssuedOtpChallenge {
  readonly challengeId: string;
  readonly code: string;
  readonly expiresAt: Date;
}

async function createChallenge(
  client: Db | Tx,
  clubId: string,
  phoneE164: string,
  now: Date,
): Promise<IssuedOtpChallenge> {
  const code = String(randomInt(OTP_MIN, OTP_MAX));
  const expiresAt = new Date(now.getTime() + CUSTOMER_OTP_TTL_MINUTES * MS_PER_MINUTE);
  const row = await client.customerOtpChallenge.create({
    data: { clubId, phoneE164, codeDigest: sha256Hex(code), expiresAt, createdAt: now },
    select: { id: true },
  });
  return { challengeId: row.id, code, expiresAt };
}

/** يصدر رمز تحقق 6 أرقام ويحفظ بصمته فقط (`SHA-256`) بصلاحية 5 دقائق. */
export function issueCustomerOtpChallenge(
  db: Db,
  clubId: string,
  phoneE164: string,
  now: Date = new Date(),
): Promise<IssuedOtpChallenge> {
  return createChallenge(db, clubId, phoneE164, now);
}

/**
 * يصدر رمزًا جديدًا إن لم يصدر للجوال رمز خلال `cooldownMs`، وإلا يرجع `null`.
 * القفل الاستشاري على (النادي، الجوال) يسلسل الطلبات المتزامنة: فحص التهدئة والإنشاء في معاملة
 * واحدة، فلا ينتج عن طلبات متوازية أكثر من رمز (ولا أكثر من رسالة) في النافذة الواحدة.
 */
export async function issueCustomerOtpChallengeAfterCooldown(
  db: Db,
  clubId: string,
  phoneE164: string,
  cooldownMs: number,
  now: Date = new Date(),
): Promise<IssuedOtpChallenge | null> {
  return db.$transaction(async (tx) => {
    const key = `customer_otp:${clubId}:${phoneE164}`;
    // ‏`::text` لأن pg_advisory_xact_lock ترجع void، ومحوّل Prisma لا يقرأ عمود void
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}::text, 0))::text AS locked`;
    const recent = await tx.customerOtpChallenge.findFirst({
      where: { clubId, phoneE164, createdAt: { gt: new Date(now.getTime() - cooldownMs) } },
      select: { id: true },
    });
    return recent === null ? createChallenge(tx, clubId, phoneE164, now) : null;
  }, COMMERCE_TX_OPTIONS);
}

interface ReservedAttemptRow {
  readonly id: string;
  readonly code_digest: string;
}

/**
 * يحجز محاولة على أحدث تحدٍّ حي بجملة واحدة شرطية: الصف يُقفل، وكل طلب متزامن يعيد فحص الشرط بعد
 * انتظار القفل (READ COMMITTED)، فلا يتجاوز عدد الحجوزات الحد مهما تزامنت الطلبات.
 */
async function reserveAttempt(
  db: Db,
  clubId: string,
  phoneE164: string,
  now: Date,
): Promise<ReservedAttemptRow | null> {
  const rows = await db.$queryRaw<ReservedAttemptRow[]>`
    UPDATE customer_otp_challenges SET attempts = attempts + 1
    WHERE id = (
        SELECT id FROM customer_otp_challenges
        WHERE club_id = ${clubId}::uuid AND phone_e164 = ${phoneE164}
          AND consumed_at IS NULL AND expires_at > ${now}
        ORDER BY created_at DESC, id DESC LIMIT 1)
      AND attempts < ${CUSTOMER_OTP_MAX_ATTEMPTS}
      AND consumed_at IS NULL AND expires_at > ${now}
    RETURNING id::text AS id, code_digest::text AS code_digest`;
  return rows[0] ?? null;
}

/**
 * يتحقق من رمز OTP: تُحجز المحاولة ذرّيًا أولًا (الصحيحة والخاطئة تُعدّان)، ثم تُقارن البصمة بزمن
 * ثابت، ثم يُستهلك التحدي مرة واحدة فقط. بعد 5 محاولات يُرفض حتى الرمز الصحيح. هذا حد الرمز الواحد؛
 * الحد عبر الرموز المتعاقبة لكل جوال وعنوان في طبقة الويب (`apps/web/src/server/account/throttle.ts`).
 */
export async function verifyCustomerOtpChallenge(
  db: Db,
  clubId: string,
  phoneE164: string,
  code: string,
  now: Date = new Date(),
): Promise<boolean> {
  const reserved = await reserveAttempt(db, clubId, phoneE164, now);
  if (reserved === null) {
    return false;
  }
  if (!digestsEqual(reserved.code_digest, sha256Hex(code.trim()))) {
    return false;
  }
  const consumed = await db.customerOtpChallenge.updateMany({
    where: { id: reserved.id, consumedAt: null },
    data: { consumedAt: now },
  });
  if (consumed.count !== 1) {
    return false;
  }
  // رمز أقدم ما زال في مهلته لا يفتح جلسة أخرى بعد نجاح الأحدث
  await db.customerOtpChallenge.updateMany({
    where: { clubId, phoneE164, consumedAt: null },
    data: { consumedAt: now },
  });
  return true;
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
