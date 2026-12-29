/**
 * حوادث الدفع التي يُنبَّه بها المدير في نظام علاقات العملاء (القرار 213)، غير ما يحمله `order.reversed`.
 * المحاولة العالقة لا تعني أن مالًا وصل، فتظهر في اللوحة ولا يُنبَّه بها.
 */
import { STUCK_PENDING } from "../commerce/later-purchase";
import { Prisma } from "../generated/prisma/client";

/** المفتوحة منذ `since`. حادثة العكس تدخل هنا حين لا يرسلها `order.reversed`: طلب كل سطوره في `hidden`، أو لم يُدفع. */
export function openIncidentsToReport(since: Date, hidden: readonly string[]): Prisma.Sql {
  return Prisma.sql`
    SELECT p.club_id, 'order.incident', p.id, p.opened_at FROM payment_incidents p
    JOIN orders o ON o.id = p.order_id
    WHERE p.resolved_at IS NULL AND p.opened_at >= ${since} AND p.kind <> ${STUCK_PENDING}
      AND NOT (p.kind = 'provider_reversed' AND o.paid_at IS NOT NULL AND EXISTS (
        SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.kind::text <> ALL(${[...hidden]})))`;
}
