import "server-only";
import { cookies } from "next/headers";
import { isPartnerSessionLive, revokePartnerSession } from "@masar/db";
import { PARTNER_SESSION_MAX_AGE_SECONDS } from "@masar/domain";
import { getDb } from "../db";
import { getEnv } from "../env";
import { assertClubHost, onClubHost } from "../public-origin";
import {
  issuePartnerSessionToken,
  readPartnerSessionToken,
  type PartnerSession,
} from "./session-token";

const PARTNER_COOKIE_NAME = "masar_partner_session";

/**
 * مفتاح توقيع جلسات الشريك: `ADMIN_SECRET_KEY` المتحقَّق منه عند الإقلاع (32 بايتًا)، أو `null`.
 * لا قيمة احتياطية إطلاقًا: بلا مفتاح حقيقي لا تُصدر جلسة ولا تُقبل (إغلاق عند الفشل).
 */
function signingKey(): Uint8Array | null {
  return getEnv().ADMIN_SECRET_KEY;
}

/** هل يمكن إصدار جلسات شريك في هذه البيئة؟ يُفحص قبل مقارنة أي رمز PIN. */
export function partnerSessionsAvailable(): boolean {
  return signingKey() !== null;
}

/** يحفظ جلسة الشريك الموقَّعة في كوكي `HttpOnly` آمن. يرمي إن غاب مفتاح التوقيع. */
export async function setPartnerSessionCookie(partner: PartnerSession): Promise<void> {
  const key = signingKey();
  if (key === null) {
    throw new Error("partner_session.signing_key_missing");
  }
  await assertClubHost();
  const jar = await cookies();
  jar.set(PARTNER_COOKIE_NAME, issuePartnerSessionToken(partner, key, Date.now()), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PARTNER_SESSION_MAX_AGE_SECONDS,
  });
}

/** الكوكي بتوقيع صحيح بمفتاح حقيقي وعمر لم ينتهِ، بلا فحص القاعدة. */
async function readSignedCookie(): Promise<PartnerSession | null> {
  const key = signingKey();
  if (key === null) return null;
  const jar = await cookies();
  const raw = jar.get(PARTNER_COOKIE_NAME)?.value;
  return raw === undefined ? null : readPartnerSessionToken(raw, key, Date.now());
}

/** خروج: تُلغى الجلسة في القاعدة ثم يُمسح الكوكي، فنسخة منه لا تعمل بعد الخروج. */
export async function endPartnerSession(): Promise<void> {
  const session = await readSignedCookie();
  if (session !== null) {
    await revokePartnerSession(getDb(), session.sessionId, new Date());
  }
  const jar = await cookies();
  jar.delete(PARTNER_COOKIE_NAME);
}

/**
 * جلسة الشريك القائمة: كوكي موقَّع، وصف جلسة غير ملغى ولا منتهٍ، وشريك ما زال مفعّلًا. تغيير الرمز وإيقاف
 * الشريك والخروج تلغي الصف، فتنقطع الجلسة في الطلب التالي. غير ذلك `null`.
 */
export async function readPartnerSessionCookie(): Promise<PartnerSession | null> {
  if (!(await onClubHost())) return null;
  const session = await readSignedCookie();
  if (session === null) return null;
  const live = await isPartnerSessionLive(getDb(), session.sessionId, session.id, new Date());
  return live ? session : null;
}
