import "server-only";
import type { CustomerSignInCounters, CustomerSignInProbe } from "@masar/db";
import { OTP_SEND_LIMITS, OTP_VERIFY_LIMITS } from "@/config/auth-limits";
import { addressSubject } from "../http/client-ip";
import {
  consumeLimits,
  limitRefusal,
  pairScope,
  rateLimitKey,
  type LimitOutcome,
  type LimitRefusal,
} from "../rate-limit/shared";

export type OtpSendDecision = "allowed" | "cooldown" | LimitRefusal;

/** حدود الجوال مع عنوان واحد، وحدود الجوال كله. */
const PAIR_RULES = [
  OTP_SEND_LIMITS.pairDay,
  OTP_VERIFY_LIMITS.pairHour,
  OTP_VERIFY_LIMITS.pairDay,
] as const;
const PHONE_RULES = [OTP_SEND_LIMITS.phoneDay, OTP_VERIFY_LIMITS.phoneDay] as const;

/**
 * حدود إرسال رمز الدخول (EA-008): العنوان، ثم الجوال من هذا العنوان، ثم الجوال كله. تُطبَّق **قبل** البحث عن
 * العميل وعلى كل رقم، فلا يختلف الرد بين رقم مسجَّل وغير مسجَّل.
 */
export async function decideOtpSend(
  ip: string,
  phoneE164: string,
  now: Date,
): Promise<OtpSendDecision> {
  const address = addressSubject(ip);
  const outcome = await consumeLimits(
    [
      { rule: OTP_SEND_LIMITS.ipWindow, subject: address },
      { rule: OTP_SEND_LIMITS.ipDay, subject: address },
      { rule: OTP_SEND_LIMITS.phoneCooldown, subject: phoneE164 },
      { rule: OTP_SEND_LIMITS.pairDay, subject: address, account: phoneE164 },
      { rule: OTP_SEND_LIMITS.phoneDay, subject: phoneE164 },
    ],
    now,
  );
  if (outcome.allowed) {
    return "allowed";
  }
  return outcome.scope === OTP_SEND_LIMITS.phoneCooldown.scope
    ? "cooldown"
    : limitRefusal(outcome.scope);
}

/**
 * يحجز محاولة تحقق قبل مقارنة الرمز. العدّاد مربوط بالجوال لا بالرمز، فإصدار رمز جديد لا يصفّره. الضيق على
 * (الجوال، العنوان) والواسع على الجوال: من يخمّن من عنوانه لا يقفل صاحب الجوال من عنوانه. المحاولة الناجحة
 * يردّها المستدعي (`releaseLimits`).
 */
export function reserveOtpVerification(ip: string, phoneE164: string): Promise<LimitOutcome> {
  const address = addressSubject(ip);
  return consumeLimits([
    { rule: OTP_VERIFY_LIMITS.ipWindow, subject: address },
    { rule: OTP_VERIFY_LIMITS.pairHour, subject: address, account: phoneE164 },
    { rule: OTP_VERIFY_LIMITS.pairDay, subject: address, account: phoneE164 },
    { rule: OTP_VERIFY_LIMITS.phoneDay, subject: phoneE164 },
  ]);
}

/** كل ما يمنع دخول هذا الجوال، لفكّه من اللوحة. حدود العنوان ليست منه: تخص الشبكة لا العميل. */
export function customerSignInCounters(phoneE164: string): CustomerSignInCounters {
  return {
    keys: [OTP_SEND_LIMITS.phoneCooldown, ...PHONE_RULES].map((rule) =>
      rateLimitKey(rule, phoneE164),
    ),
    scopes: PAIR_RULES.map((rule) => pairScope(rule, phoneE164)),
  };
}

/** العدّادات التي يعني بلوغ أحدها أن العميل ممنوع من الدخول، لعرضها في اللوحة. */
export function customerSignInProbes(phoneE164: string): readonly CustomerSignInProbe[] {
  return [
    ...PAIR_RULES.map((rule) => ({ scope: pairScope(rule, phoneE164), limit: rule.limit })),
    ...PHONE_RULES.map((rule) => ({ ...rateLimitKey(rule, phoneE164), limit: rule.limit })),
  ];
}
