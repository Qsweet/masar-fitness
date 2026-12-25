import "server-only";
import { LEAD_LIMITS } from "@/config/leads";
import { addressSubject } from "../http/client-ip";
import { consumeLimits } from "../rate-limit/shared";

/**
 * حد حفظ طلبات الزوار: العدّادات المشتركة في القاعدة (`rate_limit_counters`)، العنوان أولًا ثم الجوال إن
 * كُتب. الرفض (ومنه عطل المحدِّد: يفشل مغلقًا) يعني «لا يُحفظ صف»، لا «يُمنع الزائر»: واتساب قناته الأساسية.
 */
export async function reserveLeadSubmit(
  ip: string,
  mobile: string | null,
  now: Date,
): Promise<boolean> {
  const outcome = await consumeLimits(
    [
      { rule: LEAD_LIMITS.ipWindow, subject: addressSubject(ip) },
      ...(mobile === null ? [] : [{ rule: LEAD_LIMITS.mobileWindow, subject: mobile }]),
    ],
    now,
  );
  return outcome.allowed;
}
