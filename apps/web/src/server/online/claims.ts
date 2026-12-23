import "server-only";
import { activeDigitalEnrollmentWhere } from "@masar/db";
import { getDb } from "../db";
import { digestToken, randomToken } from "./vault";

export const CLAIM_MINUTES = 15;
const MINUTE_MS = 60_000;

function claimData(orderId: string, token: string, now: Date) {
  return {
    digest: digestToken(token),
    orderId,
    purpose: "claim",
    expiresAt: new Date(now.getTime() + CLAIM_MINUTES * MINUTE_MS),
  };
}

export async function issueClaim(email: string): Promise<string | null> {
  const enrollment = await getDb().digitalEnrollment.findFirst({
    where: { email: email.trim().toLowerCase(), ...activeDigitalEnrollmentWhere(new Date()) },
    orderBy: { grantedAt: "desc" },
    select: { orderId: true },
  });
  return enrollment ? issueClaimForOrder(enrollment.orderId) : null;
}

/** رابط دخول لمرة واحدة لطلب محدد؛ يلغي ما سبقه. يستعمله الدخول بالبريد والعبور من مضيف النادي. */
export async function issueClaimForOrder(orderId: string): Promise<string> {
  const now = new Date();
  const token = randomToken();
  await getDb().$transaction([
    getDb().digitalAuthProof.updateMany({
      where: { orderId, purpose: "claim", consumedAt: null },
      data: { consumedAt: now },
    }),
    getDb().digitalAuthProof.create({ data: claimData(orderId, token, now) }),
  ]);
  return token;
}

/**
 * رمز دخول لرسالة التفعيل بعد الدفع، للطلب نفسه، أو null إن لم يعد اشتراكه ساريًا. لا يُبطل رمزًا طلبه
 * العميل بنفسه قبل لحظات من صفحة الدخول.
 */
export async function issueActivationClaim(
  orderId: string,
): Promise<{ readonly email: string; readonly token: string } | null> {
  const now = new Date();
  const enrollment = await getDb().digitalEnrollment.findFirst({
    where: { orderId, ...activeDigitalEnrollmentWhere(now) },
    select: { email: true },
  });
  if (enrollment === null) return null;
  const token = randomToken();
  await getDb().digitalAuthProof.create({ data: claimData(orderId, token, now) });
  return { email: enrollment.email, token };
}
