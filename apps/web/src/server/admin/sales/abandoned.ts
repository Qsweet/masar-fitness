import "server-only";
import { boughtSince } from "@masar/db";
import {
  effectiveOrderStatus,
  maskSaudiMobile,
  money,
  type Money,
  type OrderStatus,
} from "@masar/domain";
import { getDb } from "@/server/db";

/** نافذة القائمة: ما بعدها لا يُسترجع بتذكير. */
export const ABANDONED_LOOKBACK_DAYS = 14;
const MS_PER_DAY = 86_400_000;
const VISIBLE_PHONE_DIGITS = 4;
const MAX_ROWS = 60;
/** حدثا المتابعة في سجل التدقيق: تذكير آلي، أو كشف الرقم لفتح واتساب. */
const FOLLOW_UP_ACTIONS = ["order.recovery_reminded", "order.recovery_phone_revealed"];

export interface AbandonedRow {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  /** آخر أربعة أرقام فقط؛ الرقم الكامل لا يخرج إلا بإجراء الكشف المدقَّق. */
  readonly maskedPhone: string;
  /** null لطلب بلا سطر، ولخدمة خاصة (القرار 173): المتابعة لا تسمّي ما يدل على حالة صحية. */
  readonly itemName: string | null;
  readonly total: Money;
  /** الحالة كما تُعرض: المعلّق الذي بلغ مهلته منتهٍ. */
  readonly status: OrderStatus;
  readonly createdAt: Date;
  readonly followedUp: boolean;
}

export interface AbandonedSummary {
  readonly count: number;
  readonly total: Money;
  readonly waiting: number;
  readonly followedUp: number;
}

async function followedUpIds(clubId: string, orderIds: readonly string[]): Promise<Set<string>> {
  if (orderIds.length === 0) {
    return new Set();
  }
  const logs = await getDb().auditLog.findMany({
    where: {
      clubId,
      entityType: "order",
      entityId: { in: [...orderIds] },
      action: { in: FOLLOW_UP_ACTIONS },
    },
    select: { entityId: true },
  });
  return new Set(logs.map((log) => log.entityId));
}

/** طلبات النادي المعلّقة أو المنتهية مهلتها في نافذة القائمة، الأحدث أولًا، بلا من اشترى بعدها بطلب آخر (القرار 211). */
export async function listAbandonedOrders(
  clubId: string,
  now: Date,
): Promise<readonly AbandonedRow[]> {
  const recent = await getDb().order.findMany({
    where: {
      clubId,
      status: { in: ["pending_payment", "expired"] },
      createdAt: { gte: new Date(now.getTime() - ABANDONED_LOOKBACK_DAYS * MS_PER_DAY) },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS,
    include: {
      items: { select: { nameAr: true }, take: 1 },
      serviceEntitlements: { select: { private: true } },
    },
  });
  const bought = await boughtSince(getDb(), clubId, recent);
  const orders = recent.filter((order) => !bought.has(order.id));
  const followed = await followedUpIds(
    clubId,
    orders.map((order) => order.id),
  );
  return orders.map((order) => ({
    id: order.id,
    reference: order.reference,
    customerName: order.customerName,
    maskedPhone: maskSaudiMobile(order.customerPhoneE164, VISIBLE_PHONE_DIGITS),
    itemName: order.serviceEntitlements.some((entitlement) => entitlement.private)
      ? null
      : (order.items[0]?.nameAr ?? null),
    total: money(order.totalMinor, order.currency),
    status: effectiveOrderStatus(order.status, order.expiresAt, now),
    createdAt: order.createdAt,
    followedUp: followed.has(order.id),
  }));
}

/** ملخص القائمة المعروضة. المجموع بالهللة (كل طلبات النادي بعملة واحدة). */
export function summarizeAbandoned(rows: readonly AbandonedRow[]): AbandonedSummary {
  const followedUp = rows.filter((row) => row.followedUp).length;
  const totalMinor = rows.reduce((sum, row) => sum + row.total.amountMinor, 0);
  return {
    count: rows.length,
    total: money(totalMinor, rows[0]?.total.currency),
    waiting: rows.length - followedUp,
    followedUp,
  };
}
