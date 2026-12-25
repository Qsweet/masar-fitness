import type { Dictionary } from "@/i18n/dictionaries";

type PlansCopy = Dictionary["plans"];

/** نصوص شبكة الباقات التي يعرضها مكوّن المتصفح، لا غير. */
export type PlanGridLabels = Pick<
  PlansCopy,
  "optionsLabel" | "bestValue" | "includesAll" | "startsOnPayment" | "details" | "choose"
>;

/**
 * ما يُرسل إلى مكوّن المتصفح من نصوص الباقات. قوالب سطر الدفعات وأسماء المزوّدين لا تدخل حمولة الصفحة:
 * السطر الجاهز (`installmentText`) يُحسب على الخادم حين يُفعَّل مزوّد، وبلا مفاتيح لا اسم مزوّد في مصدر الصفحة.
 */
export function planGridLabels(plans: PlansCopy): PlanGridLabels {
  return {
    optionsLabel: plans.optionsLabel,
    bestValue: plans.bestValue,
    includesAll: plans.includesAll,
    startsOnPayment: plans.startsOnPayment,
    details: plans.details,
    choose: plans.choose,
  };
}
