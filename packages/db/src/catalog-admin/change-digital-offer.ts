/**
 * تعديل عرض رقمي من اللوحة (EA-049). مدة الوصول شرط تجاري: محفّز `digital_offer_integrity` يمنع تغييرها على
 * نسخة موجودة لأن نهاية كل اشتراك تُحسب منها عند التفعيل وتُتحقق عند كل كتابة. فالمدة الجديدة ⇒ نسخة منتج
 * جديدة بعرضها، بأقفال تغيير السعر نفسها (المنتج `FOR NO KEY UPDATE` ثم النسخة). المحتوى وحده ⇒ في مكانه.
 *
 * النسخة السابقة لا تُمس عند تغيير المدة: من اشترى بها يبقى على مدته ومحتواه، والمحتوى المرسَل معها للنسخة الجديدة.
 *
 * السعر (القرار 174) كالمدة: تغييره ⇒ نسخة جديدة بعرضها. والمحتوى مشترك بين مدد البرنامج: الحفظ يصل إلى
 * العروض السارية للمدد الأخرى التي كان محتواها مطابقًا لهذا قبل الحفظ (`digital-content-share.ts`).
 */
import { DomainError, err, isDigitalAccessDays, ok, type Result } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type AuditValue, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";
import { writeCatalogAudit } from "./audit";
import { currentTerms, insertNextVersion } from "./change-version";
import { lockSharedOffers, writeSharedContent } from "./digital-content-share";
import {
  lockClubCatalogStatus,
  lockCurrentVersion,
  lockProductInClub,
  touchProduct,
  type LockedProduct,
} from "./locks";
import { mapCatalogAdminDbError } from "./sql-errors";

