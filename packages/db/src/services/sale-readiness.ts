/**
 * حقائق بوابة بيع الخدمة من القاعدة (القرار 178)، والقرار في المجال (`serviceSaleGaps`). تُقرأ عند التسعير
 * وعند إنشاء الطلب، وتعرض اللوحة قائمتها كما هي.
 */
import {
  customerBookingFrom,
  isWithinVenueHours,
  serviceSaleGaps,
  serviceValidUntil,
  type HoursSetting,
  type ServiceCategory,
  type ServiceSaleFacts,
  type ServiceSaleGap,
} from "@masar/domain";
import type { Db } from "../client";
import { categoryOf, packageOfOffer } from "./entitlement-read";
import { getRehabLicence, loadVenueRules } from "./settings";

export interface SaleReadinessQuery {
  readonly slug: string;
  /** إعداد `club.hours` المنشور. */
  readonly facilityHours: HoursSetting;
  /** الشروط وسياسة الاسترجاع منشورتان، فتُفرض الموافقة عليهما. */
  readonly termsPublished: boolean;
  readonly now: Date;
}

export interface ServiceSaleReadiness {
  readonly productId: string;
  readonly clubId: string;
  /** ما ينقص ليُباع؛ فارغة = جاهز. */
  readonly gaps: readonly ServiceSaleGap[];
}

/** مقاعد شاغرة يستطيع مشتري اليوم حجزها قبل نهاية صلاحيته. */
async function bookableSeats(
  db: Db,
  scope: { clubId: string; category: ServiceCategory; validityDays: number },
  query: SaleReadinessQuery,
): Promise<number> {
  const rows = await db.serviceSlot.findMany({
    where: {
      clubId: scope.clubId,
      category: scope.category,
      status: "open",
      startsAt: {
        gte: customerBookingFrom(query.now),
        lt: serviceValidUntil(query.now, scope.validityDays),
      },
      coach: { active: true },
      // الممتلئ يُستبعد في القاعدة: شهر محجوز في أوله لا يخفي ما بعده
      bookedCount: { lt: db.serviceSlot.fields.capacity },
      fullCapacity: null,
    },
    select: { startsAt: true, endsAt: true, capacity: true, bookedCount: true },
  });
  const venue = await loadVenueRules(db, scope.clubId, query.facilityHours);
  return rows
    .filter((row) => isWithinVenueHours({ ...row, category: scope.category }, venue))
    .reduce((seats, row) => seats + Math.max(row.capacity - row.bookedCount, 0), 0);
}

interface OfferRow {
  category: string;
  sessions: number | null;
  freeSessions: number;
  daysPerWeek: number | null;
  sessionMinutes: number;
  validityDays: number;
}

/** ما يتوقف على الباقة: شكلها، ومدربو فئتها المفعّلون، ومقاعدها الشاغرة. بلا باقة لا شيء منها. */
async function offerFacts(
  db: Db,
  clubId: string,
  row: OfferRow | null,
  query: SaleReadinessQuery,
): Promise<Pick<ServiceSaleFacts, "offer" | "activeCoaches" | "bookableSeats">> {
  if (row === null) {
    return { offer: null, activeCoaches: 0, bookableSeats: 0 };
  }
  const category = categoryOf(row.category);
  const { validityDays } = row;
  return {
    offer: {
      category,
      package: packageOfOffer(row),
      sessionMinutes: row.sessionMinutes,
      validityDays,
    },
    activeCoaches: await db.serviceCoach.count({ where: { clubId, category, active: true } }),
    bookableSeats: await bookableSeats(db, { clubId, category, validityDays }, query),
  };
}

/** null: لا منتج خدمة فعّال بهذا الاسم. */
export async function loadServiceSaleReadiness(
  db: Db,
  query: SaleReadinessQuery,
): Promise<ServiceSaleReadiness | null> {
  const product = await db.product.findFirst({
    where: { slug: query.slug, kind: "service", status: "active" },
    select: {
      id: true,
      clubId: true,
      versions: {
        where: {
          validFrom: { lte: query.now },
          OR: [{ validUntil: null }, { validUntil: { gt: query.now } }],
        },
        select: { priceMinor: true, serviceOffer: true },
      },
    },
  });
  if (product === null) {
    return null;
  }
  const version = product.versions[0];
  const { clubId } = product;
  const facts: ServiceSaleFacts = {
    priceMinor: version?.priceMinor ?? null,
    ...(await offerFacts(db, clubId, version?.serviceOffer ?? null, query)),
    termsPublished: query.termsPublished,
    rehabLicenceConfirmed: (await getRehabLicence(db, clubId)) !== null,
  };
  return { productId: product.id, clubId, gaps: serviceSaleGaps(facts) };
}
