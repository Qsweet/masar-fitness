/**
 * ما تعرضه صفحة الخدمة للزائر (القرار 181): الباقات الجاهزة للبيع وحدها ومدربوها المنشورون. الجاهزية من
 * بوابة البيع نفسها (`loadServiceSaleReadiness`)، والسعر من محرك التسعير الذي يكتب الطلب (`listingPrice`).
 */
import {
  coversLine,
  customerBookingFrom,
  isSellable,
  listingPrice,
  money,
  type HoursSetting,
  type ListedProduct,
  type ListingContext,
  type LocalizedText,
  type Money,
  type PriceDiscount,
  type ServiceCategory,
  type ServiceOfferTerms,
  type SlideImage,
} from "@masar/domain";
import type { Db } from "../client";
import { loadListingContext } from "../commerce/listing";
import { sellableVersion, versionsAt } from "../commerce/load-catalog";
import { assetOf } from "../content/media";
import { offerTermsOf } from "./entitlement-read";
import { loadServiceSaleReadiness } from "./sale-readiness";
import { listBookableSlots } from "./slots";

export interface OfferingsQuery {
  readonly category: ServiceCategory;
  /** إعداد `club.hours` المنشور. */
  readonly facilityHours: HoursSetting;
  readonly termsPublished: boolean;
  readonly now: Date;
}

export interface ServiceOffering {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly summary: LocalizedText;
  readonly terms: ServiceOfferTerms;
  /** ما يدفعه زائر مجهول الآن، شامل الضريبة. */
  readonly price: Money;
  /** عرض تلقائي حقيقي ينزل بالسعر؛ بلا عرض لا سعر مشطوب. */
  readonly discount: PriceDiscount | null;
  /** سعر من ثبتت عضويته، أو null حين لا سعر للأعضاء أو لا ينزل عن السعر المعلن. */
  readonly memberPrice: Money | null;
}

/** النسخة السارية بباقتها كاملة، بتعريف السريان الواحد. */
function versionsWithOffer(now: Date) {
  const current = versionsAt(now);
  return { ...current, select: { ...current.select, serviceOffer: true as const } };
}

async function findActiveServices(db: Db, query: OfferingsQuery) {
  const rows = await db.product.findMany({
    where: { kind: "service", status: "active" },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      clubId: true,
      slug: true,
      kind: true,
      status: true,
      nameAr: true,
      nameEn: true,
      summaryAr: true,
      summaryEn: true,
      versions: versionsWithOffer(query.now),
    },
  });
  return rows.filter((row) => row.versions[0]?.serviceOffer?.category === query.category);
}

type ServiceRow = Awaited<ReturnType<typeof findActiveServices>>[number];

async function isReady(db: Db, slug: string, query: OfferingsQuery): Promise<boolean> {
  const { facilityHours, termsPublished, now } = query;
  const readiness = await loadServiceSaleReadiness(db, {
    slug,
    facilityHours,
    termsPublished,
    now,
  });
  return readiness?.gaps.length === 0;
}

/** سعر العضو حين يوجد عرض أعضاء على هذه الخدمة وينزل عن السعر المعلن. */
function memberPriceOf(
  product: ListedProduct,
  context: ListingContext | null,
  publicPrice: Money,
): Money | null {
  const hasMemberOffer = context?.automatic.some(
    ({ rule }) => rule.audience === "active_member" && coversLine(rule.scope, product),
  );
  if (context === null || hasMemberOffer !== true) {
    return null;
  }
  const { price } = listingPrice(product, { ...context, activeMember: true });
  return price.amountMinor < publicPrice.amountMinor ? price : null;
}

