/**
 * نصوص «شركاء المتجر»: الشركاء وعروضهم ورموز الخصم. خرائط `categories` و`benefitKinds` و`modes`
 * و`tiers` و`quotas` بمفاتيح المجال (`@masar/domain` partners/perks)، و`partnersErrorsAr`
 * و`partnersNoticesAr` أسباب ثابتة يكتبها الكود.
 */
export const partnersAr = {
  title: "شركاء المتجر",
  lead: "الجهات التي تقدّم مزايا لأعضاء النادي، وعروضها، ورموز الخصم المتاحة لكل عرض.",
  add: "أضف شريكًا",
  export: "تصدير التسوية",
  viewStore: "عرض المتجر",
  statsLabel: "ملخص الشركاء",
  stats: {
    partners: "الشركاء",
    /** {count}: عدد الشركاء النشطين. */
    partnersHint: "النشطون: {count}",
    offers: "عروض نشطة",
    /** {count}: كل العروض. */
    offersHint: "كل العروض: {count}",
    codes: "رموز متاحة",
    codesHint: "لم يأخذها عضو بعد",
    sales: "مبيعات عبر الشركاء",
    /** {count}: عدد الاستفادات المؤكدة. */
    salesHint: "استفادات مؤكدة: {count}",
  },
  partner: {
    active: "نشط",
    paused: "موقوف",
    pause: "أوقف الشريك",
    resume: "فعّل الشريك",
    addOffer: "أضف عرضًا",
    /** بمفاتيح `PartnerPinState` من `@masar/db`. */
    pinStates: {
      none: "بلا رمز بوابة",
      legacy: "بوابة الشريك مفعّلة برمز قديم لم يُفحص طوله بعد: يُفضَّل تغييره",
      short: "بوابة الشريك مفعّلة برمز قصير: غيّره",
      strong: "بوابة الشريك مفعّلة",
    },
    /** {percent}: نسبة العمولة. */
    commission: "عمولة {percent}%",
    noOffers: "لا عروض لهذا الشريك بعد.",
  },
  access: {
    newPin: "رمز بوابة جديد",
    /** {min}: أقل طول للرمز. */
    newPinHint: "{min} خانات على الأقل، بلا تكرار ولا تتابع. الحفظ يُخرج كل أجهزة الشريك.",
    submit: "غيّر الرمز",
    locked: "الدخول مقفل: محاولات خاطئة كثيرة",
    unlock: "فك القفل",
    /** {partner}: اسم الشريك، لقارئ الشاشة. */
    unlockLabel: "فك قفل دخول {partner}",
  },
  offers: {
    /** {partner}: اسم الشريك، لقارئ الشاشة. */
    caption: "عروض {partner}",
    columns: {
      offer: "العرض",
      mode: "طريقة الاستفادة",
      tier: "لمن",
      codes: "رموز متاحة",
      claims: "استفادات",
      redeemed: "مؤكدة",
      status: "الحالة",
    },
    actionsLabel: "أفعال العرض",
    active: "نشط",
    paused: "موقوف",
    pause: "أوقف",
    resume: "فعّل",
    addCodes: "أضف رموزًا",
    /** {offer}: عنوان العرض، لقارئ الشاشة. */
    pauseLabel: "أوقف العرض {offer}",
    resumeLabel: "فعّل العرض {offer}",
    addCodesLabel: "أضف رموزًا للعرض {offer}",
  },
  empty: {
    title: "لا شركاء بعد",
    lead: "أضف أول شريك، ثم أضف عروضه. يظهر العرض النشط لأعضاء النادي في المتجر.",
  },
  categories: {
    meals: "مطاعم صحية",
    coffee: "مقاهٍ مختصة",
    nutrition: "مكملات وتغذية",
    recovery: "استشفاء وعيادات",
    labs: "مختبرات وفحوصات",
    apparel: "ملابس رياضية",
  },
  benefitKinds: {
    percentage_discount: "خصم بنسبة",
    fixed_discount: "خصم بمبلغ ثابت",
    free_item: "منتج أو جلسة مجانية",
    bundle: "باقة خاصة",
  },
  modes: {
    qr_voucher: "قسيمة تُمسح في الفرع",
    unique_code: "رمز خاص بكل عضو",
    shared_code: "رمز واحد للجميع",
  },
  tiers: {
    any_active_member: "كل الأعضاء النشطين",
    active_club_member: "أعضاء النادي",
    active_azm_member: "مشتركو يلا ستارت",
    vip_annual: "الاشتراك السنوي",
  },
  quotas: {
    monthly: "مرة في الشهر",
    weekly: "مرة في الأسبوع",
    once: "مرة واحدة",
  },
  newPartner: {
    title: "شريك جديد",
    lead: "يُضاف الشريك نشطًا، ولا يظهر في المتجر حتى يكون له عرض نشط.",
    section: "بيانات الشريك",
    sectionLead: "الاسم والتصنيف يظهران لأعضاء النادي في المتجر.",
    name: "اسم الشريك",
    slug: "الاسم في الرابط",
    slugHint: "حروف إنجليزية صغيرة وأرقام وشرطات، مثل healthy-bowl. لا يتغير بعد الحفظ.",
    category: "التصنيف",
    city: "المدينة",
    website: "الموقع الإلكتروني",
    websiteHint: "اختياري، ويبدأ بـ‎https://‎",
    accessSection: "البوابة والعمولة",
    accessLead: "يدخل الشريك بوابته ليؤكد استفادات الأعضاء. العمولة تدخل ملف التسوية.",
    pin: "رمز دخول البوابة",
    pinHint: "اختياري، و8 خانات على الأقل بلا تكرار ولا تتابع. بلا رمز لا يدخل الشريك البوابة.",
    commission: "نسبة العمولة (%)",
    commissionHint: "من 0 إلى 100، وبخانتين عشريتين على الأكثر.",
    submit: "أضف الشريك",
  },
  newOffer: {
    title: "عرض جديد",
    lead: "يُنشر العرض نشطًا ويظهر في المتجر لمن يحق له فور حفظه.",
    section: "العرض",
    sectionLead: "ما يقرؤه العضو في بطاقة العرض.",
    partner: "الشريك",
    offerTitle: "عنوان العرض",
    offerTitleHint: "مثل: خصم 25% على الوجبات اليومية",
    badge: "نص الشارة",
    badgeHint: "كلمتان على البطاقة، مثل: خصم 25%",
    subtitle: "وصف قصير",
    subtitleHint: "اختياري. سطر عن شروط العرض أو فروعه.",
    rulesSection: "قواعد الاستفادة",
    rulesLead: "من يستفيد، وكم مرة، وكيف يثبت الشريك الاستفادة.",
    kind: "نوع الميزة",
    mode: "طريقة الاستفادة",
    tier: "لمن",
    quota: "عدد المرات",
    sharedCode: "الرمز المشترك",
    sharedCodeHint: "لطريقة «رمز واحد للجميع» فقط.",
    submit: "انشر العرض",
    noPartners: "أضف شريكًا أولًا.",
  },
  codes: {
    title: "رموز الخصم",
    lead: "كل عضو يأخذ رمزًا واحدًا من المخزون. الرمز المكرر يُتجاهل.",
    section: "أضف رموزًا",
    /** {max}: أقصى عدد رموز في المرة. */
    sectionLead:
      "ارفع ملف CSV من الشريك أو الصق الرموز، رمز في كل سطر. الحد في المرة الواحدة: {max}.",
    offer: "العرض",
    file: "ملف CSV",
    fileHint: "اختياري، وحجمه 512 كيلوبايت على الأكثر.",
    text: "أو الصق الرموز",
    submit: "أضف الرموز",
    noOffers: "لا عرض بطريقة «رمز خاص بكل عضو». أضف عرضًا بهذه الطريقة أولًا.",
    /** {added}: ما أُضيف، {total}: ما في الملف. */
    imported: "الرموز المضافة: {added} من {total}. الرمز الموجود مسبقًا لا يُضاف مرتين.",
  },
  breadcrumbs: { newPartner: "شريك جديد", newOffer: "عرض جديد", codes: "رموز الخصم" },
} as const;

