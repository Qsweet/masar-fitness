import "server-only";
import { cache } from "react";
import {
  activeDigitalEnrollmentWhere,
  digitalAccountId,
  endDigitalEnrollmentFreeze,
  ensureTransaction,
} from "@masar/db";
import { canOpenDigitalProgram, closeDigitalFreeze, digitalFreezeState } from "@masar/domain";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getDb } from "../db";
import { logger } from "../logger";
import { assertYallaHost, onYallaHost, yallaOrigin } from "../public-origin";
import { ACCOUNT_INCLUDE, toAccountView } from "./account-view";
import { issuePurchaseLink } from "./claims";
import { onlineEnabled } from "./config";
import { proveEmail } from "./email-entry";
import {
  admittedSessionWhere,
  endPurchaseSessions,
  lockEnrollmentAccess,
  openedByEmail,
} from "./email-proof";
import { addPurchases } from "./late-link";
import { purchaseCookieName, sessionCookieName } from "./online-cookies";
import { sessionData, sessionDigest, VALID_TOKEN, writeSessionCookie } from "./session-store";
import { enterWithTrial } from "./trial/enter";
import { randomToken } from "./vault";

export { claimSession, openLink } from "./email-entry";
export { purchaseCanEnter, readPurchase, setPurchase } from "./purchase-cookie";

const SIGN_IN_PATH = "/online/sign-in";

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
  const accountId = await digitalAccountId(getDb(), orderId);
  if (accountId !== orderId) {
    // تجديد حساب: كوكي الشراء لا يفتح الحساب، وصاحبه اشترى بجلسته
    return (await currentEnrollment())?.orderId === accountId ? "/online/account" : SIGN_IN_PATH;
  }
  if (await onYallaHost()) {
    if (await enterWithTrial(orderId)) return "/online/today";
    if (await issueSessionForOrder(orderId)) return "/online/today";
    // ضغطة ثانية بعد أن فُتح بالبريد: الجلسة القائمة للاشتراك نفسه تكفي، ولا جلسة جديدة بكوكي الشراء
    return (await currentEnrollment())?.orderId === orderId ? "/online/today" : SIGN_IN_PATH;
  }
  if (await openedByEmail(getDb(), orderId)) return SIGN_IN_PATH;
  return `${yallaOrigin()}/online/activate#${await issuePurchaseLink(orderId)}`;
}

/**
 * الاشتراك الآخر الساري بالبريد نفسه، لجلسة أثبتت البريد: شراء ينتظر الربط تُضاف مدته إلى الاشتراك المفتوح
 * (`added`)، وغيره تنتقل إليه الجلسة (`switched`). من فتح بريده مرة أثبته لكل ما كُتب به، فهذا إثبات على الاشتراك
 * الآخر أيضًا، بأثر الرابط نفسه.
 */
export async function switchEnrollment(orderId: string): Promise<"added" | "switched" | null> {
  const member = await requireMember();
  if (!member.sessionByEmail) return null;
  const session = randomToken();
  const now = new Date();
  const outcome = await ensureTransaction(getDb(), async (tx) => {
    if (orderId === member.orderId) return null;
    await addPurchases(tx, member, [orderId], now);
    if ((await digitalAccountId(tx, orderId)) === member.orderId) return "added";
    const target = await tx.digitalEnrollment.findFirst({
      where: { orderId, email: member.email, ...activeDigitalEnrollmentWhere(now) },
      select: { orderId: true },
    });
    if (!target) return null;
    await lockEnrollmentAccess(tx, orderId);
    await endPurchaseSessions(tx, orderId);
    await proveEmail(tx, orderId, now);
    await tx.digitalAuthProof.create({ data: sessionData(orderId, sessionDigest(session), now) });
    return "switched";
  });
  if (outcome === "switched") {
    await clearSession();
    await writeSessionCookie(session);
  }
  return outcome;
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
      enrollment: { include: ACCOUNT_INCLUDE },
    },
  });
  return (
    proof && {
      ...toAccountView(proof.enrollment, now),
      sessionByEmail: proof.consumedAt !== null,
    }
  );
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
