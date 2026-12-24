import "server-only";
import type { HealthClearance } from "@masar/domain";
import { mealsAllowed, memberHealthClearance } from "@/features/online/health-screening";
import { foodNeedsReview } from "@/features/online/model";
import { readMemberProfile } from "./profile-reader";

interface ScreenedEnrollment {
  readonly orderId: string;
  readonly profile: unknown;
  readonly surveyCompletedAt: Date | null;
}

export interface HealthGate {
  readonly clearance: HealthClearance;
  readonly mealsOpen: boolean;
  /** يجوز تسمية طعام أو عرض هدف غذائي: الوجبات مفتوحة، ولا حساسية ولا عدم تحمّل ولا صنف مجهول. */
  readonly foodCleared: boolean;
}

/** القراءة الوحيدة لبوابة السلامة من صف الاشتراك. ملف محذوف أو غير مقروء لا يفتح شيئًا. */
export function readHealthGate(enrollment: ScreenedEnrollment): HealthGate {
  const { meta, answers } = readMemberProfile(enrollment.orderId, enrollment.profile);
  const stored = {
    answers,
    femaleStage: meta.femaleStage,
    surveyCompletedAt: enrollment.surveyCompletedAt,
  };
  const mealsOpen = mealsAllowed(stored);
  return {
    clearance: memberHealthClearance(stored),
    mealsOpen,
    foodCleared: mealsOpen && !foodNeedsReview(answers),
  };
}
