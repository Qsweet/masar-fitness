"use server";

import { parseSaudiMobile } from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import { loadMemberSnapshot, type MemberSnapshot } from "./lookup";

/** الرقم التجريبي الوحيد المسموح بالاستعلام عنه في بيئة المعاينة قبل تفعيل مصادقة OTP. */
export const DEMO_MEMBER_PHONE = "0550123456";
const DEMO_MEMBER_RESULT = parseSaudiMobile(DEMO_MEMBER_PHONE);

export interface MemberLookupResult {
  readonly ok: boolean;
  readonly snapshot: MemberSnapshot | null;
}

/**
 * بوابة أمنية (Sprint 0 / SEC-01):
 * - يمنع أي استعلام غير مصادق في الإنتاج العام (`SITE_INDEXABLE=true`) لمنع تسريب PII (PDPL Art. 20).
 * - في بيئات المعاينة فقط، يحصر الاستعلام بالرقم التجريبي المبذور وحده لمنع تعداد أرقام العملاء الحقيقيين.
 */
export async function lookupMemberAction(
  rawPhone: string,
  locale: Locale,
): Promise<MemberLookupResult> {
  if (process.env.SITE_INDEXABLE === "true") {
    return { ok: false, snapshot: null };
  }
  const parsed = parseSaudiMobile(rawPhone);
  if (!parsed.ok || !DEMO_MEMBER_RESULT.ok || parsed.value !== DEMO_MEMBER_RESULT.value) {
    return { ok: false, snapshot: null };
  }
  const snapshot = await loadMemberSnapshot(DEMO_MEMBER_PHONE, locale);
  if (snapshot === null) {
    return { ok: false, snapshot: null };
  }
  return { ok: true, snapshot };
}
