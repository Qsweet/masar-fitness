/**
 * خطة إطلاق باقات 2027 (القرار 186): تقرأ وتقرر ولا تكتب. `plans-launch-apply.ts` يعيد بناءها داخل معاملته.
 * - خطوة خُتمت من قبل بمفتاح الإطلاق لا تعود: ما غيّره المالك أو أخفاه بعدها يبقى.
 * - لا يُكتب إلا الفارغ أو ما بقي على قيمته الأولى. ما كتبه المالك يُذكر ولا يُمس.
 * - سعر غير سعر القائمة، أو منتج ناقص، أو محتوى مختلف: رفض للتشغيل كله قبل أي كتابة.
 */
import type { LocalizedText, ProductIdentity } from "@masar/domain";
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";
import type { LaunchProduct, PlansLaunchData } from "./plans-launch-data";
import { planOrder } from "./plans-launch-order";
import { launchPromotions } from "./plans-launch-promotions";
import { currentOffers, type DigitalOfferState } from "./price-import";
import type { LinePromotions } from "./price-import-promotions";
import { getCatalogProduct, type CatalogProductDetail } from "./product-detail";
import { listCatalogProducts } from "./read-products";

export const PLANS_LAUNCH_ACTION = "plans_launch_step";

export interface OrderMove {
  readonly product: CatalogProductDetail;
  readonly sortOrder: number;
}

export type LaunchStep =
  | { readonly id: string; readonly action: "done" }
  | { readonly id: string; readonly action: "keep"; readonly reason: string }
  | {
      readonly id: string;
      readonly action: "publish";
      readonly product: CatalogProductDetail;
      readonly line: LaunchProduct;
      /** الملخص بعد ملء الفارغ منه. */
      readonly summary: LocalizedText;
      /** المزايا التي تُكتب، أو null إن لم يُكتب شيء. */
      readonly benefits: readonly LocalizedText[] | null;
    }
  | {
      /** منشورة بلا مزايا: تُملأ وحدها، ولا شيء غيرها يُكتب. */
      readonly id: string;
      readonly action: "benefits";
      readonly product: CatalogProductDetail;
      readonly benefits: readonly LocalizedText[];
    }
  | { readonly id: string; readonly action: "hide"; readonly product: CatalogProductDetail }
  | {
      readonly id: string;
      readonly action: "rename";
      readonly product: CatalogProductDetail;
      readonly nameAr: string;
    }
  | { readonly id: string; readonly action: "order"; readonly moves: readonly OrderMove[] };

export interface PlansLaunchPlan {
  readonly steps: readonly LaunchStep[];
  /** أسباب الرفض بالعربية؛ ما دام أحدها قائمًا لا يُكتب شيء. */
  readonly refusals: readonly string[];
  /** العروض القائمة على ما يُنشر، بالسعر المحصَّل معها: تُراجع قبل التنفيذ. */
  readonly promotions: readonly LinePromotions[];
  /** عروض المالك على المنشور من قبل: تُذكر بمعرّف المنتج النصي ولا توقف شيئًا. */
  readonly otherPromotions: readonly LinePromotions[];
}

export interface LaunchContext {
  readonly db: Db | Tx;
  readonly clubId: string;
  readonly data: PlansLaunchData;
  readonly now: Date;
}

export interface LaunchCatalog {
  readonly products: ReadonlyMap<string, CatalogProductDetail>;
  readonly offers: ReadonlyMap<string, DigitalOfferState>;
  readonly done: ReadonlySet<string>;
}

async function doneSteps({ db, clubId, data }: LaunchContext): Promise<ReadonlySet<string>> {
  const rows = await db.auditLog.findMany({
    where: { clubId, entityType: "club", action: PLANS_LAUNCH_ACTION },
    select: { data: true },
  });
  const steps = rows.map((row) => {
    const value = row.data as { launchKey?: unknown; step?: unknown } | null;
    return value?.launchKey === data.key && typeof value.step === "string" ? value.step : null;
  });
  return new Set(steps.filter((step) => step !== null));
}

async function loadCatalog(context: LaunchContext): Promise<LaunchCatalog> {
  const { db, clubId, now } = context;
  const rows = [
    ...(await listCatalogProducts(db, clubId, "membership", now)),
    ...(await listCatalogProducts(db, clubId, "digital_program", now)),
  ];
  const products = new Map<string, CatalogProductDetail>();
  for (const row of rows) {
    const product = await getCatalogProduct(db, clubId, row.id, now);
    if (product !== undefined) {
      products.set(product.slug, product);
    }
  }
  const offers = await currentOffers(context);
  return {
    products,
    offers: new Map(offers.map((offer) => [offer.slug, offer])),
    done: await doneSteps(context),
  };
}

