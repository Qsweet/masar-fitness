/** نصوص «عروض الواجهة» في اللوحة (القرارات 116–118). */
export const salesShowcaseAr = {
  title: "عروض الواجهة",
  lead: "عروض تظهر في صفحة الاشتراكات وفي الرئيسية بعدّاد حتى نهايتها. السعر من الباقة وعرض التسعير، لا يُكتب هنا.",
  add: "أضف عرضًا",
  columns: {
    title: "العرض",
    action: "الزر",
    window: "النافذة",
    order: "الترتيب",
    state: "الحالة",
  },
  /** {name}: عنوان العرض، لقارئ الشاشة. */
  open: "افتح {name}",
  ctaKinds: { buy: "شراء باقة", whatsapp: "واتساب" },
  /** {from} و{until}: تاريخان بتوقيت النادي. */
  windowBounded: "من {from} إلى {until}",
  windowOpen: "من {from}، بلا نهاية",
  windowLinked: "نافذة عرض التسعير",
  states: {
    hidden: "مخفي",
    scheduled: "مجدول",
    live: "ظاهر الآن",
    ended: "انتهى",
    not_applied: "لا يُطبَّق الآن",
  },
  stateHints: {
    not_applied:
      "في نافذته لكنه لا يظهر: الباقة لا تُباع، أو خصم عرض التسعير متوقف أو مستنفد أو مقيَّد بجمهور.",
  },
  empty: {
    title: "لا عروض واجهة بعد",
    lead: "أضف عرضًا بزر شراء لباقة (مع عرض تسعير تلقائي إن شئت) أو بزر واتساب.",
  },
  new: { title: "عرض واجهة جديد", lead: "يُنشأ كما تحفظه: مخفيًا ما لم تختر «ظاهر»." },
  edit: { lead: "التغيير يسري في الموقع من الطلب التالي، بلا نشر." },
  preview: {
    title: "المعاينة",
    lead: "البطاقة كما تظهر في الموقع الآن بآخر ما حُفظ، بلغتيها، ولو كان العرض مخفيًا.",
    stateNote: "حالة العرض الآن: {state}",
  },
  form: {
    textsTitle: "النصوص",
    textsLead: "العنوان باللغتين إلزامي. الوصف والشارة اختياريان، سطر واحد لكلٍّ.",
    title: "العنوان",
    description: "الوصف",
    badge: "الشارة",
    badgeHint: "كلمة أو كلمتان فوق العنوان، مثل «لفترة محدودة». حتى 24 محرفًا.",
    imageTitle: "الصورة",
    imageLead: "اختيارية، من مكتبة الصور. تظهر أعلى البطاقة.",
    noImage: "بلا صورة",
    actionTitle: "الزر والسعر",
    actionLead:
      "الشراء يأخذ العميل إلى السلة بالباقة، وخصم عرض التسعير التلقائي يُطبَّق فيها وحده. والشراء الإلكتروني مغلق يصير الزر واتساب.",
    cta: "نوع الزر",
    product: "الباقة",
    productNone: "بلا باقة",
    productHint: "إلزامية لزر الشراء ولعرض السعر.",
    promotion: "عرض التسعير",
    promotionNone: "بلا عرض تسعير",
    promotionHint:
      "تلقائي فقط (بلا رمز) ويشمل الباقة. نافذته هي نافذة هذا العرض: ينتهيان معًا، فحقلا الوقت يُتركان.",
    whatsappMessage: "رسالة واتساب الجاهزة",
    whatsappHint: "إلزامية لزر واتساب، باللغتين.",
    showPrice: "اعرض السعر",
    showPriceHint:
      "يُحسب من الباقة وعرض التسعير كما تحسبه السلة، شاملًا الضريبة. لا يُكتب سعر هنا.",
    groupSize: "عدد الأشخاص",
    groupSizeHint: "اختياري، من 2 إلى 20: يظهر نصيب الشخص من الإجمالي.",
    timingTitle: "الوقت والظهور",
    timingLead: "بتوقيت النادي (الرياض). العدّاد يعدّ إلى النهاية الحقيقية، وبلا نهاية لا عدّاد.",
    startsAt: "يبدأ",
    endsAt: "ينتهي",
    endsAtHint: "اتركه فارغًا لعرض بلا نهاية.",
    linkedNote: "مربوط بعرض تسعير: الوقت من نافذته. غيّره من صفحة ذلك العرض.",
    sortOrder: "الترتيب",
    sortOrderHint: "الأصغر أولًا، من 0 إلى 999.",
    visible: "ظاهر في الموقع (في نافذته)",
    create: "أنشئ العرض",
    save: "احفظ",
    saveNote: "يسري في الموقع من الطلب التالي.",
    readOnly: "للقراءة فقط: تعديل العروض لمن يملك صلاحية العروض.",
  },
} as const;

