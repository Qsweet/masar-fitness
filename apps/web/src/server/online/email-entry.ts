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
import { accountForPurchase, addPurchases } from "./late-link";
import { sessionData, sessionDigest, VALID_TOKEN, writeSessionCookie } from "./session-store";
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

/** يفتح رابط البريد. رابط أُرسل لشراء ينتظر الربط يضيفه إلى حساب صاحب البريد إن كان له حساب (القرار 180). */
async function openByEmail(
  tx: ProofTx,
  claim: { readonly orderId: string; readonly digest: string; readonly email: string },
  now: Date,
): Promise<Opened | null> {
  const chosen = await accountForPurchase(tx, claim.orderId, claim.email);
  // الأقفال كلها هنا أولًا وبترتيب واحد: الحساب والمشتريات المنتظرة معًا
  const purchases = chosen === claim.orderId ? [] : [claim.orderId];
  const added = await addPurchases(tx, { orderId: chosen, email: claim.email }, purchases, now);
  const orderId = await digitalAccountId(tx, claim.orderId);
  await lockEnrollmentAccess(tx, orderId);
  if (!(await consumeClaim(claim.digest, true, now, tx))) return null;
  await endPurchaseSessions(tx, orderId);
  if (orderId !== claim.orderId) await proveEmail(tx, orderId, now);
  return { orderId, added: orderId === chosen ? added : 0 };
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
 * بعده. ورابط العبور لا يعمل بعد هذا الإثبات. يرد عدد المشتريات التي أُضيفت مددها، أو null لرابط لا يعمل.
 */
export async function openLink(token: string): Promise<number | null> {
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
      ? await openByEmail(tx, { ...claim, email: claim.enrollment.email }, now)
      : await openByPurchaseLink(tx, claim, now);
    if (result === null || !(await isActive(tx, result.orderId, now))) return null;
    const data = sessionData(result.orderId, sessionDigest(session), byEmail ? now : null);
    await tx.digitalAuthProof.create({ data });
    return result;
  });
  if (opened === null) return null;
  await writeSessionCookie(session);
  return opened.added;
}

export async function claimSession(token: string): Promise<boolean> {
  return (await openLink(token)) !== null;
}
