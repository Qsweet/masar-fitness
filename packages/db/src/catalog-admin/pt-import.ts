/**
 * استيراد باقات التدريب الشخصي مسودات مخفية (القرار 187)، على نهج استيراد الأسعار (القرار 174): بلا `apply`
 * خطة بلا كتابة، ومعه معاملة واحدة تحت قفل كتالوج النادي بدالة شاشة الباقات نفسها، ثم سطر تدقيق يختم كل
 * باقة. المختوم لا يُمس ثانية ولو عدّله المالك أو أرشفه، وباقة أنشأها بيده بالاسم أو العدد نفسه توقف سطرها.
 */
import { randomUUID } from "node:crypto";
import { DomainError, err, ok, validateServicePackage, type Result } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { resolveImportClub, resolveImportStaff } from "./import-target";
import { lockClubCatalogStatus } from "./locks";
import type { PtImportData, PtPackageLine } from "./pt-import-data";
import { insertServicePackage } from "./service-package";

export const PT_IMPORT_ACTION = "service_package_imported";

export interface PtImportRun {
  readonly apply: boolean;
  /** `SERVICES_ENABLED` و`CHECKOUT_ENABLED` مفتوحان: بدونهما لا شاشة في اللوحة تعدّل ما يُنشأ. */
  readonly servicesEnabled: boolean;
  readonly clubSlug?: string | undefined;
  readonly staffEmail?: string | undefined;
  readonly data: PtImportData;
  readonly now: Date;
}

export type PtPlannedLine =
  | { readonly action: "create"; readonly line: PtPackageLine }
  | { readonly action: "done"; readonly line: PtPackageLine }
  | { readonly action: "blocked"; readonly line: PtPackageLine; readonly reason: string };

export interface PtImportReport {
  readonly applied: boolean;
  readonly clubSlug: string;
  readonly lines: readonly PtPlannedLine[];
  /** الخطة كما تُقرأ، سطرًا سطرًا. */
  readonly text: readonly string[];
}

interface Context {
  readonly clubId: string;
  readonly data: PtImportData;
  readonly now: Date;
}

/** هل في القاعدة عمودا الحصص المجانية؟ صورة سبقت ترحيلها لا تكتب باقة. */
async function schemaReady(db: Db): Promise<boolean> {
  const rows = await db.$queryRaw<{ found: number }[]>`
    SELECT count(*)::int AS found FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND (table_name, column_name) IN
        (('service_offers', 'free_sessions'), ('service_entitlements', 'sessions_free'))`;
  return rows[0]?.found === 2;
}

/** باقات هذه الدفعة التي استُوردت من قبل. */
async function importedLines(db: Db | Tx, { clubId, data }: Context): Promise<ReadonlySet<string>> {
  const rows = await db.auditLog.findMany({
    where: { clubId, entityType: "product", action: PT_IMPORT_ACTION },
    select: { data: true },
  });
  return new Set(
    rows.flatMap((row) => {
      const value = row.data as { importKey?: unknown; line?: unknown } | null;
      return value?.importKey === data.key && typeof value.line === "string" ? [value.line] : [];
    }),
  );
}

/** باقة قائمة تطابق السطر باسمها أو بعددها: أنشأها المالك بيده فلا تُكرَّر ولا تُغيَّر. */
async function findExisting(db: Db | Tx, { clubId, now }: Context, line: PtPackageLine) {
  const taken = await db.product.findUnique({
    where: { slug: line.slug },
    select: { nameAr: true },
  });
  if (taken !== null) {
    return taken.nameAr;
  }
  const current = {
    validFrom: { lte: now },
    OR: [{ validUntil: null }, { validUntil: { gt: now } }],
  };
  const same = await db.product.findFirst({
    where: {
      clubId,
      kind: "service",
      versions: { some: { ...current, serviceOffer: { category: "personal_training" } } },
      OR: [
        { nameAr: line.name.ar },
        {
          versions: {
            some: {
              ...current,
              serviceOffer: {
                category: "personal_training",
                sessions: line.paidSessions + line.freeSessions,
                freeSessions: line.freeSessions,
              },
            },
          },
        },
      ],
    },
    select: { nameAr: true },
  });
  return same?.nameAr ?? null;
}

