/**
 * الطلب الذي لم يُدفع إلى نظام العملاء (القرار 211): شرط واحد للإدراج ولحظة الإرسال، فلا يُلاحَق من دفع بينهما.
 */
import { Prisma } from "../generated/prisma/client";
import type { Db } from "../client";
import { STUCK_PENDING } from "../commerce/later-purchase";

const MS_PER_DAY = 86_400_000;
/** يومان لا يوم: محاولة دفع قد تبقى حيّة بعد المهلة ساعات طويلة، والطلب لا يُدرج حتى تُحسم. */
const LOOKBACK_DAYS = 2;
/** للعميل الواحد حدث واحد في هذه المدة مهما أعاد المحاولة. */
const REPEAT_DAYS = 1;
/** أقدم من ذلك لا يُتصل بصاحبه: إرسال تأخر بتعطل الطرف الآخر. */
const STALE_DAYS = 3;

const daysBefore = (now: Date, days: number) => new Date(now.getTime() - days * MS_PER_DAY);

/** فيه غير البرنامج الرقمي، وليس خدمة خاصة (القرار 173). */
function clubOrder(order: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`(
    EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = ${order}.id AND i.kind::text <> 'digital_program')
    AND NOT EXISTS (SELECT 1 FROM service_entitlements s WHERE s.order_id = ${order}.id AND s.private))`;
}

/** وصل ماله ولم يُحسم (مبلغ مخالف أو دفعة متأخرة): يعالجه المدير من الحوادث، ولا يقال له «لم تدفع». */
function moneyArrived(order: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`(
    EXISTS (SELECT 1 FROM payment_incidents x WHERE x.order_id = ${order}.id AND x.kind <> ${STUCK_PENDING})
    OR EXISTS (SELECT 1 FROM payment_attempts c WHERE c.order_id = ${order}.id AND c.captured_at IS NOT NULL))`;
}

const O = Prisma.sql`o`;
const N = Prisma.sql`n`;

/**
 * الطلب `o` بلغ مهلته بلا دفع ولا محاولة حيّة، ولم يشترِ صاحبه بعده ولم يبدأ طلبًا أحدث للنادي (الأحدث هو الذي يُتابَع).
 * لا يشترط أن يُكتب منتهيًا: الجدولة قد تتأخر.
 */
function unpaid(now: Date): Prisma.Sql {
  return Prisma.sql`o.status IN ('pending_payment', 'expired') AND o.expires_at <= ${now}
    AND ${clubOrder(O)} AND NOT ${moneyArrived(O)}
    AND NOT EXISTS (
      SELECT 1 FROM payment_attempts a
      WHERE a.order_id = o.id AND payment_attempt_is_live(a.status, a.settled_at))
    AND NOT EXISTS (
      SELECT 1 FROM orders n WHERE n.club_id = o.club_id AND n.customer_id = o.customer_id AND n.id <> o.id
        AND (n.paid_at >= o.created_at OR (n.created_at > o.created_at AND (${moneyArrived(N)}
          OR (n.status IN ('pending_payment', 'expired') AND ${clubOrder(N)})))))`;
}

/** صفوف الإدراج في الطابور بأعمدته الأربعة. */
export function abandonedOrders(now: Date): Prisma.Sql {
  return Prisma.sql`
    SELECT o.club_id, 'order.abandoned', o.id, o.expires_at FROM orders o
    WHERE o.expires_at > ${daysBefore(now, LOOKBACK_DAYS)} AND ${unpaid(now)}
      AND NOT EXISTS (
        SELECT 1 FROM crm_outbox c JOIN orders p ON p.id = c.entity_id
        WHERE c.event = 'order.abandoned' AND p.customer_id = o.customer_id AND p.club_id = o.club_id
          AND c.created_at > ${daysBefore(now, REPEAT_DAYS)})`;
}

/** يُسأل قبل كل إرسال، ومنه الإعادة بعد تعطل الطرف الآخر. */
export async function stillUnpaid(db: Db, orderId: string, now: Date): Promise<boolean> {
  const rows = await db.$queryRaw<unknown[]>`
    SELECT 1 FROM orders o
    WHERE o.id = ${orderId}::uuid AND o.created_at > ${daysBefore(now, STALE_DAYS)} AND ${unpaid(now)}`;
  return rows.length > 0;
}
