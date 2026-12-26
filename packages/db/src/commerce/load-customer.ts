/** حقائق العميل التي تُقرأ تحت قفل صفه: المكانة والطلبات المعلّقة. */
import { plainDate, type PlainDate } from "@masar/domain";
import type { Tx } from "./transaction";

/**
 * «عميل قائم» = له طلب مدفوع على المنصة فيه غير الخدمة. شراء خدمة وحدها (القرار 173) لا يُفقد صاحبه عرض
 * العميل الجديد على الاشتراك. يُحسب هنا وحده ويُمرَّر إلى التسعير.
 */
export async function loadStanding(client: Tx, customerId: string): Promise<"new" | "existing"> {
  const paid = await client.order.findFirst({
    where: { customerId, paidAt: { not: null }, items: { some: { kind: { not: "service" } } } },
    select: { id: true },
  });
  return paid === null ? "new" : "existing";
}

/** الطلبات المعلّقة فعلًا (لم تبلغ مهلتها)، بتعريف `effectiveOrderStatus`. */
export function countPendingOrders(client: Tx, customerId: string, now: Date): Promise<number> {
  return client.order.count({
    where: { customerId, status: "pending_payment", expiresAt: { gt: now } },
  });
}

/** عمود DATE يصل من Prisma منتصف ليل UTC، فأجزاؤه بتوقيت UTC هي التاريخ التقويمي نفسه. */
export function plainDateFromColumn(value: Date): PlainDate {
  return plainDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
}
