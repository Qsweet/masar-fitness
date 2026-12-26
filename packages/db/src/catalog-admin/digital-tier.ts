/**
 * مدة جديدة ليلا ستارت من اللوحة (القرار 174): منتج `digital_program` مسودة بنسخته الأولى وعرضه في معاملة
 * واحدة. المحتوى وإصدار الشروط يُنسخان من عرض قائم يختاره الموظف، فلا يُكتب البرنامج مرتين بيد، وما اشتراه
 * مشتركو العرض المصدر لا يُمس. النشر بعدها من شاشة المنتج كأي منتج.
 */
import { DomainError, err, ok, type DigitalTierDraft, type Result } from "@masar/domain";
import type { Db } from "../client";
import type { StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";
import { writeCatalogAudit } from "./audit";
import { isCreateCollision } from "./sql-errors";

export interface CreateDigitalTierInput {
  /** يولَّد عند رسم النموذج: الإرسال الثاني بالمعرّف نفسه إعادة لا منتج ثانٍ. */
  readonly productId: string;
  readonly clubId: string;
  /** نسخة العرض الذي يُنسخ محتواه وإصدار شروطه. */
  readonly sourceVersionId: string;
  readonly tier: DigitalTierDraft;
  readonly staffId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface CreatedDigitalTier {
  readonly productId: string;
  readonly replayed: boolean;
}

async function insertTier(tx: Tx, input: CreateDigitalTierInput, currency: string) {
  const { tier, productId, clubId, now } = input;
  const product = await tx.product.create({
    data: {
      id: productId,
      clubId,
      kind: "digital_program",
      slug: tier.slug,
      status: "draft",
      nameAr: tier.identity.name.ar,
      nameEn: tier.identity.name.en,
      summaryAr: tier.identity.summary.ar,
      summaryEn: tier.identity.summary.en,
      sortOrder: tier.identity.sortOrder,
      createdAt: now,
      versions: { create: { priceMinor: tier.priceMinor, currency, validFrom: now } },
    },
    select: { versions: { select: { id: true } } },
  });
  return product.versions[0]?.id ?? "";
}

async function createInTransaction(
  tx: Tx,
  input: CreateDigitalTierInput,
): Promise<Result<CreatedDigitalTier, DomainError>> {
  const { tier, productId, clubId, now } = input;
  const source = await tx.digitalOffer.findFirst({
    where: {
      versionId: input.sourceVersionId,
      version: { product: { clubId, kind: "digital_program" } },
    },
    select: { content: true, termsVersion: true, version: { select: { currency: true } } },
  });
  if (source === null) {
    return err(new DomainError("not_found", "catalog.product_not_found"));
  }
  const versionId = await insertTier(tx, input, source.version.currency);
  await tx.digitalOffer.create({
    data: {
      versionId,
      accessDays: tier.accessDays,
      termsVersion: source.termsVersion,
      content: source.content as Prisma.InputJsonObject,
      approvedById: input.staffId,
      approvedAt: now,
    },
  });
  await writeCatalogAudit(tx, {
    product: { id: productId, club_id: clubId, slug: tier.slug },
    action: "product_created",
    actor: input.actor,
    at: now,
    toState: "draft",
    data: {
      kind: "digital_program",
      versionId,
      priceMinor: tier.priceMinor,
      accessDays: tier.accessDays,
      contentFromVersionId: input.sourceVersionId,
    },
  });
  return ok({ productId, replayed: false });
}

async function isReplay(db: Db | Tx, input: CreateDigitalTierInput): Promise<boolean> {
  const existing = await db.product.findUnique({
    where: { id: input.productId },
    select: { clubId: true, slug: true, kind: true },
  });
  return (
    existing?.clubId === input.clubId &&
    existing.slug === input.tier.slug &&
    existing.kind === "digital_program"
  );
}

export async function createDigitalTier(
  db: Db | Tx,
  input: CreateDigitalTierInput,
): Promise<Result<CreatedDigitalTier, DomainError>> {
  try {
    return await inTransaction(db, (tx) => createInTransaction(tx, input));
  } catch (error) {
    if (!isCreateCollision(error)) {
      throw error;
    }
    return (await isReplay(db, input))
      ? ok({ productId: input.productId, replayed: true })
      : err(new DomainError("conflict", "catalog.slug_taken", { field: "slug", cause: error }));
  }
}
