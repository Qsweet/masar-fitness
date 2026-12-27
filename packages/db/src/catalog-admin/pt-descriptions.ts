/**
 * أوصاف باقات التدريب الشخصي (بطلب المالك 2026-12-27): تُكتب مرة لباقة استوردها `pt:import` ووصفها فارغ.
 * وصف كتبه المالك لا يُمس، والأرقام (العدد والصلاحية) لا تُذكر هنا لأن بطاقة الباقة تعرضها من شروطها.
 */
import { err, ok, type DomainError, type LocalizedText, type Result } from "@masar/domain";
import type { Db } from "../client";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { resolveImportClub, resolveImportStaff } from "./import-target";
import { lockClubCatalogStatus, lockProductInClub } from "./locks";
import { PT_IMPORT_ACTION } from "./pt-import";
import { PT_PACKAGES_2027 } from "./pt-import-data";
import { applyIdentity } from "./write-product";

export const PT_DESCRIPTIONS: Readonly<Record<string, LocalizedText>> = {
  "pt:start": {
    ar: "لمن يبدأ التمرين أو يعود إليه بعد انقطاع. تتعلم الحركات الأساسية بالطريقة الصحيحة مع مدربك، وتبني عادة تكمل عليها.",
    en: "For anyone starting out or returning after a break. Learn the basic movements properly with your coach and build a routine you can keep.",
  },
  "pt:progress": {
    ar: "لمن يتمرن ويريد تقدمًا أوضح. حصص منتظمة مع مدربك تعمل فيها على أوزانك وأدائك خطوة بخطوة.",
    en: "For those already training who want clearer progress. Regular sessions with your coach to work on your weights and technique step by step.",
  },
  "pt:achievement": {
    ar: "لمن لديه هدف محدد ويحتاج متابعة أطول. يتدرج معك مدربك من حصة إلى أخرى، ويعدّل تمارينك حسب تقدمك.",
    en: "For those with a specific goal who need longer support. Your coach builds from one session to the next and adjusts your training as you progress.",
  },
  "pt:distinction": {
    ar: "أطول متابعة في باقاتنا. وقت كافٍ لتبني مستواك مع مدربك على مراحل، وتراجعا معًا ما تحقق في كل مرحلة.",
    en: "The longest support we offer. Enough time to build your level with your coach in stages and review together what you achieved in each one.",
  },
};

export type PtDescribeAction = "write" | "kept" | "missing";

export interface PtDescribedLine {
  readonly name: string;
  readonly action: PtDescribeAction;
}

export interface PtDescribeRun {
  readonly apply: boolean;
  readonly clubSlug?: string | undefined;
  readonly staffEmail?: string | undefined;
  readonly now: Date;
}

export interface PtDescribeReport {
  readonly applied: boolean;
  readonly lines: readonly PtDescribedLine[];
}

/** معرّف الباقة التي ختمها الاستيراد لكل سطر: الاسم والرابط قد يغيّرهما المالك. */
async function importedProducts(db: Db | Tx, clubId: string): Promise<ReadonlyMap<string, string>> {
  const rows = await db.auditLog.findMany({
    where: { clubId, entityType: "product", action: PT_IMPORT_ACTION },
    select: { entityId: true, data: true },
  });
  return new Map(
    rows.flatMap((row) => {
      const value = row.data as { importKey?: unknown; line?: unknown } | null;
      return value?.importKey === PT_PACKAGES_2027.key && typeof value.line === "string"
        ? [[value.line, row.entityId] as const]
        : [];
    }),
  );
}

interface Scope {
  readonly clubId: string;
  /** null: خطة بلا كتابة. */
  readonly actor: `staff:${string}` | null;
  readonly now: Date;
}

async function describeLine(
  tx: Tx,
  { clubId, actor, now }: Scope,
  productId: string | undefined,
  summary: LocalizedText,
): Promise<{ name: string | null; action: PtDescribeAction }> {
  const product =
    productId === undefined ? undefined : await lockProductInClub(tx, productId, clubId);
  if (product === undefined) {
    return { name: null, action: "missing" };
  }
  const name = product.name_ar;
  const empty = product.summary_ar === "" && product.summary_en === "";
  if (!empty || product.status === "archived") {
    return { name, action: "kept" };
  }
  if (actor !== null) {
    const identity = {
      name: { ar: product.name_ar, en: product.name_en },
      summary,
      tier: null,
      sortOrder: product.sort_order,
    };
    const written = await applyIdentity(tx, product, { identity, actor, now });
    if (!written.ok) {
      abort(written.error);
    }
  }
  return { name, action: "write" };
}

function describeAll(db: Db, scope: Scope): Promise<Result<PtDescribedLine[], DomainError>> {
  return inTransaction(db, async (tx) => {
    await lockClubCatalogStatus(tx, scope.clubId);
    const products = await importedProducts(tx, scope.clubId);
    const lines: PtDescribedLine[] = [];
    for (const line of PT_PACKAGES_2027.packages) {
      const summary = PT_DESCRIPTIONS[line.id];
      if (summary !== undefined) {
        const done = await describeLine(tx, scope, products.get(line.id), summary);
        lines.push({ name: done.name ?? line.name.ar, action: done.action });
      }
    }
    return ok(lines);
  });
}

export async function runPtDescribe(
  db: Db,
  run: PtDescribeRun,
): Promise<Result<PtDescribeReport, DomainError>> {
  const club = await resolveImportClub(db, run.clubSlug);
  if (!club.ok) {
    return club;
  }
  let actor: Scope["actor"] = null;
  if (run.apply) {
    const staff = await resolveImportStaff(db, club.value.id, run.staffEmail);
    if (!staff.ok) {
      return staff;
    }
    actor = `staff:${staff.value}`;
  }
  const lines = await describeAll(db, { clubId: club.value.id, actor, now: run.now });
  return lines.ok ? ok({ applied: run.apply, lines: lines.value }) : err(lines.error);
}
