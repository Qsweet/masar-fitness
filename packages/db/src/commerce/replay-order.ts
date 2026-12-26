import type { Db } from "../client";
import {
  orderFingerprint,
  replayOrConflict,
  STORED_ORDER_SELECT,
  type CreatedOrder,
  type CreateOrderInput,
} from "./create-order";

/**
 * الطلب المنشأ من قبل بهذا المفتاح وهذه البصمة، أو null: قراءة فقط، بلا إنشاء ولا قفل. لإعادة إرسال
 * نموذج أنشأ طلبه (ضغطة ثانية، رجوع المتصفح) حين لا يصح إنشاء طلب جديد به، كتغيّر نص الشروط بعده
 * (القرار 161). مفتاح ببصمة أخرى ليس إعادة: null، فلا يُكشف طلب لمن لا يحمل بياناته.
 * `typedSignature`: التوقيع كما كُتب، ولو لم يُقبل. اسم غير المحفوظ ليس إعادة (القرار 183).
 */
export async function findReplayedOrder(
  db: Db,
  input: CreateOrderInput,
  typedSignature: string | undefined = input.contract?.signerName,
): Promise<CreatedOrder | null> {
  const stored = await db.order.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    select: STORED_ORDER_SELECT,
  });
  if (stored === null) {
    return null;
  }
  const replayed = replayOrConflict(stored, orderFingerprint(input), typedSignature);
  return replayed.ok ? replayed.value : null;
}
