/**
 * باقات التدريب الشخصي كما أرسلها المالك (docs/CATALOG_2027.md البند 30). الأسعار والحصص من نصه، والصلاحية
 * ومدة الحصة اعتمدها في 2026-12-27 (القرار 187). الأسماء الإنجليزية ترجمة يراجعها قبل العرض. بعد أول
 * استيراد يُعدَّل كل رقم من اللوحة لا من هنا.
 */
import type { LocalizedText } from "@masar/domain";

export interface PtPackageLine {
  readonly id: string;
  readonly slug: string;
  readonly name: LocalizedText;
  readonly paidSessions: number;
  readonly freeSessions: number;
  readonly validityDays: number;
  readonly priceMinor: number;
}

export interface PtImportData {
  /** يُختم به كل سطر في سجل التدقيق، فلا يُستورد مرتين. */
  readonly key: string;
  readonly sessionMinutes: number;
  readonly packages: readonly PtPackageLine[];
}

export const PT_PACKAGES_2027: PtImportData = {
  key: "pt-2027",
  sessionMinutes: 60,
  packages: [
    {
      id: "pt:start",
      slug: "personal-training-start",
      name: { ar: "باقة البداية", en: "Start package" },
      paidSessions: 6,
      freeSessions: 2,
      validityDays: 45,
      priceMinor: 67_500,
    },
    {
      id: "pt:progress",
      slug: "personal-training-progress",
      name: { ar: "باقة التطور", en: "Progress package" },
      paidSessions: 12,
      freeSessions: 3,
      validityDays: 60,
      priceMinor: 127_500,
    },
    {
      id: "pt:achievement",
      slug: "personal-training-achievement",
      name: { ar: "باقة الإنجاز", en: "Achievement package" },
      paidSessions: 24,
      freeSessions: 4,
      validityDays: 120,
      priceMinor: 239_900,
    },
    {
      id: "pt:distinction",
      slug: "personal-training-distinction",
      name: { ar: "باقة التميز", en: "Distinction package" },
      paidSessions: 30,
      freeSessions: 5,
      validityDays: 150,
      priceMinor: 327_500,
    },
  ],
};
