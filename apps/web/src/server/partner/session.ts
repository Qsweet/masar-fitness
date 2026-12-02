import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { AuthenticatedPartner } from "@masar/db";

const PARTNER_COOKIE_NAME = "masar_partner_session";
const SESSION_MAX_AGE_SECONDS = 43_200;

function signingSecret(): string {
  return process.env.ADMIN_SECRET_KEY ?? "masar-partner-portal-dev-key";
}

function signPayload(payloadB64: string): string {
  return createHmac("sha256", signingSecret()).update(payloadB64).digest("base64url");
}

function parseAuthenticatedPartner(rawJson: string): AuthenticatedPartner | null {
  try {
    const parsed = JSON.parse(rawJson) as Partial<AuthenticatedPartner>;
    if (
      typeof parsed.id === "string" &&
      typeof parsed.slug === "string" &&
      typeof parsed.nameAr === "string" &&
      typeof parsed.nameEn === "string"
    ) {
      return {
        id: parsed.id,
        slug: parsed.slug,
        nameAr: parsed.nameAr,
        nameEn: parsed.nameEn,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** يحفظ جلسة الشريك الموقَّعة في كوكي `HttpOnly` آمن. */
export async function setPartnerSessionCookie(partner: AuthenticatedPartner): Promise<void> {
  const payloadB64 = Buffer.from(JSON.stringify(partner), "utf8").toString("base64url");
  const token = `${payloadB64}.${signPayload(payloadB64)}`;
  const jar = await cookies();
  jar.set(PARTNER_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

/** يمسح جلسة الشريك من الكوكي. */
export async function clearPartnerSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(PARTNER_COOKIE_NAME);
}

/** يقرأ جلسة الشريك الموقَّعة من الكوكي ويتحقق من التوقيع بمقارنة ثابتة الزمن. */
export async function readPartnerSessionCookie(): Promise<AuthenticatedPartner | null> {
  const jar = await cookies();
  const raw = jar.get(PARTNER_COOKIE_NAME)?.value;
  if (raw === undefined) return null;
  const [payloadB64, sig] = raw.split(".");
  if (!payloadB64 || !sig) return null;
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(signPayload(payloadB64), "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return parseAuthenticatedPartner(Buffer.from(payloadB64, "base64url").toString("utf8"));
}
