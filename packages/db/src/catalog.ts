import { isSellable, money, type MembershipPlan } from "@masar/domain";
import type { Db } from "./client";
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
function toPlan(row: ProductRow): MembershipPlan | undefined {
  const version = row.versions[0] ?? null;
  const sellable = isSellable({ status: row.status, kind: row.kind, currentVersion: version });
  if (version === null || !sellable) {
    return undefined;
  }
  const { durationMonths } = version;
  if (durationMonths === null) {
    return undefined;
  }
  return {
    slug: row.slug,
    name: { ar: row.nameAr, en: row.nameEn },
    tier: row.tierAr === null || row.tierEn === null ? null : { ar: row.tierAr, en: row.tierEn },
    summary: { ar: row.summaryAr, en: row.summaryEn },
    price: money(version.priceMinor, version.currency),
    paidMonths: durationMonths,
    bonusMonths: version.bonusMonths,
    benefits: version.benefits.map((benefit) => ({ ar: benefit.labelAr, en: benefit.labelEn })),
  };
}

/** الباقات المعروضة للبيع الآن، بترتيب العرض. */
export async function listMembershipPlans(db: Db, now: Date): Promise<MembershipPlan[]> {
  const rows = await findMembershipRows(db, now);
  return rows.map(toPlan).filter((plan) => plan !== undefined);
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
    if (version === undefined || toPlan(row) === undefined) {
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
  const rows = await findMembershipRows(db, now, clubId);
  return rows.map(toPlan).filter((plan) => plan !== undefined);
}
