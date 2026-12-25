/**
 * إثبات أن الطلب تجريبي من بياناته وحدها. القاعدة: ما لم يثبت أنه بلا مال حقيقي يمنع التنظيف كله.
 * العلامات من الكود الذي يكتبها:
 * - معاينة يلا ستارت (apps/web/src/server/online/purchase-actions.ts `settlePreview`): المزوّد `preview`،
 *   ومعرّف الدفعة هو معرّف الطلب نفسه، وبريد الالتحاق `@preview.invalid`، وبلا محاولة دفع.
 * - العضو التجريبي (packages/db/prisma/seed-demo-member.ts): المزوّد `demo_seed` بمعرّفه الثابت وجواله الثابت.
 * - بيئة اختبار المزوّد: المحاولة التي سوّت الطلب `provider_mode = test` (قيد القاعدة يحصره في test وlive).
 * التسوية اليدوية (`manual`) لا تُثبت من البيانات: موظف سجّل مالًا استُلم خارج الموقع.
 */
import { rows } from "./lib.mjs";

export const DEMO_PHONE = "+966550123456";
export const DEMO_SEED_PROVIDER = "demo_seed";
export const DEMO_SEED_PAYMENT_ID = "DEMO-SEED-PAY-001";
export const PREVIEW_PROVIDER = "preview";
const MANUAL_PROVIDER = "manual";
const PREFIX_LENGTH = 3;
/** حالات طلب لم يُدفع قط: مهلة انقضت ولم تُغلق بعد، أو انتهى، أو أُلغي. */
const UNPAID_STATUSES = ["pending_payment", "expired", "cancelled"];

const ORDER_FACTS = `
  SELECT o.id::text AS id, o.reference, o.created_at, o.status::text AS status, o.total_minor,
    o.paid_at IS NOT NULL AS paid, o.paid_provider,
    (o.status = 'pending_payment' AND o.expires_at > now()) AS open,
    o.paid_provider_payment_id = o.id::text AS payment_is_order_id,
    o.paid_provider_payment_id = $1 AS payment_is_seed,
    left(o.paid_provider_payment_id, ${String(PREFIX_LENGTH)}) AS payment_prefix,
    c.phone_e164 = $2 AS demo_phone,
    (SELECT i.name_ar FROM order_items i WHERE i.order_id = o.id AND i.position = 0) AS item,
    (SELECT count(*)::int FROM payment_attempts a WHERE a.order_id = o.id) AS attempts,
    (SELECT count(*)::int FROM payment_attempts a
       WHERE a.order_id = o.id AND a.provider_mode <> 'test') AS live_attempts,
    (SELECT a.provider_mode FROM payment_attempts a WHERE a.order_id = o.id
       AND a.provider = o.paid_provider
       AND a.provider_payment_id = o.paid_provider_payment_id) AS settled_mode,
    (SELECT count(*)::int FROM refunds r WHERE r.order_id = o.id) AS refunds,
    (SELECT count(*)::int FROM manual_payments m WHERE m.order_id = o.id) AS manual_payments,
    (SELECT e.email LIKE '%@preview.invalid' FROM digital_enrollments e
       WHERE e.order_id = o.id) AS preview_enrollment
  FROM orders o JOIN customers c ON c.id = o.customer_id
  ORDER BY o.created_at, o.reference`;

const demo = (proof) => ({ demo: true, proof });
const real = (reason) => ({ demo: false, proof: reason });

function paidProof(order) {
  const untouched = order.attempts === 0;
  if (order.paid_provider === PREVIEW_PROVIDER) {
    return order.payment_is_order_id && untouched && order.preview_enrollment === true
      ? demo("preview")
      : real("preview provider without the preview markers");
  }
  if (order.paid_provider === DEMO_SEED_PROVIDER) {
    return order.payment_is_seed && order.demo_phone && untouched
      ? demo("demo-seed")
      : real("demo_seed provider without the seed markers");
  }
  return order.settled_mode === "test"
    ? demo("provider-test-mode")
    : real("paid, and no payment attempt in test mode settled it");
}

/** دالة خالصة: حقائق طلب واحد إلى حكم. أي شك يُحسب حقيقيًا. */
export function classifyOrder(order) {
  if (order.refunds > 0) return real("has refund rows");
  if (order.manual_payments > 0 || order.paid_provider === MANUAL_PROVIDER) {
    return real("settled manually by staff: not provable as demo from data");
  }
  if (order.live_attempts > 0) return real("has a live-mode payment attempt");
  if (order.open) return real("still open for payment: let it expire or cancel it first");
  if (order.paid) return paidProof(order);
  return UNPAID_STATUSES.includes(order.status)
    ? demo("unpaid")
    : real(`status ${order.status} without a recorded payment`);
}

/** شكل معرّف الدفعة دون قيمته: نوعه وأول ثلاثة محارف على الأكثر. */
export function paymentIdShape(order) {
  if (!order.paid) return "none";
  if (order.payment_is_order_id) return "order-id";
  if (order.payment_is_seed) return "seed-constant";
  return `${order.payment_prefix}...`;
}

export async function readOrders(client) {
  const facts = await rows(client, ORDER_FACTS, [DEMO_SEED_PAYMENT_ID, DEMO_PHONE]);
  return facts.map((order) => ({ ...order, verdict: classifyOrder(order) }));
}

export const blockingOrders = (orders) => orders.filter((order) => !order.verdict.demo);
