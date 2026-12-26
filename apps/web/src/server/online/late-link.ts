import "server-only";
import {
  awaitingLinkWhere,
  DIGITAL_ACCOUNT_SELECT,
  digitalAccountFacts,
  digitalAccountId,
  linkLatePurchases,
  PAID_ACCOUNT,
  STANDALONE_ENROLLMENT,
} from "@masar/db";
import { digitalAccountEnd } from "@masar/domain";
import { getDb } from "../db";
import { mergeAccountData } from "./account-merge";
import { EMAIL_PROOF, lastOpened, type ProofTx } from "./email-proof";

/**
 * حساب هذا الشراء بعد أن ثبت بريده: آخر ما فتحه صاحب البريد، وإلا فالأقدم، ولو انتهت مدته (شراء لاحق يجدّده).
 * شراء لا ينتظر الربط (مربوط، أو سبق هذا الإصدار) يبقى على حسابه هو.
 */
export async function accountForPurchase(
  tx: Pick<ProofTx, "digitalEnrollment" | "digitalRenewal">,
  orderId: string,
  email: string,
): Promise<string> {
  const purchase = await tx.digitalEnrollment.findFirst({
    where: { ...awaitingLinkWhere(email), orderId },
    select: { grantedAt: true },
  });
  if (!purchase?.grantedAt) return digitalAccountId(tx, orderId);
  const earlier = await tx.digitalEnrollment.findMany({
    where: {
      email,
      orderId: { not: orderId },
      grantedAt: { lte: purchase.grantedAt },
      AND: [STANDALONE_ENROLLMENT, PAID_ACCOUNT],
    },
    orderBy: [{ grantedAt: "asc" }, { orderId: "asc" }],
    select: {
      orderId: true,
      proofs: {
        where: EMAIL_PROOF,
        orderBy: { consumedAt: "desc" },
        take: 1,
        select: { consumedAt: true },
      },
    },
  });
  return lastOpened(earlier)?.orderId ?? orderId;
}

/** يربط بالحساب المشتريات المقصودة وينقل بياناتها إليه. البريد مثبت قبل الاستدعاء. */
export async function addPurchases(
  tx: ProofTx,
  account: { readonly orderId: string; readonly email: string },
  orderIds: readonly string[],
  now: Date,
): Promise<number> {
  const { orderId: accountId, email } = account;
  const linked = await linkLatePurchases(tx, { accountId, email, orderIds, now });
  if (linked.length > 0) await mergeAccountData(tx, accountId, linked);
  return linked.length;
}

/**
 * شراء انتهت مدته وهو ينتظر الربط، وحسابه انتهى أيضًا، لكن جمعهما ما زال ساريًا: رابط الدخول يُرسل على الشراء
 * فيُربط ويُفتح الحساب. بلا هذا تضيع أيام دفعها من لم يفتح بريده في وقته.
 */
export async function lapsedPurchase(email: string, now: Date): Promise<string | null> {
  const db = getDb();
  const waiting = await db.digitalEnrollment.findMany({
    where: awaitingLinkWhere(email),
    orderBy: [{ grantedAt: "desc" }, { orderId: "desc" }],
    select: DIGITAL_ACCOUNT_SELECT,
  });
  for (const row of waiting) {
    const accountId = await accountForPurchase(db, row.orderId, email);
    if (accountId === row.orderId) continue;
    const account = await db.digitalEnrollment.findUniqueOrThrow({
      where: { orderId: accountId },
      select: DIGITAL_ACCOUNT_SELECT,
    });
    const periods = [...digitalAccountFacts(account).periods, ...digitalAccountFacts(row).periods];
    const end = digitalAccountEnd(periods, now);
    if (end !== null && end > now) return row.orderId;
  }
  return null;
}
