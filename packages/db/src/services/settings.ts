/**
 * إعدادات الخدمات للنادي (القرار 173). مهلة إلغاء العميل قبل الموعد: بلا صف أو NULL = لم يحسمها المالك، فلا
 * إلغاء ذاتي للعميل ولا قيمة بديلة في الكود.
 */
import { DomainError, err, ok, type Result } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";

/** أسبوعان بالدقائق، كما في قيد القاعدة. */
export const CANCEL_WINDOW_MAX_MINUTES = 20_160;

export async function getServiceCancelWindow(db: Db | Tx, clubId: string): Promise<number | null> {
  const row = await db.serviceSettings.findUnique({
    where: { clubId },
    select: { cancelWindowMinutes: true },
  });
  return row?.cancelWindowMinutes ?? null;
}

export interface SetCancelWindowInput {
  readonly clubId: string;
  /** null يعيدها غير محسومة. */
  readonly minutes: number | null;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** يحفظ المهلة مع سطر تدقيق بالقديم والجديد. تسري على كل إلغاء بعدها. */
export async function setServiceCancelWindow(
  db: Db,
  input: SetCancelWindowInput,
): Promise<Result<{ changed: boolean }, DomainError>> {
  const { minutes } = input;
  const valid =
    minutes === null ||
    (Number.isInteger(minutes) && minutes >= 0 && minutes <= CANCEL_WINDOW_MAX_MINUTES);
  if (!valid) {
    return err(new DomainError("validation", "service_settings.cancel_window_invalid"));
  }
  return inTransaction<{ changed: boolean }>(db, async (tx) => {
    const before = await getServiceCancelWindow(tx, input.clubId);
    if (before === minutes) {
      return ok({ changed: false });
    }
    await tx.serviceSettings.upsert({
      where: { clubId: input.clubId },
      create: { clubId: input.clubId, cancelWindowMinutes: minutes, updatedAt: input.now },
      update: { cancelWindowMinutes: minutes, updatedAt: input.now },
    });
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "club",
      entityId: input.clubId,
      action: "service_cancel_window_set",
      fromState: null,
      toState: null,
      actor: input.actor,
      data: { before, after: minutes },
      at: input.now,
    });
    return ok({ changed: true });
  });
}
