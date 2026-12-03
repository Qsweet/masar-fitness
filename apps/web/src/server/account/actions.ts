"use server";

import {
  createCustomerSession,
  issueCustomerOtpChallenge,
  verifyCustomerOtpChallenge,
} from "@masar/db";
import { parseSaudiMobile } from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import { getDb } from "@/server/db";
import { sendCustomerMessage } from "@/server/messaging/transport";
import { DEMO_MEMBER_PHONE } from "./demo";
import { loadMemberSnapshot, type MemberSnapshot } from "./lookup";
import { revokeCustomerSessionCookie, setCustomerSessionCookie } from "./session";

const DEMO_MEMBER_RESULT = parseSaudiMobile(DEMO_MEMBER_PHONE);
const OTP_COOLDOWN_MS = 60_000;

export interface MemberLookupResult {
  readonly ok: boolean;
  readonly snapshot: MemberSnapshot | null;
}

export interface RequestOtpResult {
  readonly ok: boolean;
  readonly message: string;
  /** يُعرض فقط في بيئة المعاينة (`SITE_INDEXABLE !== "true"`) عند غياب بوابة SMS لتسهيل الاختبار. */
  readonly previewCode?: string | undefined;
}

export interface VerifyOtpResult {
  readonly ok: boolean;
  readonly message: string;
  readonly snapshot: MemberSnapshot | null;
}

function isProductionSite(): boolean {
  return process.env.SITE_INDEXABLE === "true";
}

function otpText(code: string, locale: Locale): string {
  return locale === "ar"
    ? `رمز الدخول إلى حسابك في مسار الأبطال: ${code} (صالح لمدة 5 دقائق). لا تشاركه مع أحد.`
    : `Your Masar Al-Abtal login code is ${code} (valid for 5 minutes). Never share this code.`;
}

async function dispatchOtpForCustomer(
  clubId: string,
  phoneE164: string,
  locale: Locale,
  sentMsg: string,
): Promise<RequestOtpResult> {
  const db = getDb();
  const isArabic = locale === "ar";
  const recent = await db.customerOtpChallenge.findFirst({
    where: {
      clubId,
      phoneE164,
      createdAt: { gt: new Date(Date.now() - OTP_COOLDOWN_MS) },
    },
    select: { id: true },
  });
  if (recent !== null) {
    return {
      ok: false,
      message: isArabic
        ? "انتظر دقيقة قبل طلب رمز تحقق جديد."
        : "Please wait a minute before requesting a new code.",
    };
  }
  const challenge = await issueCustomerOtpChallenge(db, clubId, phoneE164);
  const delivery = await sendCustomerMessage({
    phoneE164,
    text: otpText(challenge.code, locale),
    kind: "otp",
  });
  if (!delivery.delivered) {
    return {
      ok: false,
      message: isArabic
        ? "بوابة رسائل التحقق غير مفعّلة حاليًا — تواصل مع استقبال النادي."
        : "Verification SMS gateway is not active yet — please contact reception.",
    };
  }
  const previewCode =
    !isProductionSite() && delivery.channel === "preview" ? challenge.code : undefined;
  return { ok: true, message: sentMsg, previewCode };
}

/**
 * يصدر رمز تحقق OTP من 6 أرقام لرقم الجوال السعودي ويرسله عبر بوابة الرسائل المهيّأة.
 * يطبّق تهدئة 60 ثانية لمنع الإغراق ويخفي وجود الحساب في الإنتاج (PDPL Anti-Enumeration).
 */
export async function requestMemberOtpAction(
  rawPhone: string,
  locale: Locale,
): Promise<RequestOtpResult> {
  const isArabic = locale === "ar";
  const parsed = parseSaudiMobile(rawPhone);
  if (!parsed.ok) {
    return {
      ok: false,
      message: isArabic
        ? "أدخل رقم جوال سعودي صحيح (مثل 05XXXXXXXX)."
        : "Enter a valid Saudi mobile number (e.g. 05XXXXXXXX).",
    };
  }
  const db = getDb();
  const club = await db.club.findFirst({ select: { id: true } });
  if (club === null) {
    return {
      ok: false,
      message: isArabic ? "تعذّر إرسال الرمز حاليًا." : "Unable to send code right now.",
    };
  }
  const customer = await db.customer.findFirst({
    where: { clubId: club.id, phoneE164: parsed.value },
    select: { id: true },
  });
  const sentMsg = isArabic
    ? "إذا كان رقمك مسجّلًا لدينا فقد أرسلنا رمز التحقق من 6 أرقام إلى جوالك."
    : "If your number is registered, a 6-digit verification code has been sent.";
  if (customer === null) {
    return isProductionSite()
      ? { ok: true, message: sentMsg }
      : {
          ok: false,
          message: isArabic
            ? "لم يُعثر على عضوية مسجّلة بهذا الرقم بعد."
            : "No registered membership was found for this number yet.",
        };
  }
  return dispatchOtpForCustomer(club.id, parsed.value, locale, sentMsg);
}

/** يتحقق من رمز OTP، وينشئ جلسة عميل موثّقة لمدة 30 يومًا في كوكي `masar_customer_session`. */
export async function verifyMemberOtpAction(
  rawPhone: string,
  rawCode: string,
  locale: Locale,
): Promise<VerifyOtpResult> {
  const isArabic = locale === "ar";
  const invalidMsg = isArabic
    ? "رمز التحقق غير صحيح أو انتهت صلاحيته."
    : "The verification code is invalid or expired.";
  const parsed = parseSaudiMobile(rawPhone);
  if (!parsed.ok || rawCode.trim().length === 0) {
    return { ok: false, message: invalidMsg, snapshot: null };
  }
  const db = getDb();
  const club = await db.club.findFirst({ select: { id: true } });
  if (club === null) {
    return { ok: false, message: invalidMsg, snapshot: null };
  }
  const verified = await verifyCustomerOtpChallenge(db, club.id, parsed.value, rawCode);
  if (!verified) {
    return { ok: false, message: invalidMsg, snapshot: null };
  }
  const customer = await db.customer.findFirst({
    where: { clubId: club.id, phoneE164: parsed.value },
    select: { id: true },
  });
  if (customer === null) {
    return { ok: false, message: invalidMsg, snapshot: null };
  }
  const session = await createCustomerSession(db, club.id, customer.id);
  await setCustomerSessionCookie(session.token, session.expiresAt);
  const snapshot = await loadMemberSnapshot(parsed.value, locale);
  return {
    ok: snapshot !== null,
    message: isArabic ? "تم تسجيل الدخول بنجاح." : "Signed in successfully.",
    snapshot,
  };
}

/**
 * دخول فوري للحساب التجريبي في بيئة المعاينة فقط (مع إنشاء جلسة حقيقية ليختبر المتجر `/store`).
 * مغلق تمامًا في الإنتاج (`SITE_INDEXABLE=true`).
 */
export async function lookupMemberAction(
  rawPhone: string,
  locale: Locale,
): Promise<MemberLookupResult> {
  if (isProductionSite()) {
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
