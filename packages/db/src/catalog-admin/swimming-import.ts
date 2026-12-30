/**
 * إدخال باقة السباحة وسعر المشتركين وعرضها للبيع بأمر واحد (القرار 218)، على نهج `pt:import` (القرار 187): بلا
 * `apply` خطة بلا كتابة، ومعه معاملة واحدة بدوال اللوحة نفسها: الباقة، ونشرها، وعرض `active_member` (القرار 181)
 * وتفعيله. إما كلها أو لا شيء، فلا تُعرض الباقة بلا سعر المشتركين. المختوم لا يُمس ثانية.
 * النشر لا يفتح البيع وحده: بوابة البيع (القرار 178) تنتظر مدربًا بمواعيد مفتوحة.
 */
import { randomUUID } from "node:crypto";
import {
  DomainError,
  err,
  money,
  ok,
  validateServicePackage,
  type PromotionDraft,
  type Result,
  type ServicePackageDraft,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { createPromotion, setPromotionStatus } from "../promotions-admin";
import { promotionLockToken } from "../promotions-admin/read-promotions";
import { resolveImportClub, resolveImportStaff } from "./import-target";
import { lockClubCatalogStatus, productLockToken } from "./locks";
import { setProductStatus } from "./product-status";
import { PT_IMPORT_ACTION } from "./pt-import";
import { insertServicePackage } from "./service-package";
import type { SwimmingImportData } from "./swimming-import-data";

export interface SwimmingImportRun {
  readonly apply: boolean;
  /** `SERVICES_ENABLED` و`CHECKOUT_ENABLED` مفتوحان: بدونهما لا شاشة في اللوحة تعدّل ما يُنشأ. */
  readonly servicesEnabled: boolean;
  readonly clubSlug?: string | undefined;
  readonly staffEmail?: string | undefined;
  /** كما كُتبت في سطر الأمر؛ حدودها حدود شاشة الباقات. */
  readonly sessionMinutes: string;
  readonly data: SwimmingImportData;
  readonly now: Date;
}

export type SwimmingAction = "create" | "done" | "blocked";

export interface SwimmingImportReport {
  readonly applied: boolean;
  readonly clubSlug: string;
  readonly action: SwimmingAction;
}

interface Context {
  readonly clubId: string;
  readonly data: SwimmingImportData;
  readonly draft: ServicePackageDraft;
  readonly now: Date;
}

const MINOR_PER_SAR = 100;

function draftOf(
  data: SwimmingImportData,
  sessionMinutes: string,
): Result<ServicePackageDraft, DomainError> {
  const draft = validateServicePackage({
    category: "swimming",
    nameAr: data.name.ar,
    nameEn: data.name.en,
    summaryAr: data.summary.ar,
    summaryEn: data.summary.en,
    sortOrder: "0",
    packageKind: "sessions",
    sessions: String(data.sessions),
    freeSessions: "0",
    daysPerWeek: "",
    validityDays: String(data.validityDays),
    sessionMinutes,
    price: (data.priceMinor / MINOR_PER_SAR).toFixed(2),
  });
  return draft.ok
    ? draft
    : err(new DomainError("validation", draft.error[0]?.reason ?? "swimming_import.invalid"));
}

/** مختوم ⇒ لا تغيير. وباقة سباحة قائمة أنشأها المالك بيده، أو معرّف محجوز ⇒ لا تُكرَّر. */
async function planAction(db: Db | Tx, { clubId, data }: Context): Promise<SwimmingAction> {
  const sealed = await db.auditLog.findMany({
    where: { clubId, entityType: "product", action: PT_IMPORT_ACTION },
    select: { data: true },
  });
  const keys = sealed.map((row) => (row.data as { importKey?: unknown } | null)?.importKey);
  if (keys.includes(data.key)) {
    return "done";
  }
  const existing = await db.product.count({
    where: {
      OR: [
        { slug: data.slug },
        {
          clubId,
          kind: "service",
          status: { not: "archived" },
          versions: { some: { serviceOffer: { category: "swimming" } } },
        },
      ],
    },
  });
  return existing === 0 ? "create" : "blocked";
}

function must<T>(result: Result<T, DomainError>): T {
  return result.ok ? result.value : abort(result.error);
}

type Writer = Context & { readonly actor: StaffAuditActor };

async function publishPackage(tx: Tx, context: Writer): Promise<string> {
  const { clubId, data, draft, actor, now } = context;
  const productId = randomUUID();
  must(await insertServicePackage(tx, { productId, clubId, slug: data.slug, draft, actor, now }));
  const row = await tx.product.findUniqueOrThrow({
    where: { id: productId },
    select: { updatedAt: true, versions: { select: { id: true } } },
  });
  must(
    await setProductStatus(tx, {
      productId,
      clubId,
      lockToken: productLockToken(row.updatedAt, row.versions[0]?.id ?? null),
      action: "publish",
      confirmLast: false,
      kind: "service",
      actor,
      now,
    }),
  );
  return productId;
}

/** السعر النهائي للعضو؛ الخصم يشتقه كاتب العروض من سعر الباقة. */
function memberOffer({ data, now }: Context, productId: string): PromotionDraft {
  return {
    code: null,
    name: data.memberOffer,
    discount: {
      kind: "fixed_amount",
      amount: money(0, "SAR"),
      finalPrice: money(data.memberPriceMinor, "SAR"),
    },
    scope: { kind: "listed_products", productIds: [productId] },
    startsAt: now,
    endsAt: null,
    maxRedemptions: null,
    maxRedemptionsPerCustomer: null,
    stackable: false,
    audience: "active_member",
  };
}

async function activateMemberOffer(tx: Tx, context: Writer, productId: string): Promise<void> {
  const { clubId, actor, now } = context;
  const promotionId = randomUUID();
  const draft = memberOffer(context, productId);
  must(await createPromotion(tx, { promotionId, clubId, draft, actor, now }));
  const { updatedAt } = await tx.promotion.findUniqueOrThrow({
    where: { id: promotionId },
    select: { updatedAt: true },
  });
  const lockToken = promotionLockToken(updatedAt);
  must(
    await setPromotionStatus(tx, {
      promotionId,
      clubId,
      lockToken,
      action: "activate",
      actor,
      now,
    }),
  );
}

function applyImport(db: Db, context: Writer): Promise<Result<SwimmingAction, DomainError>> {
  return inTransaction(db, async (tx) => {
    // تشغيلان معًا يتسلسلان، والثاني يجد الختم
    await lockClubCatalogStatus(tx, context.clubId);
    const action = await planAction(tx, context);
    if (action === "create") {
      const productId = await publishPackage(tx, context);
      await activateMemberOffer(tx, context, productId);
      const { clubId, data, actor, now } = context;
      await writeAudit(tx, {
        clubId,
        entityType: "product",
        entityId: productId,
        action: PT_IMPORT_ACTION,
        fromState: null,
        toState: null,
        actor,
        data: { importKey: data.key, line: data.slug, priceMinor: data.priceMinor },
        at: now,
      });
    }
    return ok(action);
  });
}

export async function runSwimmingImport(
  db: Db,
  run: SwimmingImportRun,
): Promise<Result<SwimmingImportReport, DomainError>> {
  if (run.apply && !run.servicesEnabled) {
    return err(new DomainError("conflict", "swimming_import.services_closed"));
  }
  const draft = draftOf(run.data, run.sessionMinutes);
  if (!draft.ok) {
    return draft;
  }
  const club = await resolveImportClub(db, run.clubSlug);
  if (!club.ok) {
    return club;
  }
  const { id: clubId, slug: clubSlug } = club.value;
  const context = { clubId, data: run.data, draft: draft.value, now: run.now };
  if (!run.apply) {
    return ok({ applied: false, clubSlug, action: await planAction(db, context) });
  }
  const staff = await resolveImportStaff(db, clubId, run.staffEmail);
  if (!staff.ok) {
    return staff;
  }
  const action = await applyImport(db, { ...context, actor: `staff:${staff.value}` });
  return action.ok ? ok({ applied: true, clubSlug, action: action.value }) : action;
}
