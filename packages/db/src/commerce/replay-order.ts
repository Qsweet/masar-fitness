import { replayDecision } from "@masar/domain";
import type { Db } from "../client";
import { orderFingerprint, type CreatedOrder, type CreateOrderInput } from "./create-order";

/**
 * الطلب المنشأ من قبل بهذا المفتاح وهذه البصمة، أو null: قراءة فقط، بلا إنشاء ولا قفل. لإعادة إرسال
 * نموذج أنشأ طلبه (ضغطة ثانية، رجوع المتصفح) حين لا يصح إنشاء طلب جديد به، كتغيّر نص الشروط بعده
 * (القرار 161). مفتاح ببصمة أخرى ليس إعادة: null، فلا يُكشف طلب لمن لا يحمل بياناته.
 */
export async function findReplayedOrder(
  db: Db,
  input: CreateOrderInput,
): Promise<CreatedOrder | null> {
  const stored = await db.order.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    select: { id: true, reference: true, publicToken: true, requestFingerprint: true },
  });
  if (
    stored === null ||
    replayDecision(stored.requestFingerprint, orderFingerprint(input)) === "conflict"
  ) {
    return null;
  }
  return {
    orderId: stored.id,
    reference: stored.reference,
    publicToken: stored.publicToken,
    replayed: true,
  };
}
