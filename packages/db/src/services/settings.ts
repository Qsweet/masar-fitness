/**
 * إعدادات الخدمات للنادي (القرار 174): نافذة حصص كل فئة، وتأكيد المالك لترخيص التأهيل الرياضي. ساعات المرفق
 * المنشورة تأتي من إعداد المحتوى `club.hours` ويمرّرها المنادي: هذه الحزمة لا تعرف افتراضيات الموقع.
 */
import {
  DomainError,
  OWNER_LESSON_WINDOWS,
  err,
  isMinuteWindow,
  isServiceCategory,
  ok,
  type HoursSetting,
  type MinuteWindow,
  type Result,
  type ServiceCategory,
  type VenueRules,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";

/** نوافذ المالك، ويغلبها صف النادي للفئة. */
export async function loadVenueRules(
  db: Db | Tx,
  clubId: string,
  facilityHours: HoursSetting,
): Promise<VenueRules> {
  const rows = await db.serviceLessonWindow.findMany({ where: { clubId } });
  const overrides = Object.fromEntries(
    rows
      .filter((row) => isServiceCategory(row.category))
      .map((row) => [row.category, { startMinute: row.startMinute, endMinute: row.endMinute }]),
  );
  return { facilityHours, lessonWindows: { ...OWNER_LESSON_WINDOWS, ...overrides } };
}

export interface SetLessonWindowInput {
  readonly clubId: string;
  readonly category: ServiceCategory;
  /** null يعيد الفئة إلى نافذة المالك. */
  readonly window: MinuteWindow | null;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** يحفظ نافذة حصص فئة مع سطر تدقيق. تسري على كل موعد يُنشأ أو يُعرض أو يُحجز بعدها. */
export async function setServiceLessonWindow(
  db: Db,
  input: SetLessonWindowInput,
): Promise<Result<{ changed: boolean }, DomainError>> {
  const { clubId, category, window, now } = input;
  if (window !== null && !isMinuteWindow(window)) {
    return err(new DomainError("validation", "service_settings.lesson_window_invalid"));
  }
  return inTransaction<{ changed: boolean }>(db, async (tx) => {
    const key = { clubId_category: { clubId, category } };
    const before = await tx.serviceLessonWindow.findUnique({ where: key });
    if (window === null) {
      if (before === null) {
        return ok({ changed: false });
      }
      await tx.serviceLessonWindow.delete({ where: key });
    } else {
      await tx.serviceLessonWindow.upsert({
        where: key,
        create: { clubId, category, ...window, updatedAt: now },
        update: { ...window, updatedAt: now },
      });
    }
    await writeAudit(tx, {
      clubId,
      entityType: "club",
      entityId: clubId,
      action: "service_lesson_window_set",
      fromState: null,
      toState: null,
      actor: input.actor,
      data: {
        category,
        startMinute: window?.startMinute ?? null,
        endMinute: window?.endMinute ?? null,
      },
      at: now,
    });
    return ok({ changed: true });
  });
}

export interface RehabLicence {
  readonly confirmedBy: string;
  readonly confirmedAt: Date;
}

/** تأكيد المالك لترخيص التأهيل، أو null ما دام غائبًا (الافتراضي). */
export async function getRehabLicence(db: Db | Tx, clubId: string): Promise<RehabLicence | null> {
  const row = await db.serviceSettings.findUnique({ where: { clubId } });
  const confirmedBy = row?.rehabLicenceConfirmedBy ?? null;
  const confirmedAt = row?.rehabLicenceConfirmedAt ?? null;
  return confirmedBy === null || confirmedAt === null ? null : { confirmedBy, confirmedAt };
}

export interface RehabLicenceInput {
  readonly clubId: string;
  /** موظف بدور المالك في النادي نفسه. غيره يُرفض. */
  readonly staffId: string;
  /** false يسحب التأكيد، فيتوقف بيع التأهيل. */
  readonly confirmed: boolean;
  readonly now: Date;
}

/**
 * يسجّل تأكيد المالك أن التأهيل الرياضي ضمن ترخيص المنشأة والمدرب، باسمه ووقته، أو يسحبه. إقرار صريح من
 * المالك وحده: لا يُفترض ولا يُزرع.
 */
export async function confirmRehabLicence(
  db: Db,
  input: RehabLicenceInput,
): Promise<Result<{ changed: boolean }, DomainError>> {
  const { clubId, staffId, confirmed, now } = input;
  return inTransaction<{ changed: boolean }>(db, async (tx) => {
    const owner = await tx.staffUser.findFirst({
      where: { id: staffId, clubId, role: "owner", status: "active" },
      select: { id: true },
    });
    if (owner === null) {
      return err(new DomainError("forbidden", "service_settings.owner_only"));
    }
    const before = await getRehabLicence(tx, clubId);
    if ((before !== null) === confirmed) {
      return ok({ changed: false });
    }
    const licence = confirmed
      ? { rehabLicenceConfirmedBy: staffId, rehabLicenceConfirmedAt: now }
      : { rehabLicenceConfirmedBy: null, rehabLicenceConfirmedAt: null };
    await tx.serviceSettings.upsert({
      where: { clubId },
      create: { clubId, ...licence, updatedAt: now },
      update: { ...licence, updatedAt: now },
    });
    await writeAudit(tx, {
      clubId,
      entityType: "club",
      entityId: clubId,
      action: confirmed ? "service_rehab_licence_confirmed" : "service_rehab_licence_withdrawn",
      fromState: null,
      toState: null,
      actor: `staff:${staffId}`,
      data: {},
      at: now,
    });
    return ok({ changed: true });
  });
}
