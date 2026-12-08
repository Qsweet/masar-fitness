import "server-only";
import { cache } from "react";
import { DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES } from "@masar/domain";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getDb } from "../db";
import { getEnv } from "../env";
import { onlineEnabled } from "./config";
import { digestToken, randomToken } from "./vault";

const VALID_TOKEN = /^[A-Za-z0-9_-]{43}$/u;
export const CLAIM_MINUTES = 15;
const SESSION_HOURS = 720;
const MINUTE_MS = 60_000;
const SECONDS_PER_HOUR = 3600;
const MS_PER_SECOND = 1000;
const SESSION_SECONDS = SESSION_HOURS * SECONDS_PER_HOUR;
const SESSION_MS = SESSION_SECONDS * MS_PER_SECOND;
const ACTIVE_STATES = DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES;

function isSecureOrigin(): boolean {
  return getEnv().SITE_URL.startsWith("https:");
}

function sessionCookieName(): string {
  return isSecureOrigin() ? "__Host-masar_online_session" : "masar_online_session";
}

function purchaseCookieName(): string {
  return isSecureOrigin() ? "__Host-masar_online_purchase" : "masar_online_purchase";
}

function activeAt(now: Date) {
  return {
    grantedAt: { lte: now },
    expiresAt: { gt: now },
    order: { status: { in: [...ACTIVE_STATES] } },
  };
}

function cookieOptions(seconds: number) {
  return {
    httpOnly: true,
    secure: isSecureOrigin(),
    sameSite: "lax" as const,
    path: "/",
    maxAge: seconds,
  };
}

export async function setPurchase(token: string) {
  (await cookies()).set(purchaseCookieName(), token, cookieOptions(SESSION_SECONDS));
}

export async function readPurchase() {
  const token = (await cookies()).get(purchaseCookieName())?.value;
  if (!token || !VALID_TOKEN.test(token)) return null;
  return getDb().digitalEnrollment.findFirst({
    where: { order: { publicToken: token } },
    include: { order: true, item: true, offer: { select: { accessDays: true } } },
  });
}

function sessionData(orderId: string, digest: string) {
  return { orderId, digest, purpose: "session", expiresAt: new Date(Date.now() + SESSION_MS) };
}

/** يصدر جلسة مشترك موثّقة لمدة 30 يومًا في كوكي HttpOnly لطلب مدفوع ومفعّل. */
export async function issueSessionForOrder(orderId: string) {
  const token = randomToken();
  await getDb().digitalAuthProof.create({ data: sessionData(orderId, digestToken(token)) });
  (await cookies()).set(sessionCookieName(), token, cookieOptions(SESSION_SECONDS));
}

export async function setPreviewSession(orderId: string) {
  await issueSessionForOrder(orderId);
}

export async function claimSession(token: string): Promise<boolean> {
  if (!VALID_TOKEN.test(token)) return false;
  const session = randomToken();
  const now = new Date();
  const digest = digestToken(token);
  const linked = await getDb().$transaction(async (tx) => {
    const claim = await tx.digitalAuthProof.findFirst({
      where: {
        digest,
        purpose: "claim",
        consumedAt: null,
        expiresAt: { gt: now },
        enrollment: activeAt(now),
      },
    });
    if (!claim) return false;
    const changed = await tx.digitalAuthProof.updateMany({
      where: { digest, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (changed.count !== 1) return false;
    await tx.digitalAuthProof.create({ data: sessionData(claim.orderId, digestToken(session)) });
    return true;
  });
  if (linked) (await cookies()).set(sessionCookieName(), session, cookieOptions(SESSION_SECONDS));
  return linked;
}

export async function issueClaim(email: string) {
  const now = new Date();
  const enrollment = await getDb().digitalEnrollment.findFirst({
    where: { email: email.trim().toLowerCase(), ...activeAt(now) },
    orderBy: { grantedAt: "desc" },
    select: { orderId: true },
  });
  if (!enrollment) return null;
  const token = randomToken();
  await getDb().$transaction([
    getDb().digitalAuthProof.updateMany({
      where: { orderId: enrollment.orderId, purpose: "claim", consumedAt: null },
      data: { consumedAt: now },
    }),
    getDb().digitalAuthProof.create({
      data: {
        digest: digestToken(token),
        orderId: enrollment.orderId,
        purpose: "claim",
        expiresAt: new Date(now.getTime() + CLAIM_MINUTES * MINUTE_MS),
      },
    }),
  ]);
  return token;
}

/** استعلام الاشتراك النشط مع memoization عبر React cache() لمنع تكرار الانضمام الرباعي في نفس الطلب. */
export const currentEnrollment = cache(async () => {
  const token = (await cookies()).get(sessionCookieName())?.value;
  if (!token || !VALID_TOKEN.test(token)) return null;
  const now = new Date();
  const proof = await getDb().digitalAuthProof.findFirst({
    where: {
      digest: digestToken(token),
      purpose: "session",
      expiresAt: { gt: now },
      enrollment: activeAt(now),
    },
    select: {
      enrollment: {
        include: {
          order: { select: { reference: true, customerName: true } },
          offer: { select: { content: true, accessDays: true } },
          item: { select: { nameAr: true } },
        },
      },
    },
  });
  return proof?.enrollment ?? null;
});

/** حارس إلزامي لكل صفحة وإجراء محمي في يلا ستارت: يغلق المسار تلقائياً عند إيقاف ONLINE_ENABLED. */
export async function requireEnrollment() {
  if (!onlineEnabled()) notFound();
  return (await currentEnrollment()) ?? redirect("/online/sign-in");
}

export async function clearSession() {
  const jar = await cookies();
  const name = sessionCookieName();
  const token = jar.get(name)?.value;
  if (token && VALID_TOKEN.test(token)) {
    await getDb().digitalAuthProof.deleteMany({
      where: { digest: digestToken(token), purpose: "session" },
    });
  }
  jar.delete(name);
  jar.delete(purchaseCookieName());
}
