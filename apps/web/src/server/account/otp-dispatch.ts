import "server-only";
import { issueCustomerOtpChallengeAfterCooldown } from "@masar/db";
import { OTP_COOLDOWN_MS } from "@/config/auth-limits";
import type { Locale } from "@/i18n/locales";
import { getDb } from "@/server/db";
import { logger } from "@/server/logger";
import { sendCustomerMessage, type CustomerMessageResult } from "@/server/messaging/transport";

export interface OtpRecipient {
  readonly clubId: string;
  readonly phoneE164: string;
  readonly locale: Locale;
  readonly now: Date;
}

export type OtpDispatch =
  | { readonly status: "not_registered" | "cooldown" }
  | {
      readonly status: "sent" | "failed";
      readonly code: string;
      readonly channel: CustomerMessageResult["channel"];
    };

function otpText(code: string, locale: Locale): string {
  return locale === "ar"
    ? `رمز الدخول إلى حسابك في مسار الأبطال: ${code} (صالح لمدة 5 دقائق). لا تشاركه مع أحد.`
    : `Your Masar Al-Abtal login code is ${code} (valid for 5 minutes). Never share this code.`;
}

/** يصدر الرمز ويرسله إن كان الرقم لعميل مسجَّل. */
export async function dispatchOtp(recipient: OtpRecipient): Promise<OtpDispatch> {
  const { clubId, phoneE164, locale, now } = recipient;
  const db = getDb();
  const customer = await db.customer.findFirst({
    where: { clubId, phoneE164 },
    select: { id: true },
  });
  if (customer === null) {
    return { status: "not_registered" };
  }
  // طبقة ثانية تحت حد الإرسال المشترك: الفحص والإصدار ذرّيان في القاعدة
  const challenge = await issueCustomerOtpChallengeAfterCooldown(
    db,
    clubId,
    phoneE164,
    OTP_COOLDOWN_MS,
    now,
  );
  if (challenge === null) {
    return { status: "cooldown" };
  }
  const { code } = challenge;
  const delivery = await sendCustomerMessage({
    phoneE164,
    text: otpText(code, locale),
    kind: "otp",
  });
  return { status: delivery.delivered ? "sent" : "failed", code, channel: delivery.channel };
}

/**
 * الإرسال بعد الرد: لا نتيجته ولا زمنه يصلان إلى الطالب، وإلا كشفا أن الرقم مسجَّل. الفشل يُسجَّل للمشغّل
 * بلا رقم ولا رمز.
 */
export async function dispatchOtpInBackground(recipient: OtpRecipient): Promise<void> {
  try {
    const result = await dispatchOtp(recipient);
    if (result.status === "failed") {
      logger.error("account.otp_delivery_failed", { channel: result.channel });
    }
  } catch (error) {
    logger.error("account.otp_dispatch_failed", { error });
  }
}
