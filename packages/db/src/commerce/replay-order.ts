/** إعادة إرسال نموذج أنشأ طلبه: الطلب نفسه، أو التعارض، أو الطلب القائم حين اختلف التوقيع وحده. */
import {
  canReplaceForSignature,
  DomainError,
  err,
  isStoredSignature,
  ok,
  replayDecision,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { hasLiveAttempt } from "../orders-admin/locks";
import type { CreatedOrder, CreateOrderInput } from "./create-order";
import { orderFingerprint } from "./order-fingerprint";
import { lockOrderStatus } from "./locks";
import { ensureTransaction, type Tx } from "./transaction";

export interface ReplayRequest {
  readonly fingerprint: string;
  /** اسم الموقّع المكتوب؛ undefined لنموذج بلا حقل توقيع. */
  readonly signature: string | undefined;
}

const STORED_ORDER_SELECT = {
  id: true,
  reference: true,
  publicToken: true,
  requestFingerprint: true,
  contract: { select: { signerName: true } },
} as const;

function findByKey(tx: Tx, idempotencyKey: string) {
  return tx.order.findUnique({ where: { idempotencyKey }, select: STORED_ORDER_SELECT });
}

type StoredOrder = NonNullable<Awaited<ReturnType<typeof findByKey>>>;

function replayed({ id, reference, publicToken }: StoredOrder): CreatedOrder {
  return { orderId: id, reference, publicToken, replayed: true };
}

/**
 * الطلب القائم حين لا يجوز طلب جديد بتوقيع آخر: مدفوع، أو له محاولة دفع حيّة (القرار 183). تحت قفل الطلب الذي يأخذه
 * بدء المحاولة: ما بدأ قبله يُرى، وما بعده ينتظر.
 */
async function keptOrder(tx: Tx, stored: StoredOrder): Promise<CreatedOrder | null> {
  const status = await lockOrderStatus(tx, stored.id);
  return canReplaceForSignature(status, await hasLiveAttempt(tx, stored.id))
    ? null
    : { ...replayed(stored), firstSignatureKept: true };
}

/**
 * ما أنشأه المفتاح من قبل، أو null. البصمة والتوقيع نفسهما ⇒ الطلب نفسه، وبصمة أخرى ⇒ تعارض بلا كتابة. التوقيع
 * وحده اختلف ⇒ الطلب القائم إن كان مدفوعًا أو يُدفع الآن، وإلا فالتعارض: التوقيع المصحَّح يلزمه مفتاح جديد.
 */
export async function replayStored(
  tx: Tx,
  idempotencyKey: string,
  { fingerprint, signature }: ReplayRequest,
): Promise<Result<CreatedOrder, DomainError> | null> {
  const stored = await findByKey(tx, idempotencyKey);
  if (stored === null) {
    return null;
  }
  const conflict = err(new DomainError("conflict", "order.idempotency_key_reused"));
  if (replayDecision(stored.requestFingerprint, fingerprint) === "conflict") {
    return conflict;
  }
  if (isStoredSignature(stored.contract?.signerName ?? null, signature)) {
    return ok(replayed(stored));
  }
  const kept = await keptOrder(tx, stored);
  return kept === null ? conflict : ok(kept);
}

/**
 * الطلب بمفتاح جديد بديل عن طلب سابق بتوقيع آخر. بين الرفض والتأكيد قد يبدأ دفع السابق أو يتم، فيُفحص من جديد
 * تحت قفله ويُعاد هو. مفتاح مجهول أو ببيانات أخرى لا شأن له: null.
 */
export async function keptInsteadOfCorrection(
  tx: Tx,
  correctsKey: string | undefined,
  { fingerprint }: ReplayRequest,
): Promise<Result<CreatedOrder, DomainError> | null> {
  const stored = correctsKey === undefined ? null : await findByKey(tx, correctsKey);
  if (stored === null || replayDecision(stored.requestFingerprint, fingerprint) === "conflict") {
    return null;
  }
  const kept = await keptOrder(tx, stored);
  return kept === null ? null : ok(kept);
}

/**
 * الطلب المنشأ من قبل بهذا المفتاح وهذه البصمة، أو null: بلا إنشاء ولا كتابة. لإعادة إرسال نموذج أنشأ طلبه (ضغطة
 * ثانية، رجوع المتصفح) حين لا يصح إنشاء طلب جديد به، كتغيّر نص الشروط بعده (القرار 161). مفتاح ببصمة أخرى ليس
 * إعادة: null، فلا يُكشف طلب لمن لا يحمل بياناته.
 * `typedSignature`: التوقيع كما كُتب، ولو لم يُقبل. اسم غير المحفوظ يُعيد الطلب المدفوع أو الجاري دفعه وحده
 * (`firstSignatureKept`، القرار 183).
 */
export async function findReplayedOrder(
  db: Db,
  input: CreateOrderInput,
  typedSignature: string | undefined = input.contract?.signerName,
): Promise<CreatedOrder | null> {
  const request = { fingerprint: orderFingerprint(input), signature: typedSignature };
  const found = await ensureTransaction(db, (tx) =>
    replayStored(tx, input.idempotencyKey, request),
  );
  return found?.ok === true ? found.value : null;
}
