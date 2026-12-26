import "server-only";
import { cookies } from "next/headers";
import { CHECKOUT_INTENT_COOKIE, CHECKOUT_INTENT_MAX_AGE_SECONDS } from "@/config/checkout";
import { getDb } from "../db";
import { getEnv } from "../env";
import { guardCheckout } from "./failure";
import { decodeIntent, encodeIntent, intentSignature, type IntentScope } from "./intent-codec";

/** الطلب الذي أنشأه المفتاح ما زال معلّقًا وفي مهلته؟ غير ذلك (مدفوع، منتهٍ، مغلق) نية جديدة. */
async function isAwaitingPayment(idempotencyKey: string, now: Date): Promise<boolean> {
  const order = await guardCheckout("checkout.order_read_failed", () =>
    getDb().order.findUnique({
      where: { idempotencyKey },
      select: { status: true, expiresAt: true },
    }),
  );
  return order?.status === "pending_payment" && order.expiresAt > now;
}

/**
 * مفتاح الطلب المعلّق الذي أنشأه هذا المتصفح لهذا الطلب بعينه، أو null. صفحة الشراء ترسم به نموذجها،
 * فمن رجع من صفحة الدفع أو حدّث الصفحة وأرسل بياناته نفسها يعود إلى طلبه القائم ومحاولته، لا إلى طلب
 * ثانٍ. بيانات مختلفة ترفضها بصمة الطلب (`order.idempotency_key_reused`) فيُطلب تأكيدها بمفتاح جديد.
 */
export async function reusableIntentKey(
  scope: IntentScope,
  now = new Date(),
): Promise<string | null> {
  const stored = decodeIntent((await cookies()).get(CHECKOUT_INTENT_COOKIE)?.value);
  if (stored?.signature !== intentSignature(scope)) {
    return null;
  }
  return (await isAwaitingPayment(stored.idempotencyKey, now)) ? stored.idempotencyKey : null;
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
