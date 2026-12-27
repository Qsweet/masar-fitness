/**
 * تطبيق إطلاق الباقات في معاملة واحدة (القرار 186) بدوال إدارة الكتالوج نفسها: كل كتابة بقفلها وسطر تدقيقها،
 * والنشر بحواجزه. ثم سطر `plans_launch_step` يختم الخطوة فلا تتكرر. أي رفض يتراجع عن الكل.
 */
import {
  DomainError,
  ok,
  type LocalizedText,
  type ProductIdentity,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { changeProductVersion } from "./change-version";
import { lockClubCatalogStatus, lockSellableProducts } from "./locks";
import {
  identityWith,
  planPlansLaunch,
  PLANS_LAUNCH_ACTION,
  type LaunchContext,
  type LaunchStep,
  type PlansLaunchPlan,
} from "./plans-launch";
import { unacknowledged } from "./price-import-promotions";
import { getCatalogProduct, type CatalogProductDetail } from "./product-detail";
import { setProductStatus } from "./product-status";
import { applyIdentity, lockEditableProduct } from "./write-product";

export const PLANS_LAUNCH_REFUSED = "plans_launch.refused";

export interface ApplyPlansLaunchInput extends Omit<LaunchContext, "db" | "now"> {
  /** تُقرأ بعد أخذ الأقفال: نسخة فتحها موظف أثناء الانتظار سارية عندها فتُرى. */
  readonly clock: () => Date;
  readonly staffId: string;
  readonly acknowledgePromotions: boolean;
}

interface Applying extends ApplyPlansLaunchInput {
  readonly tx: Tx;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

function unwrapOrAbort<T>(result: Result<T, DomainError>): T {
  return result.ok ? result.value : abort(result.error);
}

/** المنتج كما هو الآن داخل المعاملة: كل كتابة تغيّر رمز القفل. */
async function fresh(run: Applying, productId: string): Promise<CatalogProductDetail> {
  const product = await getCatalogProduct(run.tx, run.clubId, productId, run.now);
  return product ?? abort(new DomainError("not_found", "catalog.product_not_found"));
}

async function target(run: Applying, productId: string) {
  const { lockToken } = await fresh(run, productId);
  return { productId, lockToken, clubId: run.clubId, actor: run.actor, now: run.now };
}

async function writeIdentity(
  run: Applying,
  productId: string,
  changes: Partial<ProductIdentity>,
): Promise<void> {
  const product = await fresh(run, productId);
  const input = { ...(await target(run, productId)), identity: identityWith(product, changes) };
  const locked = unwrapOrAbort(
    await lockEditableProduct(
      run.tx,
      input,
      (kind) => kind === "membership" || kind === "digital_program",
    ),
  );
  unwrapOrAbort(await applyIdentity(run.tx, locked.product, input));
}

/** المزايا وحدها بالشروط نفسها: على نسخة لم تُبع تُكتب مكانها، وعلى نسخة بيعت تصير نسخة جديدة بالسعر نفسه. */
async function writeBenefits(
  run: Applying,
  product: CatalogProductDetail,
  benefits: readonly LocalizedText[],
): Promise<void> {
  const version = product.currentVersion;
  if (version === null) {
    return;
  }
  unwrapOrAbort(
    await changeProductVersion(run.tx, {
      ...(await target(run, product.id)),
      terms: {
        priceMinor: version.price.amountMinor,
        durationMonths: version.durationMonths,
        durationDays: version.durationDays,
        bonusMonths: version.bonusMonths,
        benefits,
      },
      canChangePublished: true,
    }),
  );
}

async function publish(run: Applying, step: Extract<LaunchStep, { action: "publish" }>) {
  const { id: productId } = step.product;
  await writeIdentity(run, productId, { summary: step.summary });
  if (step.benefits !== null) {
    await writeBenefits(run, step.product, step.benefits);
  }
  const status = {
    ...(await target(run, productId)),
    action: "publish",
    confirmLast: false,
  } as const;
  unwrapOrAbort(await setProductStatus(run.tx, status));
}

async function writeStep(run: Applying, step: LaunchStep): Promise<void> {
  switch (step.action) {
    case "done":
    case "keep":
      return;
    case "publish":
      return publish(run, step);
    case "benefits":
      return writeBenefits(run, step.product, step.benefits);
    case "hide": {
      const input = await target(run, step.product.id);
      unwrapOrAbort(
        await setProductStatus(run.tx, { ...input, action: "unpublish", confirmLast: false }),
      );
      return;
    }
    case "rename":
      return writeIdentity(run, step.product.id, {
        name: { ar: step.nameAr, en: step.product.name.en },
      });
    case "order":
      for (const { product, sortOrder } of step.moves) {
        await writeIdentity(run, product.id, { sortOrder });
      }
  }
}

async function sealStep(run: Applying, step: LaunchStep): Promise<void> {
  await writeAudit(run.tx, {
    clubId: run.clubId,
    entityType: "club",
    entityId: run.clubId,
    action: PLANS_LAUNCH_ACTION,
    fromState: null,
    toState: null,
    actor: run.actor,
    data: { launchKey: run.data.key, step: step.id, outcome: step.action },
    at: run.now,
  });
}

/** يبني الخطة ويطبّقها تحت قفل كتالوج النادي وأقفال منتجاته، فلا يتغير ما قُرئ حتى يُكتب: تشغيلان متزامنان يتسلسلان والثاني يجد خطواته مختومة. */
export async function applyPlansLaunch(
  db: Db,
  input: ApplyPlansLaunchInput,
): Promise<Result<PlansLaunchPlan, DomainError>> {
  return inTransaction(db, async (tx) => {
    await lockClubCatalogStatus(tx, input.clubId);
    await lockSellableProducts(tx, input.clubId);
    const now = input.clock();
    const plan = await planPlansLaunch({ ...input, now, db: tx });
    if (plan.refusals.length > 0) {
      return abort(new DomainError("conflict", PLANS_LAUNCH_REFUSED));
    }
    const refusal = unacknowledged(plan.promotions, input.acknowledgePromotions);
    if (refusal !== null) {
      return abort(refusal);
    }
    const run: Applying = { ...input, tx, now, actor: `staff:${input.staffId}` };
    for (const step of plan.steps) {
      if (step.action !== "done") {
        await writeStep(run, step);
        await sealStep(run, step);
      }
    }
    return ok(plan);
  });
}
