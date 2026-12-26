import "server-only";
import type { OrderView } from "@masar/db";
import type { Quote } from "@masar/domain";
import { readAuthenticatedCustomer } from "@/server/account/session";
import { getDb } from "@/server/db";
import { ANNUAL_MONTHS_MIN, loadMemberEligibilityFlags } from "@/server/store/eligibility";

/** `current`: صاحب الطلب داخل بجلسته وله سنوي ساري. `possible`: لا نعرف من يقرأ الصفحة. */
export type AnnualNotice = "current" | "possible";

/** طلب يُدفع الآن لباقة أقصر من سنة تبدأ يوم الدفع: هو الذي يُغلق سنويًا ساريًا. */
function replacesAnnual({ effectiveStatus, items }: OrderView): boolean {
  return (
    effectiveStatus === "pending_payment" &&
    items.some(
      ({ paidMonths, membershipStartRule }) =>
        membershipStartRule === "on_payment" &&
        paidMonths !== null &&
        paidMonths < ANNUAL_MONTHS_MIN,
    )
  );
}

/**
 * الشرط نفسه على عرض السعر قبل إنشاء الطلب: صفحة الدفع الواحدة تذهب إلى المزوّد مباشرة (القرار 176)،
 * فالتنبيه يُقال فيها قبل زر الدفع. لا يُعرف الجوال بعد، فالنص الشرطي `possible` للجميع.
 */
export function quoteReplacesAnnual(quote: Pick<Quote, "lines" | "membershipStartRule">): boolean {
  return (
    quote.membershipStartRule === "on_payment" &&
    quote.lines.some(({ paidMonths }) => paidMonths !== null && paidMonths < ANNUAL_MONTHS_MIN)
  );
}

/**
 * مزايا «السنوي» تتبع الاشتراك الساري، فتتوقف يوم دفع باقة أقصر (القرار 143). يُقال قبل الدفع. الجوال
 * وحده لا يثبت صاحبه، فبلا جلسة صاحب الطلب يظهر نص شرطي واحد للجميع لا يكشف هل للجوال اشتراك.
 */
export async function annualPerksNotice(
  order: OrderView,
  now: Date = new Date(),
): Promise<AnnualNotice | null> {
  if (!replacesAnnual(order)) {
    return null;
  }
  const db = getDb();
  const [auth, owner] = await Promise.all([
    readAuthenticatedCustomer(),
    db.order.findUnique({ where: { id: order.id }, select: { customerId: true } }),
  ]);
  if (auth === null || owner?.customerId !== auth.customerId) {
    return "possible";
  }
  const { hasAnnualClub } = await loadMemberEligibilityFlags(db, auth.customerId, now);
  return hasAnnualClub ? "current" : null;
}
