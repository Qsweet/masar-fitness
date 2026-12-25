import { settingPagesAr } from "./settings-pages-ar";

const VISIBLE = "ظاهر في الموقع";
const PENDING = "بانتظار تأكيد المالك";
const PENDING_HINT = "مستورد من الموقع القديم ولم يُؤكَّد. ارفع العلامة بعد التأكد، ثم أظهره.";
const NONE = {} as const;

/** نصوص كل إعداد منظَّم: بيانات النادي والرئيسية. الصفحات في `settings-pages-ar.ts`. */
export const settingItemsAr = {
  "club.contact": {
    title: "التواصل والعنوان",
    lead: "الهاتف وواتساب والعنوان والخريطة. تظهر في التذييل وقسم التواصل وصفحة الموقع وبيانات محركات البحث.",
    fields: {
      phone: "هاتف النادي",
      whatsapp: "جوال واتساب",
      email: "البريد الإلكتروني",
      street: "الشارع والحي",
      locality: "المدينة",
      postalCode: "الرمز البريدي",
      latitude: "خط العرض",
      longitude: "خط الطول",
      mapUrl: "رابط ملف Google الرسمي",
      directionsUrl: "رابط الاتجاهات",
      plusCode: "رمز Plus Code",
    },
    hints: {
      email: "فارغ = لا يُعرض. البريد الرسمي لم يُؤكَّد بعد (info@mastersway.co أم بريد Gmail).",
      street: "كما في ملف Google: الرقم والطريق والرقم الإضافي والحي.",
      directionsUrl: "فارغ = رابط اتجاهات بالإحداثيات.",
      mapUrl: "على maps.app.goo.gl أو خرائط Google.",
    },
    options: NONE,
  },
  "club.social": {
    title: "الحسابات الاجتماعية",
    lead: "روابط حسابات النادي في التذييل. الحقل الفارغ لا يُعرض.",
    fields: { instagram: "إنستجرام", x: "إكس", snapchat: "سناب شات", tiktok: "تيك توك" },
    hints: NONE,
    options: NONE,
  },
  "club.facts": {
    title: "الحقائق والسجلات",
    lead: "سنة التأسيس، وعدد الأجهزة، والسجل التجاري والرقم الضريبي. الرقم لا يُعرض حتى تفعّل عرضه.",
    fields: {
      foundedYear: "سنة التأسيس",
      machinesOver: "عدد أجهزة صالة الحديد (أكثر من)",
      commercialRegistration: "رقم السجل التجاري",
      showCommercialRegistration: "اعرض السجل التجاري في التذييل",
      vatNumber: "الرقم الضريبي",
      showVatNumber: "اعرض الرقم الضريبي في التذييل",
    },
    hints: {
      machinesOver: "فارغ = لا يُعرض الرقم. «أكثر من 60 جهازًا» من الموقع القديم ولم يُؤكَّد.",
      commercialRegistration:
        "الموقع القديم يعرض 7003597346 في شارة المتجر. أكّد الرقم ونوعه قبل إدخاله.",
      vatNumber: "15 رقمًا. الموقع القديم لا يعرض رقمًا ضريبيًا.",
    },
    options: NONE,
  },
  "club.rating": {
    title: "تقييم Google",
    lead: "سطر التقييم في الرئيسية وصفحة الاشتراكات، وشارة التقييم في الرئيسية. الأرقام من ملف Google نفسه، وتُحدَّث هنا كلما تغيّرت.",
    fields: {
      showLine: "اعرض سطر التقييم في الرئيسية وصفحة الاشتراكات",
      value: "التقييم",
      count: "عدد المراجعات",
      show: "اعرض شارة التقييم في الرئيسية",
      asOf: "تاريخ القراءة",
    },
    hints: {
      showLine:
        "يظهر بالتقييم وعدد المراجعات، ويفتح ملف النادي على Google (رابط الخريطة في «التواصل والعنوان»).",
      value: "من 5، بخانة عشرية واحدة.",
      count: "رقم صحيح بلا فواصل.",
      show: "تلزمها القيمة والعدد وتاريخ القراءة معًا.",
      asOf: "اليوم الذي قرأت فيه الرقم من Google.",
    },
    options: NONE,
  },
  "club.paymentMarks": {
    title: "شعارات طرق الدفع",
    lead: "ما يظهر في شريط التذييل. فعّل ما تقبله بوابة الدفع فعلًا وحده.",
    fields: {
      mada: "مدى",
      applePay: "Apple Pay",
      stcPay: "STC Pay",
      tabby: "تابي",
      tamara: "تمارا",
      bank: "تحويل بنكي",
    },
    hints: {
      stcPay: "مطفأ حتى تؤكد قبوله في بوابة الدفع الجديدة.",
      tabby: "التقسيط لم يُؤكَّد في البوابة الجديدة.",
      tamara: "التقسيط لم يُؤكَّد في البوابة الجديدة.",
    },
    options: NONE,
  },
  "club.hours": {
    title: "أوقات العمل",
    lead: "المعتاد للنادي والمسبح، وفترات خاصة (رمضان، العيد) بمدى تاريخ. الفترة السارية تحل محل المعتاد باسمها في الموقع.",
    fields: {
      gym: "النادي",
      pool: "المسبح",
      satThu: "السبت – الخميس",
      fri: "الجمعة",
      opens: "يفتح",
      closes: "يغلق",
      specials: "الفترات الخاصة",
      name: "اسم الفترة",
      from: "من يوم",
      to: "إلى يوم",
      closed: "النادي مغلق طوال الفترة",
    },
    hints: {
      closes: "الإغلاق قبل الافتتاح يعني بعد منتصف الليل.",
      specials: "حتى 100 يوم للفترة، بلا تداخل. أضف رمضان والعيد حين تُعرف أوقاتهما.",
    },
    options: NONE,
  },
  "home.sections": {
    title: "أقسام الرئيسية",
    lead: "رتّب الأقسام وأخفِ ما لا تريده. الواجهة أولًا دائمًا، والقسم الفارغ لا يُرسم.",
    fields: {
      items: "الأقسام بترتيبها",
      id: "القسم",
      visible: VISIBLE,
    },
    hints: {
      items:
        "الاشتراكات ومن نحن والتواصل لا تُخفى. العروض نفسها تُدار من «المبيعات ← عروض الواجهة»، والقسم لا يُرسم بلا عرض سارٍ.",
    },
    options: {
      id: {
        highlights: "ما يميز النادي",
        goals: "الأهداف",
        facilities: "المرافق",
        stats: "الأرقام",
        offers: "العروض",
        plans: "الاشتراكات",
        about: "من نحن",
        services: "البرامج",
        team: "فريق التدريب",
        reviews: "التقييم وآراء الأعضاء",
        faq: "الأسئلة الشائعة",
        hours: "أوقات العمل",
        cta: "دعوة الاشتراك",
        contact: "التواصل",
      },
    },
  },
  "home.faq": {
    title: "الأسئلة الشائعة",
    lead: "أسئلة الرئيسية وأجوبتها. القسم لا يُرسم بلا سؤال ظاهر. لا سعر في الجواب: الأسعار من الباقات.",
    fields: {
      items: "الأسئلة",
      question: "السؤال",
      answer: "الجواب",
      visible: VISIBLE,
      pending: PENDING,
    },
    hints: { pending: PENDING_HINT },
    options: NONE,
  },
  "home.facilities": {
    title: "قائمة المرافق",
    lead: "قائمة مختصرة بمرافق النادي تحت بطاقات المرافق في الرئيسية وفي صفحة الموقع.",
    fields: {
      items: "المرافق",
      icon: "الأيقونة",
      name: "الاسم",
      detail: "سطر تفصيل",
      visible: VISIBLE,
      pending: PENDING,
    },
    hints: { pending: PENDING_HINT },
    options: {
      icon: {
        dumbbell: "أثقال",
        waves: "ماء",
        flame: "حرارة",
        users: "مجموعة",
        heart: "صحة",
        clock: "وقت",
      },
    },
  },
  "home.testimonials": {
    title: "آراء الأعضاء",
    lead: "آراء تظهر في الرئيسية. لا يظهر رأي بلا موافقة صاحبه المسجَّلة هنا. الاسم اختياري.",
    fields: {
      items: "الآراء",
      quote: "نص الرأي",
      author: "اسم صاحب الرأي",
      source: "المصدر",
      consent: "وافق صاحب الرأي على نشره (مطلوب)",
      visible: VISIBLE,
    },
    hints: {
      author: "اختياري: الاسم الأول أو فارغ. لا يُنشر اسم بلا إذن صاحبه.",
      quote: "بنصه كما كُتب. ما يذكر مدربًا باسمه يحتاج موافقة المدرب أيضًا.",
    },
    options: { source: { google: "مراجعة على Google", member: "عضو في النادي" } },
  },
  "site.announcement": {
    title: "شريط الإعلان",
    lead: "سطر أعلى كل صفحة: نص ورابط اختياري ونافذة زمنية. لا سعر في النص: الرابط يقود إلى الباقة.",
    fields: {
      enabled: "فعّل الشريط",
      text: "نص الإعلان",
      linkKind: "الرابط",
      linkPath: "المسار الداخلي",
      linkLabel: "نص الرابط",
      from: "يبدأ يوم",
      to: "ينتهي يوم",
      dismissible: "يستطيع الزائر إخفاءه",
    },
    hints: {
      linkPath: "صفحة من الموقع، مثل ‎/memberships‎ أو ‎/#plans‎.",
      from: "فارغ = يبدأ فورًا.",
      to: "فارغ = بلا نهاية. النافذة حتى 90 يومًا.",
    },
    options: {
      linkKind: { none: "بلا رابط", internal: "صفحة في الموقع", whatsapp: "واتساب النادي" },
    },
  },
  ...settingPagesAr,
} as const;
