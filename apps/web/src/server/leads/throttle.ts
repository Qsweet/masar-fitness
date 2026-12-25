import "server-only";
import { LEAD_LIMITS } from "@/config/leads";
import { addressSubject } from "../http/client-ip";
import { consumeLimits } from "../rate-limit/shared";

/** `limited`: حدٌّ بُلغ. `unavailable`: المحدِّد نفسه تعطّل (قاعدة أو غياب مفتاح البصمة) ففشل مغلقًا. */
export type LeadSubmitDecision = "allowed" | "limited" | "unavailable";

/**
 * حد حفظ طلبات الزوار: العدّادات المشتركة في القاعدة (`rate_limit_counters`)، العنوان أولًا ثم الجوال إن
 * كُتب. غير `allowed` يعني «لا يُحفظ صف»، لا «يُمنع الزائر»: واتساب قناته الأساسية.
 */
export async function reserveLeadSubmit(
  ip: string,
  mobile: string | null,
  now: Date,
): Promise<LeadSubmitDecision> {
  const outcome = await consumeLimits(
    [
      { rule: LEAD_LIMITS.ipWindow, subject: addressSubject(ip) },
      ...(mobile === null ? [] : [{ rule: LEAD_LIMITS.mobileWindow, subject: mobile }]),
    ],
    now,
  );
  if (outcome.allowed) {
    return "allowed";
  }
  return outcome.scope === null ? "unavailable" : "limited";
}
