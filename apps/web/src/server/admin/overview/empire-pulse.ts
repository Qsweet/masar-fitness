import "server-only";
import { getDb } from "@/server/db";
import {
  activeDigitalEnrollmentWhere,
  countExpiringMemberships,
  countWalletTopupAlerts,
} from "@masar/db";
import { WALLET_ALERT_DAYS } from "@/components/admin/overview/decision-queue";

const DAYS_RADAR = 14;
const MS_PER_DAY = 86_400_000;
const LOW_CODES_THRESHOLD = 10;

export interface EmpirePulseSnapshot {
  readonly walletFloatMinor: number;
  readonly walletBonusMinor: number;
  readonly walletCount: number;
  readonly partnerGmvMinor: number;
  readonly partnerRedeemedCount: number;
  readonly lowCodeOffersCount: number;
  readonly yallaStartActiveEnrollments: number;
  readonly yallaStartOpenCases: number;
  readonly expiringMemberships14d: number;
  readonly awaitingPaymentOrders: number;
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
    walletFloatMinor: walletAgg._sum.balanceMinor ?? 0,
    walletBonusMinor: walletAgg._sum.bonusBalanceMinor ?? 0,
    walletCount: walletAgg._count.id,
    partnerGmvMinor: partnerAgg._sum.reportedOrderMinor ?? 0,
    partnerRedeemedCount: partnerAgg._count.id,
    lowCodeOffersCount: uniqueOffers.filter((o) => o._count.codePool <= LOW_CODES_THRESHOLD).length,
  };
}

/** يقرأ نبض الإمبراطورية الموحّد (المحفظة + الشركاء + يلا ستارت + رادار التجديد) في استعلامات متوازية خفيفة. */
export async function loadEmpirePulse(
  clubId: string,
  now: Date = new Date(),
): Promise<EmpirePulseSnapshot> {
  const db = getDb();
  const horizon = new Date(now.getTime() + DAYS_RADAR * MS_PER_DAY);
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
    walletTopupAlerts,
  ] = await Promise.all([
    queryWalletAndPartner(clubId),
    db.digitalEnrollment.count({
      where: activeEnrollment,
    }),
    db.digitalSupportCase.count({ where: { status: "open", enrollment: clubOfferFilter } }),
    countExpiringMemberships(db, clubId, now, DAYS_RADAR),
    // تجميد مفتوح: النهاية المخزَّنة لا تشمل رصيده، والفعلية تحتاج مقارنة عمودين لا يعبّر عنها هذا الشرط. فالعدد
    // تقريبي للمجمَّدين (14 يومًا كحد أقصى) ويصحّ عند إغلاق التجميد.
    db.digitalEnrollment.count({
      where: { ...activeEnrollment, expiresAt: { gt: now, lte: horizon } },
    }),
    db.order.count({ where: { clubId, status: "pending_payment" } }),
    countWalletTopupAlerts(db, clubId, new Date(now.getTime() - WALLET_ALERT_DAYS * MS_PER_DAY)),
  ]);

  return {
    ...financial,
    yallaStartActiveEnrollments,
    yallaStartOpenCases,
    expiringMemberships14d: expiringClub + expiringYallaStart,
    awaitingPaymentOrders: awaitingOrders,
    walletTopupAlerts,
  };
}