const MINOR_PER_SAR = 100;
const sar = (minor: number): string => (minor / MINOR_PER_SAR).toFixed(2);

function sameDuration(
  line: LaunchProduct,
  product: CatalogProductDetail,
  offer: DigitalOfferState | undefined,
): boolean {
  if (line.kind === "digital_program") {
    return offer?.accessDays === line.count;
  }
  const version = product.currentVersion;
  return (line.unit === "months" ? version?.durationMonths : version?.durationDays) === line.count;
}

/** ما يمنع نشر مسودة، بالعربية؛ null = لا مانع. حواجز النشر نفسها يفحصها `setProductStatus`. */
function draftRefusal(line: LaunchProduct, catalog: LaunchCatalog): string | null {
  const product = catalog.products.get(line.slug);
  if (product?.kind !== line.kind) {
    return `${line.slug}: غير موجود في كتالوج النادي. شغّل prices:import أولًا.`;
  }
  if (keepReason(line, catalog) !== null) {
    return null;
  }
  if (!sameDuration(line, product, catalog.offers.get(line.slug))) {
    return `${line.slug}: مدته الحالية ليست مدة قائمة 2027. صحّحها من اللوحة ثم أعد التشغيل.`;
  }
  const price = product.currentVersion?.price.amountMinor ?? 0;
  return price === line.priceMinor
    ? null
    : `${line.slug}: السعر الحالي ${sar(price)} وسعر قائمة 2027 هو ${sar(line.priceMinor)}. صحّحه من اللوحة ثم أعد التشغيل.`;
}

/** الملخص يقول إن المحتوى واحد في كل المدد: يُفحص على ما يُنشر ومعه برنامج الشهر القائم. */
function contentRefusal(data: PlansLaunchData, catalog: LaunchCatalog): string[] {
  const slugs = data.products.filter((line) => line.kind === "digital_program");
  const shown = [data.rename.slug, ...slugs.map((line) => line.slug)].flatMap(
    (slug) => catalog.offers.get(slug) ?? [],
  );
  return new Set(shown.map((offer) => JSON.stringify(offer.content))).size > 1
    ? [`محتوى برامج يلا ستارت مختلف بين المدد: ${shown.map((offer) => offer.slug).join("، ")}.`]
    : [];
}

/** مزايا باقة 3 أشهر التي تصح لهذه المدة، بترتيبها ونصها بلغتيها. */
function benefitsFor(
  line: LaunchProduct,
  product: CatalogProductDetail,
  data: PlansLaunchData,
  catalog: LaunchCatalog,
): readonly LocalizedText[] | null {
  const current = product.currentVersion?.benefits ?? [];
  if (line.benefits.length === 0 || current.length > 0) {
    return null;
  }
  const source = [...catalog.products.values()].find(
    ({ kind, status, currentVersion }) =>
      kind === "membership" &&
      status === "active" &&
      currentVersion?.durationMonths === data.benefitsFrom,
  );
  const benefits = (source?.currentVersion?.benefits ?? []).filter((benefit) =>
    line.benefits.includes(benefit.ar),
  );
  return benefits.length === 0 ? null : benefits;
}

/** لا تُنشر مدة ثانية بجانب مدة مثلها نشرها المالك بمعرّف آخر. */
function publishedTwin(line: LaunchProduct, catalog: LaunchCatalog): string | undefined {
  return [...catalog.products.values()].find(
    (product) =>
      product.kind === line.kind &&
      product.status === "active" &&
      product.slug !== line.slug &&
      sameDuration(line, product, catalog.offers.get(product.slug)),
  )?.slug;
}

/** لماذا تبقى الباقة كما هي؛ null = مسودة تُنشر. */
function keepReason(line: LaunchProduct, catalog: LaunchCatalog): string | null {
  const product = catalog.products.get(line.slug);
  if (product === undefined) {
    return "غير موجودة";
  }
  if (product.status === "archived") {
    return "مؤرشفة بقرار من اللوحة: لا تغيير";
  }
  if (product.status === "active") {
    const price = product.currentVersion?.price.amountMinor ?? 0;
    const differs =
      price === line.priceMinor
        ? ""
        : `، وسعرها ${sar(price)} غير سعر قائمة 2027 (${sar(line.priceMinor)})`;
    return `منشورة من قبل: لا تغيير${differs}`;
  }
  const twin = publishedTwin(line, catalog);
  return twin === undefined ? null : `المدة نفسها منشورة في ${twin}: لم تُنشر`;
}