export const showcaseErrorsAr = {
  "showcase.not_found": "العرض غير موجود.",
  "showcase.stale_edit": "عدّل موظف آخر هذا العرض. أعد تحميل الصفحة ثم عدّل.",
  "showcase.no_changes": "لا تغيير. لم يُحفظ شيء.",
  "showcase.title_required": "اكتب العنوان.",
  "showcase.message_required": "اكتب رسالة واتساب.",
  "showcase.cta_unknown": "اختر نوع الزر.",
  "showcase.product_required": "زر الشراء يحتاج باقة.",
  "showcase.product_unknown": "اختر باقة من القائمة.",
  "showcase.image_unknown": "اختر صورة من المكتبة.",
  "showcase.promotion_unknown": "اختر عرض تسعير غير مؤرشف من القائمة.",
  "showcase.promotion_coupon": "الكوبون لا يُربط: يحتاج رمزًا يكتبه العميل. اختر عرضًا تلقائيًا.",
  "showcase.promotion_needs_product": "عرض التسعير يحتاج باقة.",
  "showcase.promotion_scope": "عرض التسعير لا يشمل هذه الباقة.",
  "showcase.price_needs_product": "عرض السعر يحتاج باقة.",
  "showcase.group_invalid": "عدد الأشخاص من 2 إلى 20.",
  "showcase.group_needs_price": "عدد الأشخاص يحتاج «اعرض السعر».",
  "showcase.starts_required": "اختر وقت البداية.",
  "showcase.sort_invalid": "الترتيب رقم من 0 إلى 999.",
} as const;

export const showcaseNoticesAr = {
  showcase_offer_created: "أُنشئ العرض.",
  showcase_offer_updated: "حُفظ العرض. يسري في الموقع من الطلب التالي.",
} as const;

export const showcaseAuditActionsAr = {
  showcase_offer_created: "أُنشئ عرض واجهة",
  showcase_offer_updated: "عُدّل عرض واجهة",
} as const;

export const showcaseAuditDetailsAr = {
  cta: "الزر",
  visible: "ظاهر",
  sortOrder: "الترتيب",
  productId: "الباقة",
  promotionId: "عرض التسعير",
  showPrice: "يعرض السعر",
  groupSize: "عدد الأشخاص",
  endsAt: "النهاية",
} as const;

/** أسماء أعمدة عرض الواجهة في مفتاح `changed`. */
export const showcaseChangedFieldsAr = {
  titleAr: "العنوان بالعربية",
  titleEn: "العنوان بالإنجليزية",
  descriptionAr: "الوصف بالعربية",
  descriptionEn: "الوصف بالإنجليزية",
  badgeAr: "الشارة بالعربية",
  badgeEn: "الشارة بالإنجليزية",
  imageAssetId: "الصورة",
  cta: "الزر",
  whatsappMessageAr: "رسالة واتساب بالعربية",
  whatsappMessageEn: "رسالة واتساب بالإنجليزية",
  productId: "الباقة",
  promotionId: "عرض التسعير",
  showPrice: "عرض السعر",
  groupSize: "عدد الأشخاص",
  startsAt: "البداية",
  endsAt: "النهاية",
  sortOrder: "الترتيب",
  visible: "الظهور",
} as const;
