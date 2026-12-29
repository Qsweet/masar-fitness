import "server-only";
import { getDb } from "@/server/db";
import {
  activeDigitalEnrollmentWhere,
  countAwaitingPayment,
  countOrdersWithOpenIncidents,
  countExpiringMemberships,
  countWalletTopupAlerts,
} from "@masar/db";
import { money, type Money } from "@masar/domain";

/** نافذة رصد الاشتراكات القريبة من نهايتها، بالأيام. */
export const EXPIRY_WINDOW_DAYS = 14;
const MS_PER_DAY = 86_400_000;
/** لا إغلاق لتنبيه شحن المحفظة بعد، فيُعدّ ما فُتح في هذه المدة. */
export const WALLET_ALERT_DAYS = 30;
/** عرض بمخزون رموز عند هذا الحد أو دونه يحتاج رموزًا جديدة. */
export const LOW_CODES_THRESHOLD = 10;

export interface EmpirePulseSnapshot {
  /** مجموع أرصدة المحافظ النقدية. */
  readonly walletFloat: Money;
  /** مجموع أرصدة المكافآت: رصيد منحه النادي لا نقد مدفوع. */
  readonly walletBonus: Money;
  readonly walletCount: number;
  /** مجموع ما أبلغ به الشركاء من مبيعات مؤكدة. */
  readonly partnerSales: Money;
  readonly partnerRedeemedCount: number;
  readonly lowCodeOffersCount: number;
  readonly yallaStartActiveEnrollments: number;
  readonly yallaStartOpenCases: number;
  /** عضويات النادي التي تنتهي داخل النافذة. */
  readonly expiringClub: number;
  /** اشتراكات يلا ستارت التي تنتهي داخل النافذة. */
  readonly expiringOnline: number;
  readonly awaitingPaymentOrders: number;
  /** طلبات عليها حادثة دفع مفتوحة، بلا حد زمني (القرار 213). */
  readonly openPaymentIncidentOrders: number;
  /** تنبيهات شحن المحفظة المفتوحة في آخر `WALLET_ALERT_DAYS` يومًا. */
  readonly walletTopupAlerts: number;
}

async function queryWalletAndPartner(clubId: string) {
  const db = getDb();
  const [walletAgg, partnerAgg, uniqueOffers] = await Promise.all([
    db.walletAccount.aggregate({
      where: { clubId },
      _sum: { balanceMinor: true, bonusBalanceMinor: true },
      _count: { id: true },
    }),
    db.partnerRedemption.aggregate({
      where: { offer: { partner: { clubId } }, status: "redeemed" },
      _sum: { reportedOrderMinor: true },
      _count: { id: true },
    }),
    db.partnerOffer.findMany({
      where: { partner: { clubId, active: true }, active: true, redemptionMode: "unique_code" },
      select: { _count: { select: { codePool: { where: { claimedAt: null } } } } },
    }),
  ]);
  return {
    walletFloat: money(walletAgg._sum.balanceMinor ?? 0),
    walletBonus: money(walletAgg._sum.bonusBalanceMinor ?? 0),
    walletCount: walletAgg._count.id,
    partnerSales: money(partnerAgg._sum.reportedOrderMinor ?? 0),
    partnerRedeemedCount: partnerAgg._count.id,
    lowCodeOffersCount: uniqueOffers.filter((o) => o._count.codePool <= LOW_CODES_THRESHOLD).length,
  };
}

/** أرقام المحفظة والشركاء ويلا ستارت وما ينتهي قريبًا، في استعلامات متوازية. */
export async function loadEmpirePulse(
  clubId: string,
  now: Date = new Date(),
): Promise<EmpirePulseSnapshot> {
  const db = getDb();
  const horizon = new Date(now.getTime() + EXPIRY_WINDOW_DAYS * MS_PER_DAY);
  const clubOfferFilter = { offer: { version: { product: { clubId } } } };
  // الطلب الرقمي المفعَّل حالته `fulfilled`: الشرط الموحّد للاشتراك الفعّال لا `paid` وحدها
  const activeEnrollment = { ...clubOfferFilter, ...activeDigitalEnrollmentWhere(now) };

  const [
    financial,
    yallaStartActiveEnrollments,
    yallaStartOpenCases,
    expiringClub,
    expiringYallaStart,
    awaitingOrders,
    openPaymentIncidentOrders,
    walletTopupAlerts,
  ] = await Promise.all([
    queryWalletAndPartner(clubId),
    db.digitalEnrollment.count({
      where: activeEnrollment,
    }),
    db.digitalSupportCase.count({ where: { status: "open", enrollment: clubOfferFilter } }),
    countExpiringMemberships(db, clubId, now, EXPIRY_WINDOW_DAYS),
    // تجميد مفتوح: النهاية المخزَّنة لا تشمل رصيده، والفعلية تحتاج مقارنة عمودين لا يعبّر عنها هذا الشرط. فالعدد
    // تقريبي للمجمَّدين (14 يومًا كحد أقصى) ويصحّ عند إغلاق التجميد.
    db.digitalEnrollment.count({
      where: { ...activeEnrollment, expiresAt: { gt: now, lte: horizon } },
    }),
    // العدّ نفسه الذي يعرضه الشريط الجانبي وبطاقة المؤشر: المعلّق الذي بلغ مهلته ليس منتظرًا
    countAwaitingPayment(db, clubId, now),
    countOrdersWithOpenIncidents(db, clubId),
    countWalletTopupAlerts(db, clubId, new Date(now.getTime() - WALLET_ALERT_DAYS * MS_PER_DAY)),
  ]);

  return {
    ...financial,
    yallaStartActiveEnrollments,
    yallaStartOpenCases,
    expiringClub,
    expiringOnline: expiringYallaStart,
    awaitingPaymentOrders: awaitingOrders,
    openPaymentIncidentOrders,
    walletTopupAlerts,
  };
}
