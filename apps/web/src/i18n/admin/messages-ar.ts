/** رسائل العميل في صفحة الطلب، وتنبيه ما لم يصل منها في «نظرة عامة» (القرار 148). */
export const messagesAr = {
  title: "رسائل العميل",
  columns: { kind: "الرسالة", state: "الحالة", attempts: "المحاولات", attemptedAt: "آخر محاولة" },
  kinds: { receipt: "إيصال الدفع", activation: "رابط الدخول إلى يلا ستارت" },
  states: {
    pending: "بانتظار الإرسال",
    sending: "يُرسل الآن",
    sent: "أُرسلت",
    failed: "لم تُرسل",
    possibly_delivered: "ربما وصلت: اسأل العميل",
    predates_queue: "لم تُرسل: سبقت الطابور",
    skipped: "لا تلزم",
  },
  predatesHint: "يمكن للعميل طلب رابط من صفحة الدخول.",
  never: "لم تُجرَّب",
  /** {count} عدد الطلبات، {days} الأيام. */
  alertTitle: "رسائل لم يتأكد وصولها",
  alertBody:
    "عدد الطلبات خلال آخر {days} أيام: {count}. لن يُعاد إرسالها آليًا، فتواصل مع أصحابها. الأحدث:",
} as const;
