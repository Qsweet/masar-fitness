import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { readCustomerSession } from "@masar/db";
import { getDb } from "@/server/db";
import { assertClubHost, onClubHost } from "@/server/public-origin";

export const CUSTOMER_SESSION_COOKIE = "masar_customer_session";

export interface AuthenticatedCustomer {
  readonly customerId: string;
  readonly clubId: string;
  readonly phoneE164: string;
}

/** يخزّن توكن جلسة العميل في كوكي HttpOnly آمن لمدة الجلسة (30 يومًا). */
export async function setCustomerSessionCookie(token: string, expiresAt: Date): Promise<void> {
  await assertClubHost();
  const jar = await cookies();
  jar.set(CUSTOMER_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

/** يبطل جلسة العميل الحالية في قاعدة البيانات ويحذف الكوكي. */
export async function revokeCustomerSessionCookie(): Promise<void> {
  const jar = await cookies();
  const rawToken = jar.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (rawToken !== undefined && rawToken.length > 0) {
    const digest = createHash("sha256").update(rawToken).digest("hex");
    await getDb().customerSession.updateMany({
      where: { tokenDigest: digest, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  jar.delete(CUSTOMER_SESSION_COOKIE);
}

/** يقرأ العميل الموثّق من كوكي الجلسة النشطة في قاعدة البيانات. */
export async function readAuthenticatedCustomer(): Promise<AuthenticatedCustomer | null> {
  if (!(await onClubHost())) return null;
  const jar = await cookies();
  const rawToken = jar.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (rawToken === undefined || rawToken.length === 0) {
    return null;
  }
  const db = getDb();
  const session = await readCustomerSession(db, rawToken);
  if (session === null) {
    return null;
  }
  const customer = await db.customer.findUnique({
    where: { id: session.customerId },
    select: { phoneE164: true },
  });
  if (customer === null) {
    return null;
  }
  return {
    customerId: session.customerId,
    clubId: session.clubId,
    phoneE164: customer.phoneE164,
  };
}
