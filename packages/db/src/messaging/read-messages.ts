/** رسائل العميل كما يراها الموظف (القرار 148): حالة الإيصال ورسالة الدخول، وما ينتظر المراجعة. قراءة فقط. */
import { isPossiblyDelivered } from "@masar/domain";
import type { Db } from "../client";

export const CUSTOMER_MESSAGE_KINDS = ["receipt", "activation"] as const;
export type OrderMessageKind = (typeof CUSTOMER_MESSAGE_KINDS)[number];

export const ORDER_MESSAGE_STATES = [
  "pending",
  "sending",
  "sent",
  "failed",
  "possibly_delivered",
  "predates_queue",
  "skipped",
] as const;
export type OrderMessageState = (typeof ORDER_MESSAGE_STATES)[number];

export interface OrderMessageView {
  readonly kind: OrderMessageKind;
  readonly state: OrderMessageState;
  readonly attempts: number;
  readonly attemptedAt: Date | null;
}

/** سبب يكتبه ترحيل `20261226110000`: رسالة أُغلقت بلا إرسال لأنها أقدم من الطابور. */
const PREDATES_QUEUE = "predates_queue";

export interface StoredMessage {
  readonly state: string;
  readonly attempts: number;
  readonly attemptedAt: Date | null;
  readonly lastReason: string | null;
}

const STATE_BY_ROW: Readonly<Record<string, OrderMessageState>> = {
  pending: "pending",
  sending: "sending",
  sent: "sent",
  received: "sent",
  skipped: "skipped",
};

/**
 * `review` يُعرض باسمه الحقيقي: لم تصل، أو ربما وصلت (فلا يعيد الموظف إرسالها بلا سؤال العميل). وما سبق
 * الطابور لم يُرسل قط، فلا يُعرض مع ما لا يلزم.
 */
export function messageStateOf(row: StoredMessage): OrderMessageState {
  if (row.state === "skipped" && row.lastReason === PREDATES_QUEUE) {
    return PREDATES_QUEUE;
  }
  const review = isPossiblyDelivered(row.lastReason) ? "possibly_delivered" : "failed";
  return STATE_BY_ROW[row.state] ?? review;
}

function toView(kind: OrderMessageKind, row: StoredMessage): OrderMessageView {
  return {
    kind,
    state: messageStateOf(row),
    attempts: row.attempts,
    attemptedAt: row.attemptedAt,
  };
}

export const MESSAGE_SELECT = {
  state: true,
  attempts: true,
  attemptedAt: true,
  lastReason: true,
} as const;

export async function loadOrderMessages(db: Db, orderId: string): Promise<OrderMessageView[]> {
  const [receipt, activation] = await Promise.all([
    db.orderReceipt.findUnique({ where: { orderId }, select: MESSAGE_SELECT }),
    db.digitalDelivery.findUnique({
      where: { orderId_target: { orderId, target: "activation" } },
      select: MESSAGE_SELECT,
    }),
  ]);
  return [
    ...(receipt === null ? [] : [toView("receipt", receipt)]),
    ...(activation === null ? [] : [toView("activation", activation)]),
  ];
}

export interface UndeliveredOrder {
  readonly orderId: string;
  readonly reference: string;
}

/** طلبات لها رسالة انتقلت إلى المراجعة منذ `since`، الأحدث أولًا، وعددها الكامل. */
export async function listUndeliveredMessages(
  db: Db,
  clubId: string,
  since: Date,
  limit: number,
): Promise<{ readonly total: number; readonly orders: readonly UndeliveredOrder[] }> {
  const rows = await db.$queryRaw<{ id: string; reference: string; total: number }[]>`
    SELECT o.id::text AS id, o.reference, (count(*) OVER ())::int AS total
    FROM orders o JOIN (
      SELECT order_id, max(updated_at) AS at FROM (
        SELECT order_id, updated_at FROM order_receipts
        WHERE club_id = ${clubId}::uuid AND state = 'review' AND updated_at >= ${since}
        UNION ALL
        SELECT order_id, updated_at FROM digital_delivery
        WHERE target = 'activation' AND state = 'review' AND updated_at >= ${since}
      ) m GROUP BY order_id
    ) r ON r.order_id = o.id
    WHERE o.club_id = ${clubId}::uuid
    ORDER BY r.at DESC, o.id LIMIT ${limit}`;
  return {
    total: rows[0]?.total ?? 0,
    orders: rows.map((row) => ({ orderId: row.id, reference: row.reference })),
  };
}