function planDraft(line: LaunchProduct, data: PlansLaunchData, catalog: LaunchCatalog): LaunchStep {
  const id = `publish:${line.slug}`;
  const product = catalog.products.get(line.slug);
  const reason = keepReason(line, catalog);
  if (product?.status === "active") {
    const benefits = benefitsFor(line, product, data, catalog);
    return benefits === null
      ? { id, action: "keep", reason: reason ?? "" }
      : { id, action: "benefits", product, benefits };
  }
  if (product === undefined || reason !== null) {
    return { id, action: "keep", reason: reason ?? "" };
  }
  const summary = {
    ar: product.summary.ar.trim() === "" ? line.summary.ar : product.summary.ar,
    en: product.summary.en.trim() === "" ? line.summary.en : product.summary.en,
  };
  const benefits = benefitsFor(line, product, data, catalog);
  return { id, action: "publish", product, line, summary, benefits };
}

/** الإخفاء ما دام التعارض قائمًا: 42 يومًا بسعر الشهر نفسه، والشهر معروض. */
function planHide(data: PlansLaunchData, catalog: LaunchCatalog): LaunchStep {
  const { hide, rename } = data;
  const id = `hide:${hide.slug}`;
  const product = catalog.products.get(hide.slug);
  if (product?.status !== "active") {
    return { id, action: "keep", reason: "غير معروض: لا تغيير" };
  }
  const offer = catalog.offers.get(hide.slug);
  const month = catalog.offers.get(rename.slug);
  const conflicting =
    offer?.accessDays === hide.accessDays &&
    offer.priceMinor === hide.priceMinor &&
    month?.priceMinor === hide.priceMinor &&
    catalog.products.get(rename.slug)?.status === "active";
  return conflicting
    ? { id, action: "hide", product }
    : { id, action: "keep", reason: "سعره أو مدته تغيّر، أو الشهر غير معروض: لم يُخفَ" };
}

function planRenames(data: PlansLaunchData, catalog: LaunchCatalog): LaunchStep[] {
  const { rename, clubName } = data;
  const id = `rename:${rename.slug}`;
  const month = catalog.products.get(rename.slug);
  const isDefault =
    month?.name.ar === rename.from &&
    catalog.offers.get(rename.slug)?.accessDays === rename.accessDays;
  const program: LaunchStep = isDefault
    ? { id, action: "rename", product: month, nameAr: rename.to }
    : { id, action: "keep", reason: `اسمه «${month?.name.ar ?? "غير موجود"}»: لم يُغيَّر` };
  const club = [...catalog.products.values()]
    .filter((product) => product.kind === "membership" && product.name.ar === clubName.from)
    .map(
      (product): LaunchStep => ({
        id: `rename:${product.slug}`,
        action: "rename",
        product,
        nameAr: clubName.to,
      }),
    );
  return [program, ...club];
}

/** هوية المنتج كما هي مع ما يتغير منها. */
export function identityWith(
  product: CatalogProductDetail,
  changes: Partial<ProductIdentity>,
): ProductIdentity {
  const { name, summary, tier, sortOrder } = product;
  return { name, summary, tier, sortOrder, ...changes };
}

export async function planPlansLaunch(context: LaunchContext): Promise<PlansLaunchPlan> {
  const { data } = context;
  const catalog = await loadCatalog(context);
  const pending = data.products.filter((line) => !catalog.done.has(`publish:${line.slug}`));
  const planned = [
    ...data.products.map((line) => planDraft(line, data, catalog)),
    await planOrder(context, catalog),
    planHide(data, catalog),
    ...planRenames(data, catalog),
  ];
  const steps = planned.map(
    (step): LaunchStep => (catalog.done.has(step.id) ? { id: step.id, action: "done" } : step),
  );
  return {
    steps,
    refusals: [
      ...pending.map((line) => draftRefusal(line, catalog)).filter((reason) => reason !== null),
      ...(pending.length === 0 ? [] : contentRefusal(data, catalog)),
    ],
    ...(await launchPromotions(context, catalog, steps)),
  };
}
