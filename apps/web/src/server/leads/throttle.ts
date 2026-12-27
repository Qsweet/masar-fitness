import "server-only";
import { LEAD_LIMITS } from "@/config/leads";
import { addressSubject } from "../http/client-ip";
import { consumeLimits } from "../rate-limit/shared";

/** `limited`: حدٌّ بُلغ. `unavailable`: المحدِّد نفسه تعطّل (قاعدة أو غياب مفتاح البصمة) ففشل مغلقًا. */
export type LeadSubmitDecision = "allowed" | "limited" | "unavailable";

export function limitDecision(
  outcome: Awaited<ReturnType<typeof consumeLimits>>,
): LeadSubmitDecision {
  if (outcome.allowed) {
    return "allowed";
  }
  return outcome.scope === null ? "unavailable" : "limited";
}

/**
 * حدّا العنوان، قبل أي قراءة أو كتابة: عشر دقائق ثم اليوم (العدّادات المشتركة `rate_limit_counters`، وعنوان
 * آخر قفزة كما في بقية الحدود). غير `allowed` يعني «لا يُحفظ صف ولا يُقرأ»، لا «يُمنع الزائر»: واتساب قناته.
 */
export async function reserveLeadAddress(ip: string, now: Date): Promise<LeadSubmitDecision> {
  const subject = addressSubject(ip);
  return limitDecision(
    await consumeLimits(
      [
        { rule: LEAD_LIMITS.ipWindow, subject },
        { rule: LEAD_LIMITS.ipDay, subject },
      ],
      now,
    ),
  );
}

/** حد الجوال على الحفظ وحده: يُفحص بعد قراءة تذكرة محفوظة، فمن له تذكرة يراها ولو بلغ جواله حدّه. */
export async function reserveLeadMobile(mobile: string, now: Date): Promise<LeadSubmitDecision> {
  return limitDecision(
    await consumeLimits([{ rule: LEAD_LIMITS.mobileWindow, subject: mobile }], now),
  );
}
