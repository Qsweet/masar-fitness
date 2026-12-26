/**
 * تطبيق استيراد الأسعار في معاملة واحدة (القرار 174)، بدوال إدارة الكتالوج نفسها لا SQL مباشر: كل كتابة
 * بأقفالها وسطر تدقيقها، ثم سطر `product_price_imported` يختم السطر فلا يُستورد ثانية. أي رفض يتراجع عن
 * الدفعة كلها. لا أرشفة ولا مساس بطلب سابق: السعر الجديد نسخة جديدة، والمنتج الجديد مسودة ينشرها المالك.
 */
import { randomUUID } from "node:crypto";
import {
  DomainError,
  ok,
  validateDigitalTier,
  validateProductDraft,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";
import { changeDigitalOffer } from "./change-digital-offer";
import { changeProductVersion } from "./change-version";
import { createDigitalTier } from "./digital-tier";
import { lockClubCatalogStatus } from "./locks";
import {
  planPriceImport,
  PRICE_IMPORT_ACTION,
  type PlanContext,
  type PlannedLine,
  type PriceImportPlan,
} from "./price-import";
import { unacknowledged } from "./price-import-promotions";
import { createProduct } from "./write-product";

export interface ApplyPriceImportInput extends Omit<PlanContext, "db"> {
  /** موظف نشط من النادي تُنسب إليه الكتابة، ويعتمد عروض المدد الجديدة. */
  readonly staffId: string;
  /** إقرار صريح بالعروض القائمة على ما يُسعَّر؛ بلا إقرار يُرفض التطبيق وبعضها قائم. */
  readonly acknowledgePromotions: boolean;
}

interface Applying extends ApplyPriceImportInput {
  readonly tx: Tx;
  readonly actor: StaffAuditActor;
}

const MINOR_PER_SAR = 100;

function sarText(priceMinor: number): string {
  return (priceMinor / MINOR_PER_SAR).toFixed(2);
}

function unwrapOrAbort<T>(result: Result<T, DomainError>): T {
  return result.ok ? result.value : abort(result.error);
}

function invalid(id: string): never {
  return abort(new DomainError("validation", "catalog.price_import_invalid_line", { field: id }));
}

type Planned<A extends PlannedLine["action"]> = Extract<PlannedLine, { action: A }>;

async function createPlan(run: Applying, planned: Planned<"create_plan">, index: number) {
  const { line } = planned;
  const draft = validateProductDraft({
    kind: "membership",
    slug: line.slug,
    nameAr: line.name.ar,
    nameEn: line.name.en,
    summaryAr: "",
    summaryEn: "",
    tierAr: "",
    tierEn: "",
    sortOrder: String(index),
    price: sarText(line.priceMinor),
    durationUnit: line.unit,
    durationMonths: String(line.count),
    bonusMonths: "0",
    benefits: [],
  });
  if (!draft.ok) {
    return invalid(planned.id);
  }
  const productId = randomUUID();
  const input = {
    productId,
    clubId: run.clubId,
    draft: draft.value,
    actor: run.actor,
    now: run.now,
  };
  unwrapOrAbort(await createProduct(run.tx, input));
  return productId;
}

async function repricePlan(run: Applying, planned: Planned<"reprice_plan">) {
  const { product, line } = planned;
  const version = product.currentVersion;
  unwrapOrAbort(
    await changeProductVersion(run.tx, {
      productId: product.id,
      clubId: run.clubId,
      lockToken: product.lockToken,
      terms: {
        priceMinor: line.priceMinor,
        durationMonths: version?.durationMonths ?? null,
        durationDays: version?.durationDays ?? null,
        bonusMonths: 0,
        benefits: version?.benefits ?? [],
      },
      canChangePublished: true,
      actor: run.actor,
      now: run.now,
    }),
  );
  return product.id;
}

async function createTier(run: Applying, planned: Planned<"create_tier">, index: number) {
  const { line } = planned;
  const tier = validateDigitalTier({
    slug: line.slug,
    nameAr: line.name.ar,
    nameEn: line.name.en,
    summaryAr: "",
    summaryEn: "",
    sortOrder: String(index),
    price: sarText(line.priceMinor),
    accessDays: String(line.accessDays),
  });
  if (!tier.ok) {
    return invalid(planned.id);
  }
  const productId = randomUUID();
  unwrapOrAbort(
    await createDigitalTier(run.tx, {
      productId,
      clubId: run.clubId,
      sourceVersionId: planned.source.versionId,
      tier: tier.value,
      staffId: run.staffId,
      actor: run.actor,
      now: run.now,
    }),
  );
  return productId;
}

async function repriceTier(run: Applying, planned: Planned<"reprice_tier">) {
  const { offer, line } = planned;
  unwrapOrAbort(
    await changeDigitalOffer(run.tx, {
      versionId: offer.versionId,
      clubId: run.clubId,
      accessDays: offer.accessDays,
      priceMinor: line.priceMinor,
      content: offer.content as Prisma.InputJsonObject,
      auditData: () => ({ importKey: run.data.key }),
      canChangePublished: true,
      staffId: run.staffId,
      actor: run.actor,
      now: run.now,
    }),
  );
  return offer.productId;
}

/** يكتب السطر ويرجع معرّف منتجه، أو null لسطر لا يُكتب (مستورد من قبل أو موقوف). */
async function writeLine(run: Applying, planned: PlannedLine, index: number) {
  switch (planned.action) {
    case "done":
    case "blocked":
      return null;
    case "create_plan":
      return createPlan(run, planned, index);
    case "reprice_plan":
      return repricePlan(run, planned);
    case "keep_plan":
      return planned.product.id;
    case "create_tier":
      return createTier(run, planned, index);
    case "reprice_tier":
      return repriceTier(run, planned);
    case "keep_tier":
      return planned.offer.productId;
  }
}

async function applyLine(run: Applying, planned: PlannedLine, index: number): Promise<void> {
  const productId = await writeLine(run, planned, index);
  if (productId === null || planned.action === "done" || planned.action === "blocked") {
    return;
  }
  await writeAudit(run.tx, {
    clubId: run.clubId,
    entityType: "product",
    entityId: productId,
    action: PRICE_IMPORT_ACTION,
    fromState: null,
    toState: null,
    actor: run.actor,
    data: {
      importKey: run.data.key,
      line: planned.id,
      outcome: planned.action,
      priceMinor: planned.line.priceMinor,
    },
    at: run.now,
  });
}

/**
 * يبني الخطة ويطبّقها تحت قفل كتالوج النادي، ويرجع الخطة كما طُبّقت. تشغيلان متزامنان يتسلسلان، والثاني
 * يجد سطوره مختومة فلا يكتب شيئًا.
 */
export async function applyPriceImport(
  db: Db,
  input: ApplyPriceImportInput,
): Promise<Result<PriceImportPlan, DomainError>> {
  return inTransaction(db, async (tx) => {
    await lockClubCatalogStatus(tx, input.clubId);
    const plan = await planPriceImport({ ...input, db: tx });
    const refusal = unacknowledged(plan.promotions, input.acknowledgePromotions);
    if (refusal !== null) {
      return abort(refusal);
    }
    const run: Applying = { ...input, tx, actor: `staff:${input.staffId}` };
    for (const [index, planned] of plan.lines.entries()) {
      await applyLine(run, planned, index);
    }
    return ok(plan);
  });
}
