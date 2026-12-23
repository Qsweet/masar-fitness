import "server-only";
import { LINK_CLAIM_LIMIT, LINK_SEND_LIMITS } from "@/config/auth-limits";
import { addressSubject } from "../http/client-ip";
import { consumeLimits, type LimitOutcome } from "../rate-limit/shared";

/** `unavailable`: تعطّل المحدِّد أو غاب مفتاحه. يُقارن بـ`"allowed"` صراحة: كل قيمة هنا نص غير فارغ. */
export type SignInDecision = "allowed" | "limited" | "unavailable";

function decision(outcome: LimitOutcome): SignInDecision {
  if (outcome.allowed) return "allowed";
  return outcome.scope === null ? "unavailable" : "limited";
}

/** طلب رابط دخول يلا ستارت: العنوان، ثم البريد من هذا العنوان، ثم البريد كله (موحَّدًا)، قبل البحث عن الاشتراك وعلى كل بريد. */
export async function allowSignInLink(ip: string, email: string): Promise<SignInDecision> {
  const address = addressSubject(ip);
  const outcome = await consumeLimits([
    { rule: LINK_SEND_LIMITS.ipWindow, subject: address },
    { rule: LINK_SEND_LIMITS.ipDay, subject: address },
    { rule: LINK_SEND_LIMITS.pairDay, subject: address, account: email },
    { rule: LINK_SEND_LIMITS.emailWindow, subject: email },
    { rule: LINK_SEND_LIMITS.emailDay, subject: email },
  ]);
  return decision(outcome);
}

/** استعمال رابط الدخول من هذا العنوان. الرابط نفسه 32 بايتًا عشوائيًا ويُستهلك مرة. */
export async function allowSignInClaim(ip: string): Promise<SignInDecision> {
  return decision(await consumeLimits([{ rule: LINK_CLAIM_LIMIT, subject: addressSubject(ip) }]));
}
