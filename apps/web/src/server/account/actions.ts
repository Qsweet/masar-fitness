"use server";

import type { Locale } from "@/i18n/locales";
import { loadMemberSnapshot, type MemberSnapshot } from "./lookup";

export interface MemberLookupResult {
  readonly ok: boolean;
  readonly snapshot: MemberSnapshot | null;
}

/** إجراء خادمي لتحميل بيانات المشترك الفعلية من قاعدة البيانات بناءً على الجوال السعودي. */
export async function lookupMemberAction(
  rawPhone: string,
  locale: Locale,
): Promise<MemberLookupResult> {
  const snapshot = await loadMemberSnapshot(rawPhone, locale);
  if (snapshot === null) {
    return { ok: false, snapshot: null };
  }
  return { ok: true, snapshot };
}