async function planLines(db: Db | Tx, context: Context): Promise<PtPlannedLine[]> {
  const imported = await importedLines(db, context);
  const lines: PtPlannedLine[] = [];
  for (const line of context.data.packages) {
    if (imported.has(line.id)) {
      lines.push({ action: "done", line });
      continue;
    }
    const existing = await findExisting(db, context, line);
    lines.push(
      existing === null
        ? { action: "create", line }
        : { action: "blocked", line, reason: `باقة قائمة «${existing}»: لم تُمس ولم تُكرَّر` },
    );
  }
  return lines;
}

const MINOR_PER_SAR = 100;
const sar = (minor: number): string => (minor / MINOR_PER_SAR).toFixed(2);

function lineText(planned: PtPlannedLine, sessionMinutes: number): string {
  const { line } = planned;
  switch (planned.action) {
    case "done":
      return `${line.id} — استُورد من قبل: لا تغيير`;
    case "blocked":
      return `${line.id} — موقوف: ${planned.reason}`;
    case "create": {
      const total = line.paidSessions + line.freeSessions;
      return [
        `${line.id} — مسودة مخفية «${line.name.ar}» (${line.slug}) بسعر ${sar(line.priceMinor)}`,
        `المدفوعة ${String(line.paidSessions)}، المجانية ${String(line.freeSessions)}، الإجمالي ${String(total)}`,
        `الصلاحية ${String(line.validityDays)} يومًا، مدة الحصة ${String(sessionMinutes)} دقيقة`,
      ].join("، ");
    }
  }
}

function draftOf(line: PtPackageLine, sessionMinutes: number, index: number) {
  const draft = validateServicePackage({
    category: "personal_training",
    nameAr: line.name.ar,
    nameEn: line.name.en,
    summaryAr: "",
    summaryEn: "",
    sortOrder: String(index),
    packageKind: "sessions",
    sessions: String(line.paidSessions),
    freeSessions: String(line.freeSessions),
    daysPerWeek: "",
    validityDays: String(line.validityDays),
    sessionMinutes: String(sessionMinutes),
    price: sar(line.priceMinor),
  });
  return draft.ok
    ? draft.value
    : abort(new DomainError("validation", "pt_import.invalid_line", { field: line.id }));
}

async function createLine(
  tx: Tx,
  context: Context & { readonly actor: StaffAuditActor },
  line: PtPackageLine,
  index: number,
): Promise<void> {
  const { clubId, data, actor, now } = context;
  const productId = randomUUID();
  const draft = draftOf(line, data.sessionMinutes, index);
  await insertServicePackage(tx, { productId, clubId, slug: line.slug, draft, actor, now });
  await writeAudit(tx, {
    clubId,
    entityType: "product",
    entityId: productId,
    action: PT_IMPORT_ACTION,
    fromState: null,
    toState: null,
    actor,
    data: { importKey: data.key, line: line.id, priceMinor: line.priceMinor },
    at: now,
  });
}

function applyLines(
  db: Db,
  context: Context & { readonly actor: StaffAuditActor },
): Promise<Result<readonly PtPlannedLine[], DomainError>> {
  return inTransaction(db, async (tx) => {
    // تشغيلان معًا يتسلسلان، والثاني يجد الأسطر مختومة
    await lockClubCatalogStatus(tx, context.clubId);
    const lines = await planLines(tx, context);
    for (const [index, planned] of lines.entries()) {
      if (planned.action === "create") {
        await createLine(tx, context, planned.line, index);
      }
    }
    return ok(lines);
  });
}

export async function runPtImport(
  db: Db,
  run: PtImportRun,
): Promise<Result<PtImportReport, DomainError>> {
  if (!(await schemaReady(db))) {
    return err(new DomainError("conflict", "pt_import.schema_not_ready"));
  }
  if (run.apply && !run.servicesEnabled) {
    return err(new DomainError("conflict", "pt_import.services_closed"));
  }
  const club = await resolveImportClub(db, run.clubSlug);
  if (!club.ok) {
    return club;
  }
  const context = { clubId: club.value.id, data: run.data, now: run.now };
  const report = (lines: readonly PtPlannedLine[]): PtImportReport => ({
    applied: run.apply,
    clubSlug: club.value.slug,
    lines,
    text: lines.map((line) => lineText(line, run.data.sessionMinutes)),
  });
  if (!run.apply) {
    return ok(report(await planLines(db, context)));
  }
  const staff = await resolveImportStaff(db, club.value.id, run.staffEmail);
  if (!staff.ok) {
    return staff;
  }
  const applied = await applyLines(db, { ...context, actor: `staff:${staff.value}` });
  return applied.ok ? ok(report(applied.value)) : applied;
}
