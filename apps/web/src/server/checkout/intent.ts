import "server-only";
import { cookies } from "next/headers";
import { CHECKOUT_INTENT_COOKIE, CHECKOUT_INTENT_MAX_AGE_SECONDS } from "@/config/checkout";
import { getOrderPaymentSummary } from "@masar/db";
import { paymentDeadline } from "@masar/domain";
import { getDb } from "../db";
import { getEnv } from "../env";
import { getPayments } from "../payments/runtime";
import { guardCheckout } from "./failure";
import { decodeIntent, encodeIntent, intentSignature, type IntentScope } from "./intent-codec";

/**
 * هل يستطيع الدفع أن يبدأ (أو يُستكمل) لهذا الطلب الآن؟ جلسة حيّة تُستكمل ولو قرب النهاية؛ وبلا جلسة يلزم
 * وقت كافٍ لمحاولة جديدة (`paymentDeadline`، الشرط نفسه في `createPaymentAttempt`). بلا مزوّد لا دفع يبدأ
 * أصلًا، فالطلب المعلّق يُعرض في صفحته كما هو.
 */
async function canStillPay(orderId: string, expiresAt: Date, now: Date): Promise<boolean> {
  const payments = getPayments();
  if (payments === null) {
    return true;
  }
  const { liveAttempt } = await getOrderPaymentSummary(getDb(), orderId);
  if (liveAttempt !== null) {
    return true;
  }
  const { minPaymentMinutes } = payments.deps;
  return paymentDeadline({ now, orderExpiresAt: expiresAt, minPaymentMinutes }).ok;
}

/**
 * الطلب الذي أنشأه المفتاح ما زال معلّقًا وفي مهلته ودفعه ممكن؟ غير ذلك (مدفوع، منتهٍ، مغلق، أو لم يبقَ
 * وقت لمحاولة دفع) نية جديدة بمفتاح جديد، فلا يُعاد العميل إلى طلب يرفض الدفع.
 */
async function readAwaiting(idempotencyKey: string, now: Date) {
  return guardCheckout("checkout.order_read_failed", async () => {
    const order = await getDb().order.findUnique({
      where: { idempotencyKey },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        contract: { select: { contractVersion: true, signerName: true } },
      },
    });
    if (order?.status !== "pending_payment" || order.expiresAt <= now) {
      return null;
    }
    return (await canStillPay(order.id, order.expiresAt, now)) ? order : null;
  });
}

export interface ReusableIntent {
  readonly idempotencyKey: string;
  /** الاسم الذي وُقّع به الطلب على نسخة العقد المنشورة نفسها، أو "". */
  readonly signature: string;
}

/**
 * مفتاح الطلب المعلّق الذي أنشأه هذا المتصفح لهذا الطلب بعينه، أو null. صفحة الشراء ترسم به نموذجها،
 * فمن رجع من صفحة الدفع أو حدّث الصفحة وأرسل بياناته نفسها يعود إلى طلبه القائم ومحاولته، لا إلى طلب
 * ثانٍ. ومعه اسم الموقّع من القاعدة، فلا يعود الطلب بتهجئة أخرى (القرار 183)؛ لا يُحفظ في الكوكي. بيانات مختلفة
 * ترفضها بصمة الطلب (`order.idempotency_key_reused`) فيُطلب تأكيدها بمفتاح جديد.
 */
export async function reusableIntent(
  scope: IntentScope,
  now = new Date(),
): Promise<ReusableIntent | null> {
  const stored = decodeIntent((await cookies()).get(CHECKOUT_INTENT_COOKIE)?.value);
  if (stored?.signature !== intentSignature(scope)) {
    return null;
  }
  const { idempotencyKey } = stored;
  const order = await readAwaiting(idempotencyKey, now);
  if (order === null) {
    return null;
  }
  const { contract } = order;
  const signed = contract !== null && contract.contractVersion === scope.contractVersion;
  return { idempotencyKey, signature: signed ? contract.signerName : "" };
}

/** تُكتب بعد إنشاء الطلب (Server Action فقط). Secure إلا على عنوان الجهاز بـhttp. */
export async function saveIntent(idempotencyKey: string, scope: IntentScope): Promise<void> {
  (await cookies()).set(CHECKOUT_INTENT_COOKIE, encodeIntent(idempotencyKey, scope), {
    httpOnly: true,
    secure: new URL(getEnv().SITE_URL).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: CHECKOUT_INTENT_MAX_AGE_SECONDS,
  });
}
