import type { OnlineGender, OnlineGoalId } from "@masar/domain";

/** يُفتح بـ`<a>` لا `Link`: تحميل كامل يحذف التفضيلات من العنوان قبل تحميل أي وسم إعلاني (القرار 169). */
export function buildOfferHref(base: string, gender: OnlineGender, goal: OnlineGoalId): string {
  const [path = base, existingQuery = ""] = base.split("?");
  const qs = new URLSearchParams(existingQuery);
  qs.set("gender", gender);
  qs.set("goal", goal);
  return `${path}?${qs.toString()}`;
}
