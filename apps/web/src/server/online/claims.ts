import "server-only";
import { activeDigitalEnrollmentWhere, digitalAccountId } from "@masar/db";
import { getDb } from "../db";
import { enrollmentForEmail } from "./email-proof";
import { lapsedAccount } from "./late-link";
import { digestToken, randomToken } from "./vault";

export const CLAIM_MINUTES = 15;
const MINUTE_MS = 60_000;
const PURCHASE_LINK_SCOPE = "purchase-link:";
const EMAIL_LINK_SCOPE = "email-link:";

/**
 * بصمة رابط البريد. الكود السابق كتب بصمة الرمز بلا نطاق لرابط البريد ولرابط العبور معًا، فتلك لا تثبت شيئًا
 * ولا يقبلها هذا الكود.
 */
export function emailLinkDigest(token: string): string {
  return digestToken(`${EMAIL_LINK_SCOPE}${token}`);
}

/** بصمة رابط العبور من مضيف النادي: لا يثبت البريد، فلا تختلط بصمته ببصمة رابط البريد. */
export function purchaseLinkDigest(token: string): string {
  return digestToken(`${PURCHASE_LINK_SCOPE}${token}`);
}

function claimData(orderId: string, digest: string, now: Date) {
  return {
    digest,
    orderId,
    purpose: "claim",
    expiresAt: new Date(now.getTime() + CLAIM_MINUTES * MINUTE_MS),
  };
}

/** رابط الدخول المرسل إلى البريد. يلغي ما سبقه بتقديم نهايته: `consumed_at` للمستعمل وحده (إثبات البريد). */
export async function issueClaim(email: string): Promise<string | null> {
  const now = new Date();
  const address = email.trim().toLowerCase();
  const orderId =
    (await enrollmentForEmail(address)) ?? (await lapsedAccount(getDb(), address, now))?.accountId;
  if (orderId === undefined) return null;
  const token = randomToken();
  await getDb().$transaction([
    getDb().digitalAuthProof.updateMany({
      where: { orderId, purpose: "claim", consumedAt: null, expiresAt: { gt: now } },
      data: { expiresAt: now },
    }),
    getDb().digitalAuthProof.create({ data: claimData(orderId, emailLinkDigest(token), now) }),
  ]);
  return token;
}

/** رابط لمرة واحدة ينقل مشتريًا دفع على مضيف النادي إلى مضيف يلا ستارت. */
export async function issuePurchaseLink(orderId: string): Promise<string> {
  const token = randomToken();
  const data = claimData(orderId, purchaseLinkDigest(token), new Date());
  await getDb().digitalAuthProof.create({ data });
  return token;
}

/**
 * رمز دخول لرسالة التفعيل بعد الدفع، للطلب نفسه أو للحساب الذي رُبط به، أو null إن لم يعد اشتراكه ساريًا. لا يُبطل رمزًا طلبه
 * العميل بنفسه قبل لحظات من صفحة الدخول.
 */
export async function issueActivationClaim(
  orderId: string,
): Promise<{ readonly email: string; readonly token: string } | null> {
  const now = new Date();
  const accountId = await digitalAccountId(getDb(), orderId);
  const enrollment = await getDb().digitalEnrollment.findFirst({
    where: { orderId: accountId, ...activeDigitalEnrollmentWhere(now) },
    select: { email: true },
  });
  if (enrollment === null) return null;
  const token = randomToken();
  const data = claimData(accountId, emailLinkDigest(token), now);
  await getDb().digitalAuthProof.create({ data });
  return { email: enrollment.email, token };
}

/** رابط لم تنتهِ مدته أصدره الكود السابق: يُرفض، ويُقال لحامله أن يطلب غيره. */
export async function isOutdatedLink(token: string): Promise<boolean> {
  const row = await getDb().digitalAuthProof.findFirst({
    where: {
      digest: digestToken(token),
      purpose: "claim",
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { digest: true },
  });
  return row !== null;
}
