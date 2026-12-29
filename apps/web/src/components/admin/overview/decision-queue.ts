import { hasPermission, type StaffRole } from "@masar/domain";
import { ADMIN_ROUTES } from "@/config/admin";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import {
  EXPIRY_WINDOW_DAYS,
  LOW_CODES_THRESHOLD,
  WALLET_ALERT_DAYS,
  type EmpirePulseSnapshot,
} from "@/server/admin/overview/empire-pulse";

/** تنبيهات الشحن وحدها: على محفظة العميل ويكتبها المزوّد، لا الموظف. */
const WALLET_ALERTS_HREF = `${ADMIN_ROUTES.audit}?entity=wallet_account&actor=provider`;

type Text = AdminDictionary["overview"]["pulse"]["queue"];

export interface QueueItem {
  readonly href: string;
  readonly label: string;
  readonly count: number;
}

/** شرائح «ما يحتاج متابعة»: ما له عدد، ولمن يفتح رابطه. */
export function buildQueue(
  data: EmpirePulseSnapshot,
  role: StaffRole,
  text: Text,
): readonly QueueItem[] {
  const settles = hasPermission(role, "orders.settle");
  // المال أولًا، لمن يسوّي الدفع ويقرأ السجل الذي يفتحه الرابط
  const paymentsStaff = settles && hasPermission(role, "audit.read");
  const items: readonly (QueueItem & { readonly allowed: boolean })[] = [
    {
      href: `${ADMIN_ROUTES.orders}?tab=incidents`,
      label: text.incidents,
      count: data.openPaymentIncidentOrders,
      allowed: settles,
    },
    {
      href: WALLET_ALERTS_HREF,
      label: fill(text.walletAlerts, { days: formatNumber(WALLET_ALERT_DAYS) }),
      count: data.walletTopupAlerts,
      allowed: paymentsStaff,
    },
    {
      href: `${ADMIN_ROUTES.orders}?tab=awaiting`,
      label: text.awaiting,
      count: data.awaitingPaymentOrders,
      allowed: true,
    },
    {
      href: ADMIN_ROUTES.onlineCases,
      label: text.cases,
      count: data.yallaStartOpenCases,
      // الاستفسارات بيانات صحية: شريحتها لمن يملك `health.read` وحده، كالصفحة نفسها
      allowed: hasPermission(role, "health.read"),
    },
    {
      href: ADMIN_ROUTES.onlineEnrollments,
      label: fill(text.expiringOnline, { days: formatNumber(EXPIRY_WINDOW_DAYS) }),
      count: data.expiringOnline,
      allowed: true,
    },
    {
      href: ADMIN_ROUTES.partners,
      label: fill(text.lowCodes, { max: formatNumber(LOW_CODES_THRESHOLD) }),
      count: data.lowCodeOffersCount,
      allowed: true,
    },
  ];
  return items
    .filter((item) => item.allowed && item.count > 0)
    .map(({ href, label, count }) => ({ href, label, count }));
}
