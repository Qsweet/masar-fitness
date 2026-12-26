import "server-only";
import { cache } from "react";
import { activeDigitalEnrollmentWhere, endDigitalEnrollmentFreeze } from "@masar/db";
import { canOpenDigitalProgram, closeDigitalFreeze, digitalFreezeState } from "@masar/domain";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ONLINE_PURCHASE_COOKIES, ONLINE_SESSION_COOKIES } from "@/config/brand-hosts";
import { getDb } from "../db";
import { getEnv } from "../env";
import { logger } from "../logger";
import { assertYallaHost, onYallaHost, yallaOrigin } from "../public-origin";
import { emailLinkDigest, issuePurchaseLink, purchaseLinkDigest } from "./claims";
import { onlineEnabled } from "./config";
import {
  admittedSessionWhere,
  endPurchaseSessions,
  lockEnrollmentAccess,
  openedByEmail,
  type ProofTx,
} from "./email-proof";
import { openPurchase, sealPurchase } from "./purchase-proof";
import { digestToken, randomToken } from "./vault";

const VALID_TOKEN = /^[A-Za-z0-9_-]{43}$/u;
const SIGN_IN_PATH = "/online/sign-in";
const SESSION_DIGEST_SCOPE = "session:v2:";
const SESSION_HOURS = 720;
const SECONDS_PER_HOUR = 3600;
const MS_PER_SECOND = 1000;
const SESSION_SECONDS = SESSION_HOURS * SECONDS_PER_HOUR;
const SESSION_MS = SESSION_SECONDS * MS_PER_SECOND;

function isSecureOrigin(): boolean {
  return getEnv().SITE_URL.startsWith("https:");
}

function sessionCookieName(): string {
  return isSecureOrigin() ? ONLINE_SESSION_COOKIES.secure : ONLINE_SESSION_COOKIES.local;
}

function purchaseCookieName(): string {
  return isSecureOrigin() ? ONLINE_PURCHASE_COOKIES.secure : ONLINE_PURCHASE_COOKIES.local;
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
  const sealed = sealPurchase(token, new Date());
  (await cookies()).set(purchaseCookieName(), sealed, cookieOptions(SESSION_SECONDS));
}

async function purchaseProof() {
  return openPurchase((await cookies()).get(purchaseCookieName())?.value, new Date());
}

/** هل ختم الخادم كوكي الشراء في هذا المتصفح؟ شرط إصدار جلسة الحساب (EA-041). */
export async function purchaseCanEnter(): Promise<boolean> {
  return (await purchaseProof())?.canEnter === true;
}

/** طلب كوكي الشراء، لعرض حالته ودفعه. لا يكفي وحده لإصدار جلسة: انظر `purchaseCanEnter`. */
export async function readPurchase() {
  const proof = await purchaseProof();
  if (proof === null) return null;
  return getDb().digitalEnrollment.findFirst({
    where: { order: { publicToken: proof.token } },
    include: { order: true, item: true, freeze: true, offer: { select: { accessDays: true } } },
  });
}

/**
 * بصمة الجلسة في نطاق مستقل عن بصمة رابط الدخول. الكود السابق لختم كوكي الشراء خزّن بصمة الرمز نفسه، فجلساته
 * لا يجدها هذا الكود متى صدرت، ومنها ما يصدر بين الترحيل وتبديل الصورة (القرار 149).
 */
function sessionDigest(token: string): string {
  return digestToken(`${SESSION_DIGEST_SCOPE}${token}`);
}

/** `emailProvenAt`: وقت إثبات البريد الذي فتح الجلسة، أو null لجلسة من كوكي الشراء. */
function sessionData(orderId: string, digest: string, emailProvenAt: Date | null) {
  const expiresAt = new Date(Date.now() + SESSION_MS);
  return { orderId, digest, purpose: "session", expiresAt, consumedAt: emailProvenAt };
}

async function writeSessionCookie(token: string): Promise<void> {
  (await cookies()).set(sessionCookieName(), token, cookieOptions(SESSION_SECONDS));
}

/**
 * جلسة من كوكي الشراء لمدة 30 يومًا، لطلب مدفوع ومفعّل لم يفتحه صاحب البريد بعد. false: فتحه، فالدخول
 * بالبريد وحده.
 */
