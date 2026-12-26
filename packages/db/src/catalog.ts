import {
  isSellable,
  listingPrice,
  money,
  type ListingContext,
  type MembershipPass,
  type MembershipPlan,
  type MembershipStartRule,
} from "@masar/domain";
import type { Db } from "./client";
import { loadListingContext } from "./commerce/listing";
import type { Prisma } from "./generated/prisma/client";

/** شكل الاستعلام: المنتج مع نسخته السارية الأحدث ومزاياها. */
function currentVersionQuery(now: Date) {
  return {
    where: {
      validFrom: { lte: now },
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    // قيد القاعدة يمنع تداخل النسخ، فالسارية واحدة على الأكثر؛ الترتيب يبقى حتميًا احتياطًا
    orderBy: [{ validFrom: "desc" }, { id: "desc" }],
    take: 1,
    include: { benefits: { orderBy: { sortOrder: "asc" } } },
  } satisfies Prisma.Product$versionsArgs;
}

type ProductRow = Awaited<ReturnType<typeof findMembershipRows>>[number];

function findMembershipRows(db: Db, now: Date, clubId?: string) {
  return db.product.findMany({
    where: { kind: "membership", status: "active", ...(clubId === undefined ? {} : { clubId }) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { versions: currentVersionQuery(now) },
  });
}

/** منتج لا يُباع الآن (`isSellable`: بلا نسخة سارية، أو اشتراك بلا مدة) ليس معروضًا: لا يظهر. */
function toPlan(row: ProductRow, context: ListingContext | null): MembershipPlan | undefined {
  const version = row.versions[0] ?? null;
  const sellable = isSellable({ status: row.status, kind: row.kind, currentVersion: version });
  if (version === null || !sellable) {
    return undefined;
  }
  const { durationMonths } = version;
  if (durationMonths === null) {
    return undefined;
  }
  const listed = listingPrice(
    {
      productId: row.id,
      kind: "membership",
      listPrice: money(version.priceMinor, version.currency),
      paidMonths: durationMonths,
      paidDays: null,
    },
    context,
  );
  return {
    slug: row.slug,
    name: { ar: row.nameAr, en: row.nameEn },
    tier: row.tierAr === null || row.tierEn === null ? null : { ar: row.tierAr, en: row.tierEn },
    summary: { ar: row.summaryAr, en: row.summaryEn },
    price: listed.price,
    ...(listed.discount === null ? {} : { discount: listed.discount }),
    paidMonths: durationMonths,
    bonusMonths: version.bonusMonths,
    benefits: version.benefits.map((benefit) => ({ ar: benefit.labelAr, en: benefit.labelEn })),
  };
}

/**
 * الباقات بسعرها المحصَّل الآن (القرار 167): سياق العروض التلقائية يُحمَّل مرة واحدة لكل نادٍ في القائمة
 * (الموقع العام نادٍ واحد)، ثم يُسعَّر كل صف بدالة المجال بلا استعلام آخر.
 */
async function toPlans(db: Db, rows: readonly ProductRow[], now: Date): Promise<MembershipPlan[]> {
  const contexts = await listingContexts(db, rows, now);
  return rows
    .map((row) => toPlan(row, contexts.get(row.clubId) ?? null))
    .filter((plan) => plan !== undefined);
}

/** تذكرة بالأيام تُباع الآن (القرار 174)، أو undefined لباقة أشهر أو لما لا يُباع. */
function toPass(
  row: ProductRow,
  context: ListingContext | null,
  startRule: MembershipStartRule | null,
): MembershipPass | undefined {
  const version = row.versions[0] ?? null;
  const paidDays = version?.durationDays ?? null;
  if (version === null || paidDays === null) {
    return undefined;
  }
  if (!isSellable({ status: row.status, kind: row.kind, currentVersion: version })) {
    return undefined;
  }
  const listPrice = money(version.priceMinor, version.currency);
  const listed = listingPrice(
    { productId: row.id, kind: "membership", listPrice, paidMonths: null, paidDays },
    context,
  );
  return {
    slug: row.slug,
    name: { ar: row.nameAr, en: row.nameEn },
    summary: { ar: row.summaryAr, en: row.summaryEn },
    price: listed.price,
    ...(listed.discount === null ? {} : { discount: listed.discount }),
    paidDays,
    benefits: version.benefits.map((benefit) => ({ ar: benefit.labelAr, en: benefit.labelEn })),
    startRule,
  };
}

/** سياق العروض التلقائية لكل نادٍ في القائمة، محمَّلًا مرة واحدة. */
async function listingContexts(db: Db, rows: readonly ProductRow[], now: Date) {
  const contexts = new Map<string, ListingContext | null>();
  for (const clubId of new Set(rows.map((row) => row.clubId))) {
    const productIds = rows.filter((row) => row.clubId === clubId).map((row) => row.id);
    contexts.set(clubId, await loadListingContext(db, clubId, productIds, now));
  }
  return contexts;
}

/**
 * تذاكر الدخول المعروضة للبيع الآن (يوم، أسبوع)، بترتيب العرض وبسعرها المحصَّل (القرار 167). قائمة مستقلة
 * عن `listMembershipPlans`: التذكرة لا تدخل مقارنة شهرية ولا «الأوفر».
 */
export async function listMembershipPasses(db: Db, now: Date): Promise<MembershipPass[]> {
  const rows = (await findMembershipRows(db, now)).filter(
    (row) => (row.versions[0]?.durationDays ?? null) !== null,
  );
  if (rows.length === 0) {
    return [];
  }
  const contexts = await listingContexts(db, rows, now);
  const clubs = await db.club.findMany({
    where: { id: { in: [...new Set(rows.map((row) => row.clubId))] } },
    select: { id: true, membershipStartRule: true },
  });
  const rules = new Map(clubs.map((club) => [club.id, club.membershipStartRule]));
  return rows
    .map((row) => toPass(row, contexts.get(row.clubId) ?? null, rules.get(row.clubId) ?? null))
    .filter((pass) => pass !== undefined);
}

/** الباقات المعروضة للبيع الآن، بترتيب العرض. */
export async function listMembershipPlans(db: Db, now: Date): Promise<MembershipPlan[]> {
  return toPlans(db, await findMembershipRows(db, now), now);
}

/** المعرّف النصي لمنتج بمعرّفه (أيًّا كانت حالته: الباقة المؤرشفة لها رابط صار 404)، أو null. */
export async function findProductSlug(db: Db, productId: string): Promise<string | null> {
  const row = await db.product.findUnique({ where: { id: productId }, select: { slug: true } });
  return row?.slug ?? null;
}

/** معرّف باقة معروضة ولحظة آخر تغيير حقيقي فيها. */
export interface PlanModified {
  readonly slug: string;
  readonly modifiedAt: Date;
}

/**
 * آخر تغيير لكل باقة معروضة للبيع الآن، بترتيب العرض: الأحدث بين تعديل المنتج (اسمه ووصفه ومزاياه
 * وحالته) وبدء سريان نسخته الحالية أو إنشائها (سعر أو مدة جديدان). هذا `lastmod` خريطة الموقع: تاريخ
 * تغيّر فعلي في الصفحة، لا لحظة الطلب.
 */
export async function listMembershipPlanDates(db: Db, now: Date): Promise<PlanModified[]> {
  const rows = await findMembershipRows(db, now);
  return rows.flatMap((row) => {
    const version = row.versions[0];
    if (version === undefined || toPlan(row, null) === undefined) {
      return [];
    }
    const latest = Math.max(
      row.updatedAt.getTime(),
      version.validFrom.getTime(),
      version.createdAt.getTime(),
    );
    return [{ slug: row.slug, modifiedAt: new Date(latest) }];
  });
}

/**
 * الباقات المعروضة للبيع الآن من نادٍ واحد: ما تقارن به اللوحة («الأكثر قيمة» والمعاينة)، فلا تقرأ
 * لوحة نادٍ باقات نادٍ آخر. الموقع العام نادٍ واحد، فالنتيجة فيه هي `listMembershipPlans` نفسها.
 */
export async function listClubMembershipPlans(
  db: Db,
  clubId: string,
  now: Date,
): Promise<MembershipPlan[]> {
  return toPlans(db, await findMembershipRows(db, now, clubId), now);
}
