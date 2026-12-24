import { hasPermission, type StaffRole } from "@masar/domain";
import { ADMIN_ROUTES } from "@/config/admin";
import { formatNumber } from "@/i18n/format";
import type { EmpirePulseSnapshot } from "@/server/admin/overview/empire-pulse";

/** لا إغلاق لتنبيه الشحن بعد، فيُعدّ ما فُتح في هذه المدة. */
export const WALLET_ALERT_DAYS = 30;
/** تنبيهات الشحن وحدها: على محفظة العميل ويكتبها المزوّد، لا الموظف. */
const WALLET_ALERTS_HREF = `${ADMIN_ROUTES.audit}?entity=wallet_account&actor=provider`;

export interface QueueItem {
  readonly href: string;
  readonly label: string;
  readonly count: number;
}

/** شرائح «ما يحتاج قرارًا الآن»: ما له عدد، ولمن يفتح رابطه. */
export function buildQueue(data: EmpirePulseSnapshot, role: StaffRole): readonly QueueItem[] {
  const items: QueueItem[] = [];
  // المال أولًا، لمن يسوّي الدفع ويقرأ السجل الذي يفتحه الرابط
  const paymentsStaff = hasPermission(role, "orders.settle") && hasPermission(role, "audit.read");
  if (data.walletTopupAlerts > 0 && paymentsStaff) {
    items.push({
      href: WALLET_ALERTS_HREF,
      label: `تنبيهات شحن المحفظة (آخر ${formatNumber(WALLET_ALERT_DAYS)} يومًا)`,
      count: data.walletTopupAlerts,
    });
  }
  if (data.awaitingPaymentOrders > 0) {
    items.push({
      href: `${ADMIN_ROUTES.orders}?tab=awaiting`,
      label: "طلبات بانتظار الدفع",
      count: data.awaitingPaymentOrders,
    });
  }
  if (data.yallaStartOpenCases > 0 && hasPermission(role, "health.read")) {
    items.push({
      href: ADMIN_ROUTES.onlineCases,
      label: "تذاكر مدرب مفتوحة",
      count: data.yallaStartOpenCases,
    });
  }
  if (data.expiringMemberships14d > 0) {
    items.push({
      href: ADMIN_ROUTES.onlineEnrollments,
      label: "اشتراكات تنتهي خلال 14 يومًا",
      count: data.expiringMemberships14d,
    });
  }
  if (data.lowCodeOffersCount > 0) {
    items.push({
      href: ADMIN_ROUTES.partners,
      label: "عروض شركاء بمخزون أكواد منخفض",
      count: data.lowCodeOffersCount,
    });
  }
  return items;
}
