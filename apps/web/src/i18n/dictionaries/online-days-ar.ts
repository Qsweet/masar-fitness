import { countText } from "../count";

const DAYS = { one: "يوم واحد", two: "يومان", few: "أيام", many: "يومًا" } as const;

/** «7 أيام» و«30 يومًا»: مدد يلا ستارت من أسبوع إلى سنة، فلا كلمة ثابتة بعد الرقم. */
export function daysText(days: number): string {
  return countText(days, DAYS);
}
