/**
 * خطة استيراد الأسعار (القرار 174): تقرأ الكتالوج وتقرر لكل سطر ما يُفعل، ولا تكتب شيئًا. التطبيق في
 * `price-import-apply.ts` يعيد بناءها داخل معاملته. القواعد:
 * - سطر استُورد من قبل (سطر تدقيق `product_price_imported` بمفتاح الدفعة) لا يُمس أبدًا: ما غيّره المالك
 *   في اللوحة بعد أول تشغيل يبقى.
 * - المنتج القائم يُطابَق بنوعه ومدته السارية، ويبقى معرّفه واسمه ومزاياه وترتيبه. المؤرشف لا يدخل المطابقة.
 * - كل عرض أو كوبون قائم يغطي سطرًا يُكتب سعره يُذكر بالسعر المحصَّل معه (`price-import-promotions.ts`).
 * - لا مطابق ⇒ منتج جديد مسودة. أكثر من مطابق أو معرّف مأخوذ ⇒ السطر موقوف ويُذكر سببه.
 */
import type { CatalogProductDetail } from "./product-detail";
import { getCatalogProduct } from "./product-detail";
import type { ClubPriceLine, DigitalPriceLine, PriceImportData } from "./price-import-data";
import { linePromotions, type LinePromotions } from "./price-import-promotions";
import { listCatalogProducts, type CatalogProductRow } from "./read-products";
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";

export const PRICE_IMPORT_ACTION = "product_price_imported";

export interface DigitalOfferState {
  readonly versionId: string;
  readonly accessDays: number;
  readonly content: unknown;
  readonly priceMinor: number;
  readonly productId: string;
  readonly slug: string;
}

interface ExistingPlan<A extends string> {
  readonly id: string;
  readonly action: A;
  readonly line: ClubPriceLine;
  readonly product: CatalogProductDetail;
  /** نصوص تذكر الأشهر المجانية القديمة: للمالك أن يراجعها. */
  readonly notes: readonly string[];
}

interface ExistingTier<A extends string> {
  readonly id: string;
  readonly action: A;
  readonly line: DigitalPriceLine;
  readonly offer: DigitalOfferState;
}

export type PlannedLine =
  | { readonly id: string; readonly action: "done" }
  | { readonly id: string; readonly action: "blocked"; readonly reason: string }
  | { readonly id: string; readonly action: "create_plan"; readonly line: ClubPriceLine }
  | ExistingPlan<"reprice_plan">
  | ExistingPlan<"keep_plan">
  | {
      readonly id: string;
      readonly action: "create_tier";
      readonly line: DigitalPriceLine;
      readonly source: DigitalOfferState;
    }
  | ExistingTier<"reprice_tier">
  | ExistingTier<"keep_tier">;

export interface PriceImportPlan {
  readonly lines: readonly PlannedLine[];
  /** ما وُجد ولم يُتوقع، ولم يُمس. */
  readonly notes: readonly string[];
  /** العروض القائمة التي تغطي ما يُكتب سعره، بالسعر الذي يُحصَّل معها. */
  readonly promotions: readonly LinePromotions[];
}

export interface PlanContext {
  readonly db: Db | Tx;
  readonly clubId: string;
  readonly data: PriceImportData;
  readonly now: Date;
}

/** سطور هذه الدفعة التي استُوردت من قبل. */
async function importedLines({ db, clubId, data }: PlanContext): Promise<ReadonlySet<string>> {
  const rows = await db.auditLog.findMany({
    where: { clubId, entityType: "product", action: PRICE_IMPORT_ACTION },
    select: { data: true },
  });
  const lines = rows.map((row) => {
    const value = row.data as { importKey?: unknown; line?: unknown } | null;
    return value?.importKey === data.key && typeof value.line === "string" ? value.line : null;
  });
  return new Set(lines.filter((line) => line !== null));
}

async function slugTaken(db: Db | Tx, slug: string): Promise<boolean> {
  return (await db.product.count({ where: { slug } })) > 0;
}

const FREE_MONTHS = /مجان|هدي|free|bonus/iu;

/** نصوص تذكر الأشهر المجانية القديمة: تُذكر في الخطة ولا تُعاد كتابتها. */
function freeMonthMentions(product: CatalogProductDetail): string[] {
  const texts = [
    product.name.ar,
    product.name.en,
    product.summary.ar,
    product.summary.en,
    ...(product.currentVersion?.benefits ?? []).flatMap((benefit) => [benefit.ar, benefit.en]),
  ];
  return texts.filter((text) => FREE_MONTHS.test(text));
}

function sameDuration(product: CatalogProductRow, line: ClubPriceLine): boolean {
  const version = product.currentVersion;
  const duration = line.unit === "months" ? version?.durationMonths : version?.durationDays;
  return duration === line.count;
}