export const partnersErrorsAr = {
  "partners.invalid_partner": "تحقق من اسم الشريك واسمه في الرابط وتصنيفه.",
  "partners.slug_taken": "هذا الاسم في الرابط مستعمل لشريك آخر.",
  "partners.invalid_commission": "نسبة العمولة من 0 إلى 100، وبخانتين عشريتين على الأكثر.",
  "partners.invalid_website": "عنوان الموقع يبدأ بـ‎https://‎",
  "partners.invalid_pin":
    "رمز بوابة الشريك من 8 إلى 64 خانة، بلا تكرار ولا تتابع مثل 12345678. لم يُحفظ شيء.",
  "partners.invalid_offer": "أكمل الشريك وعنوان العرض ونص الشارة.",
  "partners.partner_not_found": "الشريك غير موجود.",
  "partners.offer_not_found": "العرض غير موجود.",
  "partners.file_too_large": "الملف أكبر من 512 كيلوبايت، أو النص الملصق أطول من 200 ألف حرف.",
  "partners.codes_out_of_range": "أدخل رمزًا واحدًا على الأقل، ولا تتجاوز 5,000 في المرة الواحدة.",
} as const;

export const partnersNoticesAr = {
  partner_created: "أُضيف الشريك.",
  partner_offer_created: "نُشر العرض.",
  partner_pin_changed: "حُفظ الرمز الجديد، وخرجت كل أجهزة الشريك. سلّمه الرمز بنفسك.",
} as const;
