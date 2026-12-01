import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../db";
import { getEnv } from "../env";
import { digestToken, randomToken } from "./vault";

const SESSION = "masar_online_session";
const PURCHASE = "masar_online_purchase";
const VALID_TOKEN = /^[A-Za-z0-9_-]{43}$/u;
export const CLAIM_MINUTES = 15;
const SESSION_HOURS = 12;
const MINUTE_MS = 60_000;
const SECONDS_PER_HOUR = 3600;
const MS_PER_SECOND = 1000;
const SESSION_SECONDS = SESSION_HOURS * SECONDS_PER_HOUR;
const SESSION_MS = SESSION_SECONDS * MS_PER_SECOND;
const ACTIVE_STATES = ["fulfilled", "paid", "partially_refunded"] as const;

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
    secure: getEnv().SITE_URL.startsWith("https:"),
    sameSite: "lax" as const,
    path: "/",
    maxAge: seconds,
  };
}

export async function setPurchase(token: string) {
  (await cookies()).set(PURCHASE, token, cookieOptions(SESSION_SECONDS));
}

export async function readPurchase() {
  const token = (await cookies()).get(PURCHASE)?.value;
  if (!token || !VALID_TOKEN.test(token)) return null;
  return getDb().digitalEnrollment.findFirst({
    where: { order: { publicToken: token } },
    include: { order: true, item: true, offer: { select: { accessDays: true } } },
  });
}

function sessionData(orderId: string, digest: string) {
  return { orderId, digest, purpose: "session", expiresAt: new Date(Date.now() + SESSION_MS) };
}

export async function setPreviewSession(orderId: string) {
  const token = randomToken();
  await getDb().digitalAuthProof.create({ data: sessionData(orderId, digestToken(token)) });
  (await cookies()).set(SESSION, token, cookieOptions(SESSION_SECONDS));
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
  if (linked) (await cookies()).set(SESSION, session, cookieOptions(SESSION_SECONDS));
  return linked;
}

export async function issueClaim(email: string) {
  const now = new Date();
  const enrollment = await getDb().digitalEnrollment.findFirst({
    where: { email, ...activeAt(now) },
    orderBy: { grantedAt: "desc" },
    select: { orderId: true },
  });
  if (!enrollment) return null;
  const token = randomToken();
  await getDb().digitalAuthProof.create({
    data: {
      digest: digestToken(token),
      orderId: enrollment.orderId,
      purpose: "claim",
      expiresAt: new Date(now.getTime() + CLAIM_MINUTES * MINUTE_MS),
    },
  });
  return token;
}

export async function currentEnrollment() {
  const token = (await cookies()).get(SESSION)?.value;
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
          order: { select: { reference: true } },
          offer: { select: { content: true, accessDays: true } },
          item: { select: { nameAr: true } },
        },
      },
    },
  });
  return proof?.enrollment ?? null;
}

export async function requireEnrollment() {
  return (await currentEnrollment()) ?? redirect("/online/sign-in");
}

export async function clearSession() {
  const jar = await cookies();
  const token = jar.get(SESSION)?.value;
  if (token && VALID_TOKEN.test(token)) {
    await getDb().digitalAuthProof.deleteMany({
      where: { digest: digestToken(token), purpose: "session" },
    });
  }
  jar.delete(SESSION);
  jar.delete(PURCHASE);
}
