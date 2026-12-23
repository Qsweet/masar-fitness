import "server-only";
import { cookies } from "next/headers";
import type { AuthenticatedPartner } from "@masar/db";
import { getDb } from "../db";
import { getEnv } from "../env";
import { assertClubHost, onClubHost } from "../public-origin";
import {
  issuePartnerSessionToken,
  PARTNER_SESSION_MAX_AGE_SECONDS,
  readPartnerSessionToken,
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
export async function setPartnerSessionCookie(partner: AuthenticatedPartner): Promise<void> {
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

/** يمسح جلسة الشريك من الكوكي. */
export async function clearPartnerSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(PARTNER_COOKIE_NAME);
}

/**
 * يقرأ جلسة الشريك من الكوكي: توقيع صحيح بمفتاح حقيقي، وعمر لم ينتهِ بحسب الحمولة، وشريك ما زال
 * مفعّلًا في القاعدة (تعطيل الشريك يقطع جلسته القائمة فورًا). غير ذلك `null`.
 */
export async function readPartnerSessionCookie(): Promise<AuthenticatedPartner | null> {
  const key = signingKey();
  if (key === null || !(await onClubHost())) return null;
  const jar = await cookies();
  const raw = jar.get(PARTNER_COOKIE_NAME)?.value;
  if (raw === undefined) return null;
  const session = readPartnerSessionToken(raw, key, Date.now());
  if (session === null) return null;
  const partner = await getDb().partner.findUnique({
    where: { id: session.id },
    select: { active: true },
  });
  return partner?.active === true ? session : null;
}
