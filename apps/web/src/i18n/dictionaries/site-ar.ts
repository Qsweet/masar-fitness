import type { Widen } from "./widen";

/**
 * نصوص الأقسام والصفحات المضافة مع استيراد الموقع القديم (docs/research/OLD_SITE_GAP.md): الأسئلة الشائعة،
 * شريط الإعلان، الصفحتان القانونيتان، صفحة الموقع، صفحات البرامج. الحقائق (العنوان، الأوقات، الأسئلة
 * نفسها، نص الشروط) ليست هنا: تأتي من الإعدادات المنظَّمة.
 */
export const siteAr = {
  faq: {
    eyebrow: "الأسئلة الشائعة",
    title: "أسئلة قبل الاشتراك",
    lead: "إجابات قصيرة عن النادي ومرافقه وأوقاته.",
  },
  announcement: { label: "إعلان", dismiss: "أخفِ الإعلان" },
  legal: {
    terms: {
      title: "الشروط والأحكام",
      metaDescription:
        "شروط استخدام موقع نادي مسار الأبطال في بريدة وشروط الاشتراك والتجميد والدفع.",
    },
    returns: {
      title: "سياسة الاسترجاع والتجميد",
      metaDescription: "سياسة نادي مسار الأبطال في بريدة لتجميد الاشتراك وترقيته وأخطاء الدفع.",
    },
    /** {date}: تاريخ مكتوب */
    updated: "آخر تحديث: {date}",
  },
  locationPage: {
    metaTitle: "موقع نادي مسار الأبطال في بريدة والاتجاهات",
    metaDescription:
      "عنوان نادي مسار الأبطال الرياضي في حي الرحاب ببريدة، ورابط الخريطة والاتجاهات، وأوقات العمل، وطرق التواصل قبل الزيارة.",
    eyebrow: "زرنا في بريدة",
    title: "موقع النادي والاتجاهات",
    lead: "النادي في حي الرحاب ببريدة. افتح الخريطة لتبدأ الملاحة من موقعك.",
    addressTitle: "العنوان",
    plusCode: "رمز الموقع (Plus Code)",
    mapAction: "افتح في خرائط Google",
    directionsAction: "ابدأ الاتجاهات",
    hoursTitle: "أوقات العمل",
    contactTitle: "تواصل قبل الزيارة",
    call: "اتصل بالنادي",
    parkingTitle: "المواقف",
    arrivalTitle: "عند الوصول",
    facilitiesTitle: "في النادي",
    membershipsAction: "شاهد الاشتراكات",
  },
  programs: {
    eyebrow: "برامج النادي",
    includesTitle: "ماذا يشمل البرنامج",
    priceTitle: "السعر والحجز",
    priceOnRequest: "السعر عند التواصل. راسلنا على واتساب لمعرفة الباقات المتاحة وترتيب البداية.",
    ask: "استفسر عبر واتساب",
    otherTitle: "برامج أخرى",
    guidesTitle: "اقرأ قبل أن تبدأ",
    locationLink: "موقع النادي والاتجاهات",
    metaTitles: {
      personalTraining: "التدريب الشخصي في بريدة",
      rehab: "التأهيل الرياضي بعد الإصابة في بريدة",
      swimming: "تعليم السباحة للكبار في بريدة",
    },
  },
} as const;

export type SiteDictionary = Widen<typeof siteAr>;
