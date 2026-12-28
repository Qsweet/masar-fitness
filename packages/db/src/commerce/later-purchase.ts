/** من ترك طلبًا ثم اشترى بغيره لا يُتابَع على الأول: تقرؤه قائمة اللوحة وحدث نظام العملاء (القرار 211). */
import type { Prisma } from "../generated/prisma/client";
import type { Db } from "../client";

/** محاولة طالت بلا نتيجة: لا تعني أن مالًا وصل، بخلاف بقية أنواع الحوادث. */
export const STUCK_PENDING = "stuck_pending";

/** شرط «لم يُدفع» للوحة: طلب وصل ماله ولم يُحسم يعالجه المدير من الحوادث، فلا يُراسَل صاحبه. */
export const UNPAID_ORDER = {
  status: { in: ["pending_payment", "expired"] },
  paymentIncidents: { none: { kind: { not: STUCK_PENDING } } },
  paymentAttempts: { none: { capturedAt: { not: null } } },
} satisfies Prisma.OrderWhereInput;

export interface UnpaidOrderRef {
  readonly id: string;
  readonly customerId: string;
  readonly createdAt: Date;
}

/** معرّفات الطلبات التي دفع صاحبها طلبًا آخر للنادي نفسه بعد بدئها. */
export async function boughtSince(
  db: Db,
  clubId: string,
  orders: readonly UnpaidOrderRef[],
): Promise<Set<string>> {
  if (orders.length === 0) {
    return new Set();
  }
  const last = await db.order.groupBy({
    by: ["customerId"],
    where: {
      clubId,
      customerId: { in: orders.map((order) => order.customerId) },
      paidAt: { not: null },
    },
    _max: { paidAt: true },
  });
  const paidAt = new Map(last.map((row) => [row.customerId, row._max.paidAt]));
  return new Set(
    orders
      .filter(
        (order) => (paidAt.get(order.customerId)?.getTime() ?? -1) >= order.createdAt.getTime(),
      )
      .map((order) => order.id),
  );
}
