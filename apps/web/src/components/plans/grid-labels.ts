import type { Dictionary } from "@/i18n/dictionaries";

type PlansCopy = Dictionary["plans"];

/** نصوص شبكة الباقات التي يعرضها مكوّن المتصفح، لا غير. */
export interface PlanGridLabels extends Pick<PlansCopy, "optionsLabel" | "bestValue" | "choose"> {
  /** «تفاصيل الاشتراك»؛ غائب في الرئيسية: زر واحد لكل بطاقة (القرار 175). */
  readonly details: string | undefined;
}

/**
 * ما يُرسل إلى مكوّن المتصفح من نصوص الباقات. قوالب سطر الدفعات وأسماء المزوّدين لا تدخل حمولة الصفحة:
 * السطر الجاهز (`installmentText`) يُحسب على الخادم حين يُفعَّل مزوّد، وبلا مفاتيح لا اسم مزوّد في مصدر الصفحة.
 */
export function planGridLabels(plans: PlansCopy, withDetails: boolean): PlanGridLabels {
  return {
    optionsLabel: plans.optionsLabel,
    bestValue: plans.bestValue,
    choose: plans.choose,
    details: withDetails ? plans.details : undefined,
  };
}