export interface ChangeDigitalOfferInput {
  /** النسخة التي رُسم نموذجها: تغيير المدة يُرفض إن لم تعد السارية. */
  readonly versionId: string;
  readonly clubId: string;
  readonly accessDays: number;
  /** السعر الجديد بالهللة شامل الضريبة؛ غائب = السعر كما هو. */
  readonly priceMinor?: number | undefined;
  /**
   * يُكتب المحتوى أيضًا في العروض السارية لمدد البرنامج الأخرى المطابقة له قبل الحفظ. غائب = هذه النسخة
   * وحدها، كما كان قبل المدد.
   */
  readonly shareContent?: boolean;
  /** محتوى متحقَّق منه بمخطط البرنامج قبل الوصول إلى هنا. */
  readonly content: Prisma.InputJsonObject;
  /** ما يضيفه المستدعي إلى سطر التدقيق. يُنادى بالمحتوى السابق مقروءًا تحت القفل، ليسجل قبل وبعد. */
  readonly auditData: (previousContent: unknown) => Readonly<Record<string, AuditValue>>;
  /** صلاحية `catalog.publish`: تغيير مدة منتج منشور يسري فورًا على ما يشتريه العميل. */
  readonly canChangePublished: boolean;
  readonly staffId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface ChangedDigitalOffer {
  readonly written: "content" | "version";
  readonly versionId: string;
  /** عروض المدد الأخرى التي وصلها المحتوى نفسه. */
  readonly sharedWith: number;
}

async function findOffer(tx: Tx, input: ChangeDigitalOfferInput) {
  return tx.digitalOffer.findFirst({
    where: {
      versionId: input.versionId,
      version: { product: { clubId: input.clubId, kind: "digital_program" } },
    },
    select: {
      accessDays: true,
      termsVersion: true,
      version: { select: { productId: true, priceMinor: true } },
    },
  });
}

type CurrentOffer = NonNullable<Awaited<ReturnType<typeof findOffer>>>;

/** بيانات تدقيق المستدعي. يُستدعى والمنتج مقفل، فلا يغيّر المحتوى أحد بين القراءة والكتابة. */
async function callerAuditData(tx: Tx, input: ChangeDigitalOfferInput) {
  const previous = await tx.digitalOffer.findUniqueOrThrow({
    where: { versionId: input.versionId },
    select: { content: true },
  });
  return input.auditData(previous.content);
}

type Written = Omit<ChangedDigitalOffer, "sharedWith">;

async function updateContent(tx: Tx, input: ChangeDigitalOfferInput): Promise<Written> {
  const auditData = await callerAuditData(tx, input);
  await tx.digitalOffer.update({
    where: { versionId: input.versionId },
    data: { content: input.content, approvedById: input.staffId },
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "digital_offer",
    entityId: input.versionId,
    action: "online.offer.updated",
    fromState: null,
    toState: null,
    actor: input.actor,
    data: { ...auditData, staffId: input.staffId, accessDays: input.accessDays },
    at: input.now,
  });
  return { written: "content", versionId: input.versionId };
}

function changedFields(price: boolean, offer: CurrentOffer, input: ChangeDigitalOfferInput) {
  const days = offer.accessDays !== input.accessDays;
  return [price ? "price" : null, days ? "access_days" : null]
    .filter((field) => field !== null)
    .join(",");
}

async function openOfferVersion(
  tx: Tx,
  product: LockedProduct,
  offer: CurrentOffer,
  input: ChangeDigitalOfferInput,
): Promise<Result<Written, DomainError>> {
  const { now } = input;
  const version = await lockCurrentVersion(tx, product.id, now);
  const current = await currentTerms(tx, version);
  const terms =
    current === null ? null : { ...current, priceMinor: input.priceMinor ?? current.priceMinor };
  if (version?.id !== input.versionId || terms === null) {
    return err(new DomainError("conflict", "catalog.stale_edit"));
  }
  if (product.status === "active" && !input.canChangePublished) {
    return err(new DomainError("forbidden", "catalog.publish_required"));
  }
  const opened = await insertNextVersion(tx, { product, version, terms, now });
  if (!opened.ok) {
    return opened;
  }
  const auditData = await callerAuditData(tx, input);
  await tx.digitalOffer.create({
    data: {
      versionId: opened.value,
      accessDays: input.accessDays,
      termsVersion: offer.termsVersion,
      content: input.content,
      approvedById: input.staffId,
      approvedAt: now,
    },
  });
  await touchProduct(tx, product, now);
  await writeCatalogAudit(tx, {
    product,
    action: "product_version_created",
    actor: input.actor,
    at: now,
    data: {
      ...auditData,
      versionId: opened.value,
      previousVersionId: version.id,
      priceMinor: terms.priceMinor,
      previousPriceMinor: version.price_minor,
      accessDays: input.accessDays,
      previousAccessDays: offer.accessDays,
      changed: changedFields(terms.priceMinor !== version.price_minor, offer, input),
    },
  });
  return ok({ written: "version", versionId: opened.value });
}

function termsChanged(offer: CurrentOffer, input: ChangeDigitalOfferInput): boolean {
  const price = input.priceMinor ?? offer.version.priceMinor;
  return offer.accessDays !== input.accessDays || price !== offer.version.priceMinor;
}

async function changeInTransaction(
  tx: Tx,
  input: ChangeDigitalOfferInput,
): Promise<Result<ChangedDigitalOffer, DomainError>> {
  // قفل النادي أولًا: حفظان متزامنان لمدتين يكتب كل منهما عرض الآخر، فيتسلسلان بدل أن يتعانقا
  await lockClubCatalogStatus(tx, input.clubId);
  const offer = await findOffer(tx, input);
  const product =
    offer === null ? undefined : await lockProductInClub(tx, offer.version.productId, input.clubId);
  if (offer === null || product === undefined) {
    return err(new DomainError("not_found", "catalog.product_not_found"));
  }
  if (offer.accessDays !== input.accessDays && !isDigitalAccessDays(input.accessDays)) {
    return err(new DomainError("validation", "catalog.access_days_invalid"));
  }
  // تُحدَّد قبل الكتابة: المطابقة بالمحتوى السابق لا الجديد
  const shared = input.shareContent === true ? await lockSharedOffers(tx, input, product.id) : [];
  // المدة والسعر ثابتان على النسخة (المحفّز)، فقراءتهما قبل القفل لا تتقادم
  const written = termsChanged(offer, input)
    ? await openOfferVersion(tx, product, offer, input)
    : ok(await updateContent(tx, input));
  if (!written.ok) {
    return written;
  }
  await writeSharedContent(tx, input, shared);
  return ok({ ...written.value, sharedWith: shared.length });
}

export async function changeDigitalOffer(
  db: Db | Tx,
  input: ChangeDigitalOfferInput,
): Promise<Result<ChangedDigitalOffer, DomainError>> {
  try {
    // كل رفض يسبق أول كتابة، فلا كتابة جزئية تُعتمد مع نتيجة رفض
    return await inTransaction(db, (tx) => changeInTransaction(tx, input));
  } catch (error) {
    const mapped = mapCatalogAdminDbError(error);
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}
