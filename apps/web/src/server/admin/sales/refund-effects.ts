import type { OrderDetail, ServiceEntitlementView } from "@masar/db";
import { addDays } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDay, formatPlainDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";

type RefundText = AdminDictionary["sales"]["orders"]["refund"];

export type RefundFacts = Pick<OrderDetail, "membership" | "digital" | "payment"> & {
  readonly order: Pick<OrderDetail["order"], "timeZone">;
};
export type RefundService = Pick<
  ServiceEntitlementView,
  "state" | "sessionsReserved" | "sessionsUsed"
>;

function membershipLines(
  { refund }: NonNullable<OrderDetail["membership"]>,
  text: RefundText,
): string[] {
  const { own, returnsUntil, waitingStarts, heldShowsActive } = refund;
  return [
    text.membership[own],
    // النهاية غير مشمولة
    ...(returnsUntil === null
      ? []
      : [fill(text.returns, { date: formatPlainDay(addDays(returnsUntil, -1)) })]),
    ...(waitingStarts ? [text.waitingStarts] : []),
    ...(heldShowsActive ? [text.heldShowsActive] : []),
    // طلبات الخدمات لا تصل نادارو إلا بإعداد اختياري (`CRM_SERVICE_EVENTS`)، فلا وعد بتنبيه لها
    text.crm,
  ];
}

function digitalLines(
  { open, endsAt }: NonNullable<OrderDetail["digital"]>,
  timeZone: string,
  { digital: text }: RefundText,
): string[] {
  if (!open || endsAt === null) {
    return [text.period, text.closed];
  }
  // النهاية غير مشمولة: آخر أيامها قبلها بلحظة
  const lastMoment = new Date(endsAt.getTime() - 1);
  return [text.period, fill(text.open, { date: formatDay(lastMoment, timeZone) })];
}

function serviceLines(service: RefundService, { service: text }: RefundText): string[] {
  const used = fill(text.used, { count: formatNumber(service.sessionsUsed) });
  return service.state === "closed"
    ? [text.alreadyClosed, used]
    : [text.closes, fill(text.bookings, { count: formatNumber(service.sessionsReserved) }), used];
}

/** ما يتغير بتسجيل استرداد هذا الطلب بعينه، يُكتب للموظف قبل الزر. */
export function refundEffects(
  { membership, digital, payment, order }: RefundFacts,
  service: RefundService | null,
  text: RefundText,
): string[] {
  return [
    ...text.consequences,
    ...(membership === null ? [] : membershipLines(membership, text)),
    ...(service === null ? [] : serviceLines(service, text)),
    ...(digital === null ? [] : digitalLines(digital, order.timeZone, text)),
    ...(payment === null
      ? []
      : [fill(text.paidOn, { date: formatDay(payment.paidAt, order.timeZone) })]),
  ];
}
