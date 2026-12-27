import "server-only";
import { loadClubHours, syncAutoSlots } from "@masar/db";
import { getDb } from "../db";
import { logger } from "../logger";
import { isServicesEnabled } from "./enabled";

export interface AutoScheduleSummary {
  /** false: الخدمات مغلقة، فلم يُقرأ شيء. */
  readonly enabled: boolean;
  readonly coaches: number;
  readonly created: number;
  readonly removed: number;
  /** مواعيد محجوزة أُغلقت مقاعدها الشاغرة أو عادت. */
  readonly resized: number;
  readonly failed: number;
}

const IDLE = { coaches: 0, created: 0, removed: 0, resized: 0, failed: 0 };

/**
 * دورة المواعيد التلقائية (القرار 189): تفتح يومًا جديدًا كل يوم، وتطابق ما تغيّر من ساعات النادي والخدمة. تعمل من
 * عامل البريد كل خمس دقائق، وبعد حفظ ساعات الخدمة. بلا عمل: قراءات قليلة بلا قفل. بلا Next في سلسلتها.
 */
export async function runAutoSchedule(): Promise<AutoScheduleSummary> {
  if (!isServicesEnabled()) {
    return { enabled: false, ...IDLE };
  }
  const facilityHours = await loadClubHours(getDb());
  if (facilityHours === null) {
    logger.error("services.auto_schedule_hours_unreadable", {});
    return { enabled: true, ...IDLE, failed: 1 };
  }
  const run = await syncAutoSlots(getDb(), { facilityHours, now: new Date() });
  for (const { coachId, error } of run.failures) {
    logger.error("services.auto_schedule_failed", { coachId, error });
  }
  const { coaches, created, removed, resized, failures } = run;
  return { enabled: true, coaches, created, removed, resized, failed: failures.length };
}
