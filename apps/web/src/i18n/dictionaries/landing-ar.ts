import type { Widen } from "./widen";

/**
 * نصوص الواجهة والأقسام الجديدة في الرئيسية وشريط التبويب (القرار 57). العنوان والسطر التعريفي وأسماء
 * الأهداف والاشتراكات من تصميم المالك نفسه؛ الأرقام والحقائق من config/ عبر العناصر النائبة.
 */
export const landingAr = {
  hero: {
    /** سطر صغير فوق العنوان يسمّي النادي وفئته ومدينته */
    place: "نادي مسار الأبطال الرياضي · للرجال في بريدة",
    title: "أقوى نسخة منك",
    /** السطر الثاني من العنوان بالأصفر */
    slogan: "تبدأ هنا.",
    lead: "تجربة رياضية متكاملة تصنع الفرق في لياقتك وصحتك وأسلوب حياتك.",
    action: "اكتشف العضويات",
    /** تحت الزر. {price}: أقل سعر معروض من الكتالوج */
    fromPrice: "تبدأ العضويات من {price}",
    pause: "أوقف الفيديو",
    play: "شغّل الفيديو",
    scroll: "اكتشف المزيد",
    /** {term}: «12 شهرًا» */
    offerWith: "مع اشتراك {term}",
  },
  /** شريط الشرائح تحت الواجهة (docs/ADMIN_A3_SLIDER.md §10): تسميات وصول لا محتوى، والمحتوى من اللوحة. */
  slider: {
    label: "أبرز ما في النادي",
    /** {n}: رقم الشريحة، {total}: عددها. */
    slide: "الشريحة {n} من {total}",
    controls: "التحكم في الشرائح",
    previous: "الشريحة السابقة",
    next: "الشريحة التالية",
    pause: "أوقف التنقل التلقائي",
    play: "شغّل التنقل التلقائي",
    /** {n}: رقم الشريحة. */
    goTo: "اعرض الشريحة {n}",
    newTab: "(يفتح في لسان جديد)",
  },
  highlights: {
    title: "ما يميز النادي",
    items: [
      { title: "مسبح داخلي" },
      { title: "ساونا وجاكوزي" },
      { title: "حصص جماعية" },
      { title: "أجهزة Life Fitness" },
    ],
  },
  stats: {
    title: "النادي بالأرقام",
    founded: "منذ التأسيس في بريدة",
    rating: "تقييم النادي على Google",
    reviews: "مراجعة على Google",
    machines: "جهازًا في صالة الحديد",
    /** {date}: تاريخ القراءة */
    source: "تقييم Google وعدد مراجعاته بحسب ملف النادي على Google في {date}.",
    /** وسم المصدر الصغير فوق رقمَي Google (نص لا شعار) */
    sourceMark: "Google",
    /** البديل النصي لصف النجوم. {value}: «4.5»، {outOf}: «5» */
    stars: "{value} من {outOf} نجوم",
  },
  /** {amount} {unit}: «3.52 ⃁». السعر ÷ أيام المدة كاملة شاملة الأشهر المجانية. «نحو» كالشهري، لا «≈» */
  daily: "نحو {amount} {unit} يوميًا",
  dailyNote: "التكلفة اليومية تقريبية: الإجمالي على أيام المدة كاملة.",
  steps: {
    label: "خطوات الاشتراك",
    plan: "السلة",
    details: "البيانات",
    payment: "الدفع",
    /** {current} {total} لقارئ الشاشة */
    position: "الخطوة {current} من {total}",
  },
  tabs: {
    label: "التنقل السريع",
    home: "الرئيسية",
    memberships: "العضويات",
    yallaStart: "يلا ستارت",
    trial: "تجربة مجانية",
    account: "حسابي",
  },
  paymentSelector: {
    title: "اختر طريقة الدفع",
    secureNote: "دفع مشفّر وآمن 100% — لا نحفظ بيانات بطاقتك لدينا.",
    paySecurely: "ادفع الآن بأمان",
    methods: {
      tamara: "تمارا",
      tabby: "تابي",
      applePay: "Apple Pay",
      mada: "مدى / بطاقة",
    },
  },
  memberPortal: {
    metaTitle: "حساب المشترك",
    title: "حساب المشترك",
    greeting: "مرحباً، {name}",
    guestName: "بطل مسار",
    loginTitle: "دخول المشترك برقم الجوال",
    loginLead: "أدخل رقم جوالك السعودي المسجل في النادي لاستعراض عضويتك وبرنامجك وحجوزاتك.",
    mobileLabel: "رقم الجوال (05XXXXXXXX)",
    mobilePlaceholder: "05XXXXXXXX",
    mobileInvalid: "أدخل رقم جوال سعودي صحيح يبدأ بـ05.",
    loginAction: "دخول إلى حسابي",
    previewAction: "معاينة لوحة المشترك",
    previewBadge: "وضع المعاينة التفاعلي — الربط بالرسائل النصية (OTP) يُفعَّل عند الإطلاق.",
    logout: "تسجيل الخروج",
    nav: {
      overview: "الرئيسية",
      program: "برنامجي",
      bookings: "حجوزاتي",
      metrics: "قياسي",
      coach: "المدرب",
      settings: "الإعدادات",
    },
    currentMembership: "عضويتك الحالية",
    daysRemaining: "{days} يوم متبقية",
    firstDay: "أول يوم: {date}",
    lastDay: "آخر يوم: {date}",
    pendingMembership:
      "لك اشتراك مسجَّل لم يبدأ بعد، ولا تنقص مدته قبل أن يبدأ. للاستفسار تواصل مع النادي.",
    quickActions: {
      program: "برنامجك التدريبي",
      programSub: "جدول التمارين الأسبوعي والخطط النشطة",
      bookCoach: "حجز مدرب",
      bookCoachSub: "احجز جلسة تدريب شخصي أو تقييم",
      progress: "تحليل تطورك",
      progressSub: "تابع قياساتك وتطور لياقتك البدنية",
    },
    sections: {
      programLead: "جدول التمارين المقترح وفق هدفك الرياضي داخل صالة الحديد والتمارين الوظيفية.",
      bookingsLead: "إدارة حجوزات الحصص الجماعية وجلسات التدريب الشخصي والتأهيل.",
      metricsLead: "متابعة مؤشر اللياقة ومؤشر كتلة الجسم ومعدلات الحضور الأسبوعية.",
      coachLead: "التواصل المباشر مع المدرب المعتمد وحجز جلسة متابعة فردية.",
      settingsLead: "بيانات الحساب، رقم الجوال المسجل، وتفضيلات الإشعارات والخصوصية.",
      upgradeCta: "تجديد أو ترقية العضوية",
      aiCta: "تحديث تقييم MASAR FIT AI",
      whatsappCoach: "تواصل مع المدرب عبر واتساب",
    },
  },
  fitnessAi: {
    eyebrow: "MASAR FIT AI",
    title: "تقييمك الرياضي الذكي",
    lead: "أدخل بياناتك لتحصل على تحليل لحظي لمؤشر اللياقة وخطة مقترحة لهدفك.",
    age: "العمر",
    weight: "الوزن (كجم)",
    height: "الطول (سم)",
    goal: "الهدف",
    calculate: "احسب نتيجتي",
    startFree: "ابدأ التقييم المجاني",
    choosePlan: "اكتشف الباقات المناسبة",
    fitnessIndexLabel: "مؤشر اللياقة",
    bmiLabel: "مؤشر كتلة الجسم",
    levelLabel: "مستوى اللياقة",
    levels: {
      excellent: "ممتاز",
      good: "جيد جداً",
      moderate: "متوسط",
      starter: "تأسيسي",
    },
    goals: {
      weight_loss: "خسارة الوزن",
      muscle_gain: "بناء العضلات",
      rehab: "التأهيل الرياضي",
      fitness: "رفع اللياقة",
    },
    disclaimer: "تقييم إرشادي فوري لا يُحفظ في قاعدة البيانات ولا يُعد تشخيصًا طبيًا.",
  },
} as const;

export type LandingDictionary = Widen<typeof landingAr>;
