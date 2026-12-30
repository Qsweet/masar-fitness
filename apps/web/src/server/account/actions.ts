"use server";

import {
  createCustomerSession,
  ensureVerifiedCustomer,
  verifyCustomerOtpChallenge,
} from "@masar/db";
import { parseSaudiMobile } from "@masar/domain";
import { after } from "next/server";
import { defaultDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { requestIp } from "@/server/checkout/throttle";
import { getDb } from "@/server/db";
import { signInCodesAvailable } from "@/server/messaging/transport";
import { previewShortcutsAllowed } from "@/server/preview-mode";
import { limitRefusal, releaseLimits, type LimitRefusal } from "@/server/rate-limit/shared";
import { refreshClubMember } from "./club-member";
import { DEMO_MEMBER_PHONE } from "./demo";
import { loadMemberSnapshot, type MemberSnapshot } from "./lookup";
import { dispatchOtp, dispatchOtpInBackground, type OtpRecipient } from "./otp-dispatch";
import { revokeCustomerSessionCookie, setCustomerSessionCookie } from "./session";
import { decideOtpSend, reserveOtpVerification } from "./throttle";

const DEMO_MEMBER_RESULT = parseSaudiMobile(DEMO_MEMBER_PHONE);

export interface MemberLookupResult {
  readonly ok: boolean;
  readonly snapshot: MemberSnapshot | null;
}

export interface RequestOtpResult {
  readonly ok: boolean;
  readonly message: string;
  /** يُعرض فقط حين تُفتح اختصارات المعاينة (`previewShortcutsAllowed`) وتغيب بوابة SMS، لتسهيل الاختبار. */
  readonly previewCode?: string | undefined;
}

export interface VerifyOtpResult {
  readonly ok: boolean;
  readonly message: string;
  readonly snapshot: MemberSnapshot | null;
}

type RequestRefusal = "mobileInvalid" | "cooldown" | "gatewayOff" | "sendFailed" | LimitRefusal;

/** عطل المحدِّد ليس ذنب العميل، وحد 24 ساعة لا ينتهي بعد دقائق: لكلٍّ نصه. */
const LIMIT_MESSAGES: Record<LimitRefusal, { readonly ar: string; readonly en: string }> = {
  short: bothLocales("short"),
  daily: bothLocales("daily"),
  unavailable: bothLocales("unavailable"),
};

function bothLocales(kind: LimitRefusal) {
  return {
    ar: defaultDictionary("ar").signInLimits[kind],
    en: defaultDictionary("en").signInLimits[kind],
  };
}

function requestRefusal(reason: RequestRefusal, locale: Locale): RequestOtpResult {
  const messages: Record<RequestRefusal, { readonly ar: string; readonly en: string }> = {
    mobileInvalid: {
      ar: "أدخل رقم جوال سعودي صحيح (مثل 05XXXXXXXX).",
      en: "Enter a valid Saudi mobile number (e.g. 05XXXXXXXX).",
    },
    cooldown: {
      ar: "انتظر دقيقة قبل طلب رمز تحقق جديد.",
      en: "Please wait a minute before requesting a new code.",
    },
    ...LIMIT_MESSAGES,
    gatewayOff: {
      ar: "بوابة رسائل التحقق غير مفعّلة حاليًا — تواصل مع استقبال النادي.",
      en: "Verification SMS gateway is not active yet — please contact reception.",
    },
    sendFailed: { ar: "تعذّر إرسال الرمز حاليًا.", en: "Unable to send code right now." },
  };
  return { ok: false, message: messages[reason][locale] };
}

/** المعاينة المثبتة وحدها: ترد بالنتيجة الصريحة وبالرمز، على بيانات غير حقيقية. */
async function requestOtpInPreview(
  recipient: OtpRecipient,
  sent: RequestOtpResult,
): Promise<RequestOtpResult> {
  const { locale } = recipient;
  const result = await dispatchOtp(recipient);
  switch (result.status) {
    case "not_registered":
      return {
        ok: false,
        message:
          locale === "ar"
            ? "لم يُعثر على عضوية مسجّلة بهذا الرقم بعد."
            : "No registered membership was found for this number yet.",
      };
    case "cooldown":
      return requestRefusal("cooldown", locale);
    case "failed":
      return requestRefusal("gatewayOff", locale);
    case "sent":
      return result.channel === "preview" ? { ...sent, previewCode: result.code } : sent;
  }
}

/**
 * يصدر رمز تحقق OTP من 6 أرقام لرقم الجوال السعودي ويرسله عبر بوابة الرسائل المهيّأة. الرد لا يعتمد على
 * وجود الرقم لدينا: الحدود وفحص البوابة قبل البحث عن العميل، والبحث والإرسال بعد الرد (EA-008).
 */
export async function requestMemberOtpAction(
  rawPhone: string,
  locale: Locale,
): Promise<RequestOtpResult> {
  const parsed = parseSaudiMobile(rawPhone);
  if (!parsed.ok) {
    return requestRefusal("mobileInvalid", locale);
  }
  const now = new Date();
  const decision = await decideOtpSend(await requestIp(), parsed.value, now);
  if (decision !== "allowed") {
    return requestRefusal(decision, locale);
  }
  if (!signInCodesAvailable()) {
    return requestRefusal("gatewayOff", locale);
  }
  const club = await getDb().club.findFirst({ select: { id: true } });
  if (club === null) {
    return requestRefusal("sendFailed", locale);
  }
  const recipient: OtpRecipient = { clubId: club.id, phoneE164: parsed.value, locale, now };
  const sent: RequestOtpResult = {
    ok: true,
    message:
      locale === "ar"
        ? "إذا كان رقمك مسجّلًا لدينا فقد أرسلنا رمز التحقق من 6 أرقام إلى جوالك. لم يصلك خلال دقيقتين؟ راسلنا على واتساب."
        : "If your number is registered, a 6-digit verification code has been sent. Nothing after two minutes? Message us on WhatsApp.",
  };
  // الرمز لا يرجع للمتصفح إلا في معاينة مثبتة: غياب الفهرسة وحده لا يكفي (يفشل مغلقًا)
  if (previewShortcutsAllowed()) {
    return requestOtpInPreview(recipient, sent);
  }
  after(() => dispatchOtpInBackground(recipient));
  return sent;
}

/** يقارن الرمز ويرجع معرّف العميل، أو null لكل فشل. */
async function customerForCode(
  clubId: string,
  phoneE164: string,
  code: string,
): Promise<string | null> {
  const db = getDb();
  if (!(await verifyCustomerOtpChallenge(db, clubId, phoneE164, code))) {
    return null;
  }
  return ensureVerifiedCustomer(db, clubId, phoneE164);
}

/** يتحقق من رمز OTP، وينشئ جلسة عميل موثّقة لمدة 30 يومًا في كوكي `masar_customer_session`. */
export async function verifyMemberOtpAction(
  rawPhone: string,
  rawCode: string,
  locale: Locale,
): Promise<VerifyOtpResult> {
  const invalid: VerifyOtpResult = {
    ok: false,
    message:
      locale === "ar"
        ? "رمز التحقق غير صحيح أو انتهت صلاحيته."
        : "The verification code is invalid or expired.",
    snapshot: null,
  };
  const parsed = parseSaudiMobile(rawPhone);
  if (!parsed.ok || rawCode.trim().length === 0) {
    return invalid;
  }
  // الحجز قبل المقارنة وعلى كل رقم: لا يتجاوزه تزامن، ولا يفرّق بين مسجَّل وغيره
  const reserved = await reserveOtpVerification(await requestIp(), parsed.value);
  if (!reserved.allowed) {
    return { ...invalid, message: LIMIT_MESSAGES[limitRefusal(reserved.scope)][locale] };
  }
  const db = getDb();
  const club = await db.club.findFirst({ select: { id: true } });
  const customerId = club === null ? null : await customerForCode(club.id, parsed.value, rawCode);
  if (club === null || customerId === null) {
    return invalid;
  }
  await releaseLimits(reserved.leases);
  const session = await createCustomerSession(db, club.id, customerId);
  await setCustomerSessionCookie(session.token, session.expiresAt);
  await refreshClubMember({ customerId, phoneE164: parsed.value });
  const snapshot = await loadMemberSnapshot(parsed.value, locale);
  return {
    ok: snapshot !== null,
    message: locale === "ar" ? "تم تسجيل الدخول بنجاح." : "Signed in successfully.",
    snapshot,
  };
}

/**
 * دخول فوري للحساب التجريبي في بيئة المعاينة فقط (مع إنشاء جلسة حقيقية ليختبر المتجر `/store`).
 * مغلق ما لم تُفتح اختصارات المعاينة بدليل صريح (`previewShortcutsAllowed`)، لا بغياب الفهرسة وحده.
 */
export async function lookupMemberAction(
  rawPhone: string,
  locale: Locale,
): Promise<MemberLookupResult> {
  if (!previewShortcutsAllowed()) {
    return { ok: false, snapshot: null };
  }
  const parsed = parseSaudiMobile(rawPhone);
  if (!parsed.ok || !DEMO_MEMBER_RESULT.ok || parsed.value !== DEMO_MEMBER_RESULT.value) {
    return { ok: false, snapshot: null };
  }
  const db = getDb();
  const customer = await db.customer.findFirst({
    where: { phoneE164: parsed.value },
    select: { id: true, clubId: true },
  });
  if (customer !== null) {
    const session = await createCustomerSession(db, customer.clubId, customer.id);
    await setCustomerSessionCookie(session.token, session.expiresAt);
  }
  const snapshot = await loadMemberSnapshot(DEMO_MEMBER_PHONE, locale);
  if (snapshot === null) {
    return { ok: false, snapshot: null };
  }
  return { ok: true, snapshot };
}

/** يسجّل خروج المشترك ويلغي جلسته في قاعدة البيانات. */
export async function signOutMemberAction(): Promise<void> {
  await revokeCustomerSessionCookie();
}
