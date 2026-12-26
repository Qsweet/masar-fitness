import { parseTrialDays } from "../../../online/trial";
import type { SettingIssue } from "../check";
import { bool, text, type ShapeValue } from "../spec";

/**
 * التجربة المجانية ليلا ستارت (القرار 184): مغلقة حتى يفعّلها المالك وينشر. `meals` هي الخدمة الاختيارية
 * الوحيدة فوق التمارين.
 */
const DAYS_LENGTH = 2;

export const TRIAL_SHAPE = {
  enabled: bool(),
  days: text("int", DAYS_LENGTH, true),
  meals: bool(),
};
export type TrialSetting = ShapeValue<typeof TRIAL_SHAPE>;

export function checkTrial(value: TrialSetting): SettingIssue[] {
  return parseTrialDays(value.days) === null
    ? [{ field: "days", reason: "settings.trial_days" }]
    : [];
}
