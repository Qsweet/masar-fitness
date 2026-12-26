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
import { mergeAccountData } from "./account-merge";
import { EMAIL_PROOF, LAST_PROOF, lastOpened, type ProofTx } from "./email-proof";

type LinkReader = Pick<ProofTx, "digitalEnrollment" | "digitalRenewal">;

/** آخر حساب فتحه صاحب البريد برابط وصله، ولو انتهت مدته. null: لم يثبت البريد على اشتراك بعد. */
async function provenAccount(tx: LinkReader, email: string): Promise<string | null> {
  const proven = await tx.digitalEnrollment.findMany({
    where: {
      email,
      grantedAt: { not: null },
      proofs: { some: EMAIL_PROOF },
      AND: [STANDALONE_ENROLLMENT, PAID_ACCOUNT],
    },
    orderBy: [{ grantedAt: "asc" }, { orderId: "asc" }],
    select: { orderId: true, proofs: LAST_PROOF },
  });
  return lastOpened(proven)?.orderId ?? null;
}

/**
 * الحساب الذي يفتحه رابط هذا الشراء: حساب أثبت صاحبه بريده، وإلا فالشراء وحده. شراء أقدم لم يُفتح من البريد قد
 * يكون لمن كتب البريد خطأً، وفيه بياناته: لا يُجمع به شيء آليًا. ما لا ينتظر الربط يبقى على حسابه هو.
 */
export async function accountForPurchase(
  tx: LinkReader,
  orderId: string,
  email: string,
): Promise<string> {
  const unproven = await tx.digitalEnrollment.findFirst({
    where: { ...awaitingLinkWhere(email), orderId, proofs: { none: EMAIL_PROOF } },
    select: { orderId: true },
  });
  if (unproven === null) return digitalAccountId(tx, orderId);
  return (await provenAccount(tx, email)) ?? orderId;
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

export interface LapsedAccount {
  readonly accountId: string;
  /** ما يُضاف إليه بموافقة صاحب البريد. */
  readonly orderIds: readonly string[];
}

function hasLapsed(row: Parameters<typeof digitalAccountFacts>[0], now: Date): boolean {
  const end = digitalAccountEnd(digitalAccountFacts(row).periods, now);
  return end !== null && end <= now;
}

/**
 * مشتريات على البريد انتهت كل منها وحدها، وجمعها ما زال ساريًا. يصل صاحب البريد رابط، ولا يُجمع شيء حتى يوافق في
 * صفحته: قد يكون بعضها لغيره. شراء ساري لا يُجمع هنا ولو وصل بعد عرض الصفحة: نصها عن المنتهي وحده. الحساب هو المثبت، وإلا فأحدثها.
 */
export async function lapsedAccount(
  tx: LinkReader,
  email: string,
  now: Date,
): Promise<LapsedAccount | null> {
  const waiting = await tx.digitalEnrollment.findMany({
    where: awaitingLinkWhere(email),
    orderBy: [{ grantedAt: "desc" }, { orderId: "desc" }],
    select: DIGITAL_ACCOUNT_SELECT,
  });
  const accountId = (await provenAccount(tx, email)) ?? waiting[0]?.orderId;
  if (accountId === undefined) return null;
  const added = waiting.filter((row) => row.orderId !== accountId && hasLapsed(row, now));
  const account = await tx.digitalEnrollment.findUniqueOrThrow({
    where: { orderId: accountId },
    select: DIGITAL_ACCOUNT_SELECT,
  });
  const periods = [account, ...added].flatMap((row) => digitalAccountFacts(row).periods);
  const end = digitalAccountEnd(periods, now);
  if (added.length === 0 || end === null || end <= now) return null;
  return { accountId, orderIds: added.map(({ orderId }) => orderId) };
}