async function planClubLine(
  context: PlanContext,
  line: ClubPriceLine,
  products: readonly CatalogProductRow[],
): Promise<PlannedLine> {
  const id = `club:${line.unit}:${String(line.count)}`;
  const found = products.filter((product) => sameDuration(product, line));
  const [first] = found;
  if (found.length > 1) {
    const slugs = found.map((product) => product.slug).join("، ");
    return { id, action: "blocked", reason: `أكثر من منتج بهذه المدة: ${slugs}` };
  }
  if (first === undefined) {
    return (await slugTaken(context.db, line.slug))
      ? { id, action: "blocked", reason: `المعرّف ${line.slug} مستعمل لمنتج آخر` }
      : { id, action: "create_plan", line };
  }
  const product = await getCatalogProduct(context.db, context.clubId, first.id, context.now);
  const version = product?.currentVersion ?? null;
  if (product === undefined || version === null) {
    return { id, action: "blocked", reason: `تعذّرت قراءة ${first.slug}` };
  }
  const same = version.price.amountMinor === line.priceMinor && version.bonusMonths === 0;
  const notes = freeMonthMentions(product);
  return same
    ? { id, action: "keep_plan", line, product, notes }
    : { id, action: "reprice_plan", line, product, notes };
}

export async function currentOffers({
  db,
  clubId,
  data,
  now,
}: Omit<PlanContext, "data"> & { readonly data: Pick<PriceImportData, "ignoredDigitalSlugs"> }) {
  const rows = await db.digitalOffer.findMany({
    where: {
      version: {
        validFrom: { lte: now },
        OR: [{ validUntil: null }, { validUntil: { gt: now } }],
        product: {
          clubId,
          kind: "digital_program",
          status: { not: "archived" },
          slug: { notIn: [...data.ignoredDigitalSlugs] },
        },
      },
    },
    select: {
      versionId: true,
      accessDays: true,
      content: true,
      version: { select: { priceMinor: true, product: { select: { id: true, slug: true } } } },
    },
    orderBy: { versionId: "asc" },
  });
  return rows.map(
    (row): DigitalOfferState => ({
      versionId: row.versionId,
      accessDays: row.accessDays,
      content: row.content,
      priceMinor: row.version.priceMinor,
      productId: row.version.product.id,
      slug: row.version.product.slug,
    }),
  );
}

/** مصدر محتوى المدة الجديدة: عرض قائم، بشرط أن محتوى كل العروض القائمة واحد. */
function contentSource(offers: readonly DigitalOfferState[]): DigitalOfferState | string {
  const [first] = offers;
  if (first === undefined) {
    return "لا برنامج قائم يُنسخ محتواه";
  }
  const contents = new Set(offers.map((offer) => JSON.stringify(offer.content)));
  return contents.size === 1
    ? first
    : "محتوى البرامج القائمة مختلف: أنشئ المدة من اللوحة واختر المصدر";
}

async function planDigitalLine(
  context: PlanContext,
  line: DigitalPriceLine,
  offers: readonly DigitalOfferState[],
): Promise<PlannedLine> {
  const id = `digital:days:${String(line.accessDays)}`;
  const found = offers.filter((offer) => offer.accessDays === line.accessDays);
  const [offer] = found;
  if (found.length > 1) {
    const slugs = found.map((entry) => entry.slug).join("، ");
    return { id, action: "blocked", reason: `أكثر من برنامج بهذه المدة: ${slugs}` };
  }
  if (offer !== undefined) {
    return offer.priceMinor === line.priceMinor
      ? { id, action: "keep_tier", line, offer }
      : { id, action: "reprice_tier", line, offer };
  }
  const source = contentSource(offers);
  if (typeof source === "string") {
    return { id, action: "blocked", reason: source };
  }
  return (await slugTaken(context.db, line.slug))
    ? { id, action: "blocked", reason: `المعرّف ${line.slug} مستعمل لمنتج آخر` }
    : { id, action: "create_tier", line, source };
}

function unexpectedOffers(data: PriceImportData, offers: readonly DigitalOfferState[]): string[] {
  const known = new Set(data.digital.map((line) => line.accessDays));
  return offers
    .filter((offer) => !known.has(offer.accessDays))
    .map(
      (offer) =>
        `برنامج ${offer.slug} مدته ${String(offer.accessDays)} يومًا ليست في القائمة: لم يُمس`,
    );
}

export async function planPriceImport(context: PlanContext): Promise<PriceImportPlan> {
  const { db, clubId, data, now } = context;
  const imported = await importedLines(context);
  const plans = (await listCatalogProducts(db, clubId, "membership", now)).filter(
    (product) => product.status !== "archived",
  );
  const offers = await currentOffers(context);
  const lines: PlannedLine[] = [];
  for (const line of data.club) {
    lines.push(await planClubLine(context, line, plans));
  }
  for (const line of data.digital) {
    lines.push(await planDigitalLine(context, line, offers));
  }
  const planned = lines.map(
    (line): PlannedLine => (imported.has(line.id) ? { id: line.id, action: "done" } : line),
  );
  return {
    lines: planned,
    notes: unexpectedOffers(data, offers),
    promotions: await linePromotions(context, planned),
  };
}