function toOffering(row: ServiceRow, context: ListingContext | null): ServiceOffering | undefined {
  const version = row.versions[0];
  const offer = version?.serviceOffer ?? null;
  const currentVersion = sellableVersion(version ?? null);
  if (version === undefined || offer === null) {
    return undefined;
  }
  if (!isSellable({ status: row.status, kind: row.kind, currentVersion })) {
    return undefined;
  }
  const product: ListedProduct = {
    productId: row.id,
    kind: "service",
    listPrice: money(version.priceMinor, version.currency),
    paidMonths: null,
    paidDays: null,
  };
  const { price, discount } = listingPrice(product, context);
  return {
    slug: row.slug,
    name: { ar: row.nameAr, en: row.nameEn },
    summary: { ar: row.summaryAr, en: row.summaryEn },
    terms: offerTermsOf(offer),
    price,
    discount,
    memberPrice: memberPriceOf(product, context, price),
  };
}

/** باقات الفئة الجاهزة للبيع الآن، بترتيب اللوحة. باقة ينقصها شيء لا تظهر. */
export async function listServiceOfferings(
  db: Db,
  query: OfferingsQuery,
): Promise<readonly ServiceOffering[]> {
  const offerings: ServiceOffering[] = [];
  for (const row of await findActiveServices(db, query)) {
    if (await isReady(db, row.slug, query)) {
      const context = await loadListingContext(db, row.clubId, [row.id], query.now);
      const offering = toOffering(row, context);
      offerings.push(...(offering === undefined ? [] : [offering]));
    }
  }
  return offerings;
}

export interface PublicCoach {
  readonly id: string;
  readonly name: LocalizedText;
  readonly bio: LocalizedText;
  readonly certificates: readonly string[];
  readonly photo: SlideImage | null;
}

/** المدربون المنشورون لفئة: المفعّلون وحدهم، بملفهم العام وحده. */
export async function listPublicCoaches(
  db: Db,
  category: ServiceCategory,
): Promise<readonly PublicCoach[]> {
  const rows = await db.serviceCoach.findMany({
    where: { category, active: true },
    orderBy: [{ nameAr: "asc" }, { id: "asc" }],
    select: {
      id: true,
      nameAr: true,
      nameEn: true,
      bioAr: true,
      bioEn: true,
      certificates: true,
      photo: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    name: { ar: row.nameAr, en: row.nameEn },
    bio: { ar: row.bioAr, en: row.bioEn },
    certificates: row.certificates,
    photo: row.photo === null ? null : assetOf(row.photo),
  }));
}

const NEXT_SLOT_WINDOW_MS = 1_209_600_000; // 14 يومًا

/** أقرب موعد يُحجز الآن لكل مدرب، بقواعد الحجز نفسها. مدرب بلا موعد قريب لا يُذكر. */
export async function nextSlotByCoach(
  db: Db,
  query: Pick<OfferingsQuery, "category" | "facilityHours" | "now">,
): Promise<ReadonlyMap<string, Date>> {
  const { category, facilityHours, now } = query;
  const coach = await db.serviceCoach.findFirst({
    where: { category, active: true },
    select: { clubId: true },
  });
  const slots =
    coach === null
      ? []
      : await listBookableSlots(db, {
          clubId: coach.clubId,
          category,
          facilityHours,
          from: customerBookingFrom(now),
          until: new Date(now.getTime() + NEXT_SLOT_WINDOW_MS),
        });
  const next = new Map<string, Date>();
  for (const slot of slots) {
    if (!next.has(slot.coach.id)) {
      next.set(slot.coach.id, slot.startsAt);
    }
  }
  return next;
}

/** شروط باقة خدمة بمعرّفها النصي من نسختها السارية، أو null لغير الخدمة. لصفحة الشراء قبل الدفع. */
export async function findServicePackage(
  db: Db,
  slug: string,
  now: Date,
): Promise<ServiceOfferTerms | null> {
  const row = await db.product.findFirst({
    where: { slug, kind: "service", status: "active" },
    select: { versions: versionsWithOffer(now) },
  });
  const offer = row?.versions[0]?.serviceOffer ?? null;
  return offer === null ? null : offerTermsOf(offer);
}