export async function issueSessionForOrder(orderId: string): Promise<boolean> {
  await assertYallaHost();
  const token = randomToken();
  const issued = await getDb().$transaction(async (tx) => {
    await lockEnrollmentAccess(tx, orderId);
    if (await openedByEmail(tx, orderId)) return false;
    await tx.digitalAuthProof.create({ data: sessionData(orderId, sessionDigest(token), null) });
    return true;
  });
  if (issued) await writeSessionCookie(token);
  return issued;
}

/**
 * يفتح البرنامج لصاحب كوكي الشراء، ويرد وجهته. شراء اكتمل على مضيف النادي (بدأ قبل الفصل) لا تُكتب له جلسة
 * هناك: ينتقل برابط لمرة واحدة إلى مضيف يلا ستارت. الرابط للطلب نفسه لا للبريد: البريد يكتبه المشتري.
 */
export async function enterProgram(orderId: string): Promise<string> {
  if (await onYallaHost()) {
    return (await issueSessionForOrder(orderId)) ? "/online/today" : SIGN_IN_PATH;
  }
  if (await openedByEmail(getDb(), orderId)) return SIGN_IN_PATH;
  return `${yallaOrigin()}/online/activate#${await issuePurchaseLink(orderId)}`;
}

/** يستهلك الرابط مرة واحدة. رابط البريد يبقى مستهلكًا دليلًا، ورابط العبور يُحذف لأنه لا يثبت بريدًا. */
async function consumeClaim(digest: string, byEmail: boolean, now: Date, tx: ProofTx) {
  const where = { digest, consumedAt: null, expiresAt: { gt: now } };
  const { count } = byEmail
    ? await tx.digitalAuthProof.updateMany({ where, data: { consumedAt: now } })
    : await tx.digitalAuthProof.deleteMany({ where });
  return count === 1;
}

/**
 * يفتح جلسة برابط لمرة واحدة. رابط البريد يثبت البريد: ينهي جلسات كوكي الشراء على الاشتراك، ولا يفتحه الكوكي
 * بعده. ورابط العبور لا يعمل بعد هذا الإثبات.
 */
export async function claimSession(token: string): Promise<boolean> {
  if (!VALID_TOKEN.test(token) || !(await onYallaHost())) return false;
  const session = randomToken();
  const now = new Date();
  const emailDigest = emailLinkDigest(token);
  const linked = await getDb().$transaction(async (tx) => {
    const claim = await tx.digitalAuthProof.findFirst({
      where: {
        digest: { in: [emailDigest, purchaseLinkDigest(token)] },
        purpose: "claim",
        consumedAt: null,
        expiresAt: { gt: now },
        enrollment: activeDigitalEnrollmentWhere(now),
      },
    });
    if (!claim) return false;
    const { orderId, digest } = claim;
    const byEmail = digest === emailDigest;
    await lockEnrollmentAccess(tx, orderId);
    if (!byEmail && (await openedByEmail(tx, orderId))) return false;
    if (!(await consumeClaim(digest, byEmail, now, tx))) return false;
    if (byEmail) await endPurchaseSessions(tx, orderId);
    const data = sessionData(orderId, sessionDigest(session), byEmail ? now : null);
    await tx.digitalAuthProof.create({ data });
    return true;
  });
  if (linked) await writeSessionCookie(session);
  return linked;
}

/**
 * ينقل جلسة أثبتت البريد إلى اشتراك آخر ساري بالبريد نفسه. من فتح بريده مرة أثبته لكل ما كُتب به، فهذا إثبات
 * على الاشتراك الآخر أيضًا، بأثر الرابط نفسه.
 */
export async function switchEnrollment(orderId: string): Promise<boolean> {
  const member = await requireMember();
  if (!member.sessionByEmail) return false;
  const session = randomToken();
  const now = new Date();
  const switched = await getDb().$transaction(async (tx) => {
    const target = await tx.digitalEnrollment.findFirst({
      where: { orderId, email: member.email, ...activeDigitalEnrollmentWhere(now) },
      select: { orderId: true },
    });
    if (!target) return false;
    await lockEnrollmentAccess(tx, orderId);
    await endPurchaseSessions(tx, orderId);
    const proof = { orderId, digest: emailLinkDigest(randomToken()), purpose: "claim" };
    await tx.digitalAuthProof.create({ data: { ...proof, expiresAt: now, consumedAt: now } });
    await tx.digitalAuthProof.create({ data: sessionData(orderId, sessionDigest(session), now) });
    return true;
  });
  if (switched) {
    await clearSession();
    await writeSessionCookie(session);
  }
  return switched;
}

