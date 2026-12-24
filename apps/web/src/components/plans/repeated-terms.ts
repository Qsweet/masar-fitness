import type { PlanView } from "./plan-view";

/** المدد المكررة بين الاشتراكات المعروضة: مقاطعها في المبدّل تحتاج اسم الاشتراك لتتميز. */
export function repeatedTerms(plans: readonly Pick<PlanView, "term">[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const plan of plans) {
    (seen.has(plan.term) ? repeated : seen).add(plan.term);
  }
  return repeated;
}
