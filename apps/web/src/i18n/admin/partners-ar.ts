/** نصوص سجل التدقيق لبوابة الشركاء (EA-009). جزء من `auditAr`. */
export const partnerAuditActionsAr = {
  "partner.created": "أُضيف شريك",
  "partner.status_changed": "تغيّرت حالة الشريك",
  "partner_offer.created": "أُضيف عرض شريك",
  "partner_offer.status_changed": "تغيّرت حالة عرض الشريك",
  "partner_codes.imported": "رُفعت أكواد عرض الشريك",
  "partner.signed_in": "دخل الشريك بوابته",
  "partner.sign_in_failed": "دخول شريك فاشل",
  "partner.sign_in_locked": "قُفل دخول الشريك بعد محاولات كثيرة",
  "partner.sign_in_unlocked": "فُكّ قفل دخول الشريك",
  "partner.pin_changed": "غُيّر رمز بوابة الشريك",
} as const;

export const partnerAuditDetailsAr = {
  upgraded: "رُقّيت بصمة الرمز",
  revokedSessions: "الجلسات الملغاة",
  cleared: "العدّادات الممحوّة",
} as const;

export const partnerAuditReasonsAr = {
  bad_pin: "رمز خاطئ",
  no_pin: "شريك بلا رمز بوابة",
  unknown_partner: "لا شريك بهذا المعرّف",
} as const;
