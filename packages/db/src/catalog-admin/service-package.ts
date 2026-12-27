/**
 * باقات الخدمات من اللوحة (القرار 179): منتج نوعه `service` بنسخة تسعير وباقتها. تغيير السعر أو الشروط ⇒
 * نسخة جديدة بباقتها (الباقة للإدراج فقط)، فمن اشترى قبلها يبقى على ما اشتراه.
 */
import {
  DomainError,
  err,
  freeSessionsOf,
  ok,
  type ProductTerms,
  type Result,
  type ServiceOfferTerms,
  type ServicePackageDraft,
} from "@masar/domain";
import type { Db } from "../client";
import type { AuditValue, StaffAuditActor } from "../commerce/audit";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { attachServiceOffer } from "../services/offers";
import { offerTermsOf, readOfferTerms } from "../services/entitlement-read";
import { writeCatalogAudit } from "./audit";
import { insertNextVersion } from "./change-version";
import { touchProduct, type LockedProduct, type LockedVersion } from "./locks";
import { isCreateCollision, mapCatalogAdminDbError } from "./sql-errors";
import { applyIdentity, lockEditableProduct } from "./write-product";

export interface CreateServicePackageInput {
  /** يولَّد عند رسم النموذج: الإرسال الثاني إعادة لا باقة ثانية. */
  readonly productId: string;
  readonly clubId: string;
  /** المعرّف النصي: يولّده الخادم، ولا يُسأل عنه المالك. */
  readonly slug: string;
  readonly draft: ServicePackageDraft;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

function termsAudit(priceMinor: number, terms: ServiceOfferTerms): Record<string, AuditValue> {
  const { package: pkg } = terms;
  return {
    category: terms.category,
    priceMinor,
    sessions: pkg.kind === "sessions" ? pkg.sessions : null,
    freeSessions: freeSessionsOf(pkg),
    daysPerWeek: pkg.kind === "period" ? pkg.daysPerWeek : null,
    validityDays: terms.validityDays,
    sessionMinutes: terms.sessionMinutes,
  };
}

async function attachOrAbort(tx: Tx, versionId: string, terms: ServiceOfferTerms): Promise<void> {
  const attached = await attachServiceOffer(tx, versionId, terms);
  if (!attached.ok) {
    abort(attached.error);
  }
}

/** الإدراج داخل معاملة قائمة، لشاشة الباقات وللاستيراد. */
export async function insertServicePackage(
  tx: Tx,
  input: CreateServicePackageInput,
): Promise<Result<{ productId: string }, DomainError>> {
  const { clubId, productId, slug, draft, now } = input;
  const { identity, priceMinor, terms } = draft;
  const { currency } = await tx.club.findUniqueOrThrow({
    where: { id: clubId },
    select: { currency: true },
  });
  const product = await tx.product.create({
    data: {
      id: productId,
      clubId,
      kind: "service",
      slug,
      status: "draft",
      nameAr: identity.name.ar,
      nameEn: identity.name.en,
      summaryAr: identity.summary.ar,
      summaryEn: identity.summary.en,
      sortOrder: identity.sortOrder,
      createdAt: now,
      versions: { create: { priceMinor, currency, validFrom: now } },
    },
    select: { versions: { select: { id: true } } },
  });
  const versionId = product.versions[0]?.id ?? "";
  await attachOrAbort(tx, versionId, terms);
  await writeCatalogAudit(tx, {
    product: { id: productId, club_id: clubId, slug },
    action: "product_created",
    actor: input.actor,
    at: now,
    toState: "draft",
    data: { kind: "service", versionId, ...termsAudit(priceMinor, terms) },
  });
  return ok({ productId });
}

/** الاسم والوصف والترتيب والسعر والشروط نصًّا واحدًا: للمقارنة بالمحفوظ. */
function draftKey({ identity, priceMinor, terms }: ServicePackageDraft): string {
  const { name, summary, sortOrder } = identity;
  return JSON.stringify([
    [name.ar, name.en, summary.ar, summary.en, sortOrder],
    termsAudit(priceMinor, terms),
    terms.private,
  ]);
}

/** ما حُفظ بمعرّف النموذج نفسه (أحدث نسخة)، أو null إن كان الاصطدام بالمعرّف النصي وحده. */
async function readStoredDraft(db: Db, input: CreateServicePackageInput): Promise<string | null> {
  const row = await db.product.findFirst({
    where: { id: input.productId, clubId: input.clubId, kind: "service" },
    include: {
      versions: {
        orderBy: [{ validFrom: "desc" }, { id: "desc" }],
        take: 1,
        include: { serviceOffer: true },
      },
    },
  });
  const version = row?.versions[0];
  if (row === null || version === undefined || version.serviceOffer === null) {
    return null;
  }
  return draftKey({
    identity: {
      name: { ar: row.nameAr, en: row.nameEn },
      summary: { ar: row.summaryAr, en: row.summaryEn },
      tier: null,
      sortOrder: row.sortOrder,
    },
    priceMinor: version.priceMinor,
    terms: offerTermsOf(version.serviceOffer),
  });
}

/**
 * ينشئ باقة مخفية بسعرها وشروطها. النشر إجراء منفصل. الإرسال الثاني بالمحتوى نفسه إعادة؛ وبسعر أو شروط أو
 * اسم آخر (رجوع في المتصفح ثم تصحيح) تعارض، فلا يُقال «حُفظت» والمحفوظ غير ما كُتب.
 */
export async function createServicePackage(
  db: Db,
  input: CreateServicePackageInput,
): Promise<Result<{ productId: string }, DomainError>> {
  try {
    return await inTransaction(db, (tx) => insertServicePackage(tx, input));
  } catch (error) {
    if (!isCreateCollision(error)) {
      throw error;
    }
    const stored = await readStoredDraft(db, input);
    if (stored === null) {
      return err(new DomainError("conflict", "catalog.slug_taken", { cause: error }));
    }
    return stored === draftKey(input.draft)
      ? ok({ productId: input.productId })
      : err(new DomainError("conflict", "service_offer.already_created", { cause: error }));
  }
}

export interface UpdateServicePackageInput {
  readonly productId: string;
  readonly clubId: string;
  readonly lockToken: string;
  readonly draft: ServicePackageDraft;
  /** صلاحية `catalog.publish`: تغيير باقة معروضة للبيع يسري فورًا. */
  readonly canChangePublished: boolean;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

interface Locked {
  readonly product: LockedProduct;
  readonly version: LockedVersion | undefined;
}

const SERVICE_TERMS = {
  durationMonths: null,
  durationDays: null,
  bonusMonths: 0,
  benefits: [],
} as const;

async function openVersion(tx: Tx, locked: Locked, input: UpdateServicePackageInput) {
  const { product, version } = locked;
  const { priceMinor, terms } = input.draft;
  const next: ProductTerms = { priceMinor, ...SERVICE_TERMS };
  const opened = await insertNextVersion(tx, { product, version, terms: next, now: input.now });
  if (!opened.ok) {
    abort(opened.error);
  }
  await attachOrAbort(tx, opened.value, terms);
  await touchProduct(tx, product, input.now);
  await writeCatalogAudit(tx, {
    product,
    action: "product_version_created",
    actor: input.actor,
    at: input.now,
    data: {
      versionId: opened.value,
      previousVersionId: version?.id ?? null,
      previousPriceMinor: version?.price_minor ?? null,
      ...termsAudit(priceMinor, terms),
    },
  });
}

/** هل السعر والشروط هي السارية نفسها؟ */
function isUnchanged(
  version: LockedVersion | undefined,
  current: ServiceOfferTerms | null,
  draft: ServicePackageDraft,
): boolean {
  return (
    version !== undefined &&
    current !== null &&
    JSON.stringify(termsAudit(version.price_minor, current)) ===
      JSON.stringify(termsAudit(draft.priceMinor, draft.terms))
  );
}

async function updateInTransaction(
  tx: Tx,
  input: UpdateServicePackageInput,
): Promise<Result<{ newVersion: boolean }, DomainError>> {
  const locked = await lockEditableProduct(tx, input, (kind) => kind === "service");
  if (!locked.ok) {
    return locked;
  }
  const { product, version } = locked.value;
  const current = version === undefined ? null : await readOfferTerms(tx, version.id);
  if (current !== null && current.category !== input.draft.terms.category) {
    return err(new DomainError("conflict", "service_offer.category_fixed"));
  }
  const changed = !isUnchanged(version, current, input.draft);
  if (product.status === "active" && !input.canChangePublished) {
    return err(new DomainError("forbidden", "catalog.publish_required"));
  }
  const identity = await applyIdentity(tx, product, { ...input, identity: input.draft.identity });
  if (!identity.ok) {
    return identity;
  }
  if (changed) {
    await openVersion(tx, locked.value, input);
  }
  return ok({ newVersion: changed });
}

/** يحفظ الاسم والسعر والشروط معًا. رمز قفل قديم ⇒ `catalog.stale_edit`. */
export async function updateServicePackage(
  db: Db,
  input: UpdateServicePackageInput,
): Promise<Result<{ newVersion: boolean }, DomainError>> {
  try {
    return await inTransaction(db, (tx) => updateInTransaction(tx, input));
  } catch (error) {
    const mapped = mapCatalogAdminDbError(error);
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}
