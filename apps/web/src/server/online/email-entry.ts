import "server-only";
import { activeDigitalEnrollmentWhere, digitalAccountId, ensureTransaction } from "@masar/db";
import { getDb } from "../db";
import { onYallaHost } from "../public-origin";
import { emailLinkDigest, purchaseLinkDigest } from "./claims";
import {
  endPurchaseSessions,
  lockEnrollmentAccess,
  openedByEmail,
  type ProofTx,
} from "./email-proof";
import { accountForPurchase, addPurchases, lapsedAccount } from "./late-link";
import { sessionData, sessionDigest, VALID_TOKEN, writeSessionCookie } from "./session-store";
import { importTrial } from "./trial/merge";
import { randomToken } from "./vault";

/** يستهلك الرابط مرة واحدة. رابط البريد يبقى مستهلكًا دليلًا، ورابط العبور يُحذف لأنه لا يثبت بريدًا. */
async function consumeClaim(digest: string, byEmail: boolean, now: Date, tx: ProofTx) {
  const where = { digest, consumedAt: null, expiresAt: { gt: now } };
  const { count } = byEmail
    ? await tx.digitalAuthProof.updateMany({ where, data: { consumedAt: now } })
    : await tx.digitalAuthProof.deleteMany({ where });
  return count === 1;
}

/** دليل فتح الحساب بالبريد. الرابط قد يكون على طلب رُبط بالحساب، والدليل يُكتب على الحساب نفسه. */
export async function proveEmail(tx: ProofTx, orderId: string, now: Date): Promise<void> {
  const proof = { orderId, digest: emailLinkDigest(randomToken()), purpose: "claim" };
  await tx.digitalAuthProof.create({ data: { ...proof, expiresAt: now, consumedAt: now } });
}

interface Opened {
  readonly orderId: string;
  /** عدد المشتريات التي أُضيفت مددها الآن. */
  readonly added: number;
}

/** ما يفتحه رابط البريد وما يُضاف إليه، أو `join`: لا شيء ساري إلا بجمع مشتريات لم يوافق عليه صاحب البريد. */
async function planEntry(
  tx: ProofTx,
  claim: { readonly orderId: string; readonly email: string; readonly join: boolean },
  now: Date,
): Promise<{ readonly accountId: string; readonly orderIds: readonly string[] } | "join"> {
  const { orderId, email, join } = claim;
  const accountId = await accountForPurchase(tx, orderId, email);
  if (accountId !== orderId) return { accountId, orderIds: [orderId] };
  const lapsed = (await isActive(tx, orderId, now)) ? null : await lapsedAccount(tx, email, now);
  if (lapsed?.accountId !== orderId) return { accountId, orderIds: [] };
  return join ? lapsed : "join";
}

/**
 * يفتح رابط البريد. رابط أُرسل لشراء ينتظر الربط يضيفه إلى حساب أثبت صاحبه بريده، وإلا يفتحه وحده (القرار 180).
 * `join` لا يستهلك الرابط: صاحبه يوافق على الجمع به نفسه.
 */
async function openByEmail(
  tx: ProofTx,
  claim: {
    readonly orderId: string;
    readonly digest: string;
    readonly email: string;
    readonly join: boolean;
  },
  now: Date,
): Promise<Opened | "join" | null> {
  const plan = await planEntry(tx, claim, now);
  if (plan === "join") return plan;
  // الأقفال كلها هنا أولًا وبترتيب واحد: الحساب والمشتريات المنتظرة معًا
  const account = { orderId: plan.accountId, email: claim.email };
  const added = await addPurchases(tx, account, plan.orderIds, now);
  const orderId = await digitalAccountId(tx, claim.orderId);
  await lockEnrollmentAccess(tx, orderId);
  if (!(await consumeClaim(claim.digest, true, now, tx))) return null;
  await endPurchaseSessions(tx, orderId);
  if (orderId !== claim.orderId) await proveEmail(tx, orderId, now);
  return { orderId, added: orderId === plan.accountId ? added : 0 };
}

async function openByPurchaseLink(
  tx: ProofTx,
  { orderId, digest }: { readonly orderId: string; readonly digest: string },
  now: Date,
): Promise<Opened | null> {
  await lockEnrollmentAccess(tx, orderId);
  if (await openedByEmail(tx, orderId)) return null;
  return (await consumeClaim(digest, false, now, tx)) ? { orderId, added: 0 } : null;
}

/** بعد الربط لا قبله: حساب انتهى قد يصير ساريًا بالشراء الذي فتح الرابط. */
async function isActive(tx: ProofTx, orderId: string, now: Date): Promise<boolean> {
  const where = { orderId, ...activeDigitalEnrollmentWhere(now) };
  return (await tx.digitalEnrollment.findFirst({ where, select: { orderId: true } })) !== null;
}

/**
 * يفتح جلسة برابط لمرة واحدة. رابط البريد يثبت البريد: ينهي جلسات كوكي الشراء على الاشتراك، ولا يفتحه الكوكي
 * بعده. ورابط العبور لا يعمل بعد هذا الإثبات. يرد عدد المشتريات التي أُضيفت مددها، أو null لرابط لا يعمل، أو
 * `join` حين يلزم رضا صاحب البريد بجمع مشترياته المنتهية (`join` في الاستدعاء التالي بالرابط نفسه).
 */
export async function openLink(token: string, join = false): Promise<number | "join" | null> {
  if (!VALID_TOKEN.test(token) || !(await onYallaHost())) return null;
  const session = randomToken();
  const now = new Date();
  const emailDigest = emailLinkDigest(token);
  const opened = await ensureTransaction(getDb(), async (tx) => {
    const claim = await tx.digitalAuthProof.findFirst({
      where: {
        digest: { in: [emailDigest, purchaseLinkDigest(token)] },
        purpose: "claim",
        consumedAt: null,
        expiresAt: { gt: now },
      },
      select: { orderId: true, digest: true, enrollment: { select: { email: true } } },
    });
    if (!claim) return null;
    const byEmail = claim.digest === emailDigest;
    const result = byEmail
      ? await openByEmail(tx, { ...claim, email: claim.enrollment.email, join }, now)
      : await openByPurchaseLink(tx, claim, now);
    if (result === "join") return result;
    if (result === null || !(await isActive(tx, result.orderId, now))) return null;
    const data = sessionData(result.orderId, sessionDigest(session), byEmail ? now : null);
    await tx.digitalAuthProof.create({ data });
    return { ...result, byEmail };
  });
  if (opened === null || opened === "join") return opened;
  await writeSessionCookie(session);
  // تجربة مجانية بالبريد نفسه: تنتقل بياناتها بعد هذا الإثبات وحده (القرار 184)
  if (opened.byEmail) await importTrial(opened.orderId);
  return opened.added;
}

export async function claimSession(token: string): Promise<boolean> {
  return typeof (await openLink(token)) === "number";
}