async function findSessionEnrollment() {
  if (!(await onYallaHost())) return null;
  const token = (await cookies()).get(sessionCookieName())?.value;
  if (!token || !VALID_TOKEN.test(token)) return null;
  const now = new Date();
  const proof = await getDb().digitalAuthProof.findFirst({
    where: {
      digest: sessionDigest(token),
      purpose: "session",
      expiresAt: { gt: now },
      enrollment: activeDigitalEnrollmentWhere(now),
      ...admittedSessionWhere(),
    },
    select: {
      consumedAt: true,
      enrollment: {
        include: {
          order: { select: { reference: true, customerName: true, status: true } },
          freeze: true,
          offer: { select: { content: true, accessDays: true } },
          item: { select: { nameAr: true } },
        },
      },
    },
  });
  return proof && { ...proof.enrollment, sessionByEmail: proof.consumedAt !== null };
}

type SessionEnrollment = NonNullable<Awaited<ReturnType<typeof findSessionEnrollment>>>;

/**
 * تجميد انقضت مدته يُغلق في أول دخول بعده: يُكتب الرصيد في `expires_at` مع سطر تدقيق. الحساب نفسه لا ينتظر هذه
 * الكتابة، فشرط السريان وحالة التجميد محسوبان عند القراءة، ومن لم يدخل لا يخسر يومًا. لذلك لا يُسقط فشلها الصفحة:
 * يُسجَّل، وتُستعمل القيم المحسوبة نفسها، ويُعاد الإغلاق في الطلب التالي.
 */
async function settleElapsedFreeze(enrollment: SessionEnrollment): Promise<SessionEnrollment> {
  const now = new Date();
  const { orderId, expiresAt, freeze } = enrollment;
  if (freeze === null || expiresAt === null || digitalFreezeState(freeze, now) !== "elapsed") {
    return enrollment;
  }
  try {
    const ended = await endDigitalEnrollmentFreeze(getDb(), { orderId, now });
    if (ended.ok) {
      return { ...enrollment, expiresAt: ended.value.expiresAt, freeze: ended.value.freeze };
    }
    logger.error("online.freeze_settle_failed", { orderId, reason: ended.error.reason });
  } catch (error) {
    logger.error("online.freeze_settle_failed", { orderId, error });
  }
  const { endedAt, creditedMs } = closeDigitalFreeze(freeze, now);
  return {
    ...enrollment,
    expiresAt: new Date(expiresAt.getTime() + creditedMs),
    freeze: { ...freeze, endedAt, creditedMs },
  };
}

/**
 * اشتراك الجلسة الساري (ومنه المجمَّد) مع memoization عبر React cache() لمنع تكرار الانضمام الرباعي في نفس الطلب.
 */
export const currentEnrollment = cache(async () => {
  const enrollment = await findSessionEnrollment();
  return enrollment && settleElapsedFreeze(enrollment);
});

/** هل شاشات البرنامج مفتوحة الآن؟ المجمَّد اشتراكه سارٍ وبرنامجه متوقف (القرار 138). */
export function isProgramOpen(enrollment: SessionEnrollment): boolean {
  return canOpenDigitalProgram({ ...enrollment, orderStatus: enrollment.order.status });
}

/** حارس صفحة الحساب وإجراءاتها: جلسة باشتراك سارٍ ولو كان مجمّدًا. */
export async function requireMember() {
  if (!onlineEnabled()) notFound();
  return (await currentEnrollment()) ?? redirect(SIGN_IN_PATH);
}

/**
 * حارس إلزامي لكل صفحة وإجراء من البرنامج في يلا ستارت: يغلق المسار تلقائياً عند إيقاف ONLINE_ENABLED، ويردّ
 * المجمَّد إلى صفحة حسابه حيث يستأنف.
 */
export async function requireEnrollment() {
  const enrollment = await requireMember();
  if (!isProgramOpen(enrollment)) redirect("/online/account?notice=frozen");
  return enrollment;
}

export async function clearSession() {
  const jar = await cookies();
  const name = sessionCookieName();
  const token = jar.get(name)?.value;
  if (token && VALID_TOKEN.test(token)) {
    await getDb().digitalAuthProof.deleteMany({
      where: { digest: sessionDigest(token), purpose: "session" },
    });
  }
  jar.delete(name);
  jar.delete(purchaseCookieName());
}
