/**
 * إعدادات التقسيط المباشر (القرار 220). بلا صف تسري قيم المالك في المجال. تسري على الخطط الجديدة
 * وحدها: جدول كل عميل يُختم عند موافقته ولا يتغير بعدها.
 */
import {
  DomainError,
  err,
  ok,
  OWNER_INSTALLMENT_SETTINGS,
  sameInstallmentSettings,
  type InstallmentSettings,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";

export const INSTALLMENT_SETTINGS_AUDIT_ACTION = "installment_settings_updated";
/** رمز قفل من لم يُحفظ له صف بعد. */
const UNSAVED_TOKEN = "0";

export interface InstallmentSettingsView {
  /** مفتوح للعملاء؟ بلا صف: مغلق. */
  readonly enabled: boolean;
  readonly settings: InstallmentSettings;
  readonly lockToken: string;
}

export async function getInstallmentSettings(
  db: Db | Tx,
  clubId: string,
): Promise<InstallmentSettingsView> {
  const row = await db.installmentSettings.findUnique({ where: { clubId } });
  if (row === null) {
    return { enabled: false, settings: OWNER_INSTALLMENT_SETTINGS, lockToken: UNSAVED_TOKEN };
  }
  return {
    enabled: row.enabled,
    settings: {
      firstPaymentMinor: row.firstPaymentMinor,
      counts: {
        halfYear: { weekly: row.weeklyCount6, monthly: row.monthlyCount6 },
        year: { weekly: row.weeklyCount12, monthly: row.monthlyCount12 },
      },
      graceDays: row.graceDays,
      freezeDays: row.freezeDays,
    },
    lockToken: String(row.updatedAt.getTime()),
  };
}

/** شروط نادي هذا المنتج حين يكون التقسيط مفتوحًا للعملاء، أو null. للموقع العام: لا يعرف النادي إلا من منتجه. */
export async function openInstallmentSettings(
  db: Db,
  productSlug: string,
): Promise<InstallmentSettings | null> {
  const product = await db.product.findUnique({
    where: { slug: productSlug },
    select: { clubId: true },
  });
  if (product === null) {
    return null;
  }
  const { enabled, settings } = await getInstallmentSettings(db, product.clubId);
  return enabled ? settings : null;
}

export interface UpdateInstallmentSettingsInput {
  readonly clubId: string;
  readonly lockToken: string;
  readonly settings: InstallmentSettings;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** أرقام مسطحة: أعمدة الجدول وسطر التدقيق معًا. */
function columns(settings: InstallmentSettings) {
  return {
    firstPaymentMinor: settings.firstPaymentMinor,
    weeklyCount6: settings.counts.halfYear.weekly,
    monthlyCount6: settings.counts.halfYear.monthly,
    weeklyCount12: settings.counts.year.weekly,
    monthlyCount12: settings.counts.year.monthly,
    graceDays: settings.graceDays,
    freezeDays: settings.freezeDays,
  };
}

function auditData(before: InstallmentSettings, after: InstallmentSettings) {
  const old = columns(before);
  return Object.fromEntries(
    Object.entries(columns(after)).flatMap(([key, value]) => {
      const previous = old[key as keyof typeof old];
      return previous === value
        ? []
        : [
            [`${key}Before`, previous],
            [`${key}After`, value],
          ];
    }),
  );
}

async function updateInTransaction(
  tx: Tx,
  input: UpdateInstallmentSettingsInput,
): Promise<Result<{ readonly changed: boolean }, DomainError>> {
  // قفل صف النادي: يتسلسل به الحفظ الأول قبل وجود صف الإعدادات
  const clubs = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM clubs WHERE id = ${input.clubId}::uuid FOR UPDATE`;
  if (clubs.length === 0) {
    return err(new DomainError("not_found", "club.not_found"));
  }
  const current = await getInstallmentSettings(tx, input.clubId);
  if (current.lockToken !== input.lockToken) {
    return err(new DomainError("conflict", "installments.stale_edit"));
  }
  if (sameInstallmentSettings(current.settings, input.settings)) {
    return ok({ changed: false });
  }
  const updatedAt = new Date(Math.max(input.now.getTime(), Number(current.lockToken) + 1));
  const data = { ...columns(input.settings), updatedAt };
  await tx.installmentSettings.upsert({
    where: { clubId: input.clubId },
    create: { clubId: input.clubId, ...data },
    update: data,
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "club",
    entityId: input.clubId,
    action: INSTALLMENT_SETTINGS_AUDIT_ACTION,
    fromState: null,
    toState: null,
    actor: input.actor,
    data: auditData(current.settings, input.settings),
    at: input.now,
  });
  return ok({ changed: true });
}

/** يحفظ الإعدادات مع سطر تدقيق بما تغيّر. رمز قفل قديم ⇒ `installments.stale_edit`. */
export function updateInstallmentSettings(
  db: Db,
  input: UpdateInstallmentSettingsInput,
): Promise<Result<{ readonly changed: boolean }, DomainError>> {
  return inTransaction(db, (tx) => updateInTransaction(tx, input));
}

export const INSTALLMENTS_OPENED_ACTION = "installments_opened";
export const INSTALLMENTS_CLOSED_ACTION = "installments_closed";

/** يفتح التقسيط للعملاء أو يغلقه. الإغلاق يمنع الاتفاقات الجديدة وحدها، والقائمة تمضي بمواعيدها. */
export function setInstallmentsOpen(
  db: Db,
  input: Omit<UpdateInstallmentSettingsInput, "settings" | "lockToken"> & {
    readonly open: boolean;
  },
): Promise<Result<{ readonly changed: boolean }, DomainError>> {
  return inTransaction<{ readonly changed: boolean }>(db, async (tx) => {
    const { clubId, open, actor, now } = input;
    await tx.$queryRaw`SELECT id FROM clubs WHERE id = ${clubId}::uuid FOR UPDATE`;
    const current = await getInstallmentSettings(tx, clubId);
    if (current.enabled === open) {
      return ok({ changed: false });
    }
    const updatedAt = new Date(Math.max(now.getTime(), Number(current.lockToken) + 1));
    await tx.installmentSettings.upsert({
      where: { clubId },
      create: { clubId, ...columns(current.settings), enabled: open, updatedAt },
      update: { enabled: open, updatedAt },
    });
    await writeAudit(tx, {
      ...{ clubId, entityType: "club", entityId: clubId, actor, data: {}, at: now },
      ...{ action: open ? INSTALLMENTS_OPENED_ACTION : INSTALLMENTS_CLOSED_ACTION },
      ...{ fromState: null, toState: null },
    });
    return ok({ changed: true });
  });
}
