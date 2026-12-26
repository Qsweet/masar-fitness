import "server-only";
import { cookies } from "next/headers";
import { cookieOptions, SESSION_MS, SESSION_SECONDS, sessionCookieName } from "./online-cookies";
import { digestToken } from "./vault";

export const VALID_TOKEN = /^[A-Za-z0-9_-]{43}$/u;
const SESSION_DIGEST_SCOPE = "session:v2:";

/**
 * بصمة الجلسة في نطاق مستقل عن بصمة رابط الدخول. الكود السابق لختم كوكي الشراء خزّن بصمة الرمز نفسه، فجلساته
 * لا يجدها هذا الكود متى صدرت، ومنها ما يصدر بين الترحيل وتبديل الصورة (القرار 149).
 */
export function sessionDigest(token: string): string {
  return digestToken(`${SESSION_DIGEST_SCOPE}${token}`);
}

/** `emailProvenAt`: وقت إثبات البريد الذي فتح الجلسة، أو null لجلسة من كوكي الشراء. */
export function sessionData(orderId: string, digest: string, emailProvenAt: Date | null) {
  const expiresAt = new Date(Date.now() + SESSION_MS);
  return { orderId, digest, purpose: "session", expiresAt, consumedAt: emailProvenAt };
}

export async function writeSessionCookie(token: string): Promise<void> {
  (await cookies()).set(sessionCookieName(), token, cookieOptions(SESSION_SECONDS));
}
