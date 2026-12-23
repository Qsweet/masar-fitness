import "server-only";
import { getDb } from "@/server/db";
import { activeDigitalEnrollmentWhere, countAwaitingPayment } from "@masar/db";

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
  ] = await Promise.all([
    queryWalletAndPartner(clubId),
    db.digitalEnrollment.count({
      where: activeEnrollment,
    }),
    db.digitalSupportCase.count({ where: { status: "open", enrollment: clubOfferFilter } }),
    db.membership.count({
      where: { clubId, status: "active", endsOn: { gte: now, lte: horizon } },
    }),
    // تجميد مفتوح: النهاية المخزَّنة لا تشمل رصيده، والفعلية تحتاج مقارنة عمودين لا يعبّر عنها هذا الشرط. فالعدد
    // تقريبي للمجمَّدين (14 يومًا كحد أقصى) ويصحّ عند إغلاق التجميد.
    db.digitalEnrollment.count({
      where: { ...activeEnrollment, expiresAt: { gt: now, lte: horizon } },
    }),
    // العدّ نفسه الذي يعرضه الشريط الجانبي وبطاقة المؤشر: المعلّق الذي بلغ مهلته ليس منتظرًا
    countAwaitingPayment(db, clubId, now),
  ]);

  return {
    ...financial,
    yallaStartActiveEnrollments,
    yallaStartOpenCases,
    expiringMemberships14d: expiringClub + expiringYallaStart,
    awaitingPaymentOrders: awaitingOrders,
  };
}
