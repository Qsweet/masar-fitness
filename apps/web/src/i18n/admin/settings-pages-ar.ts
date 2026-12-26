const VISIBLE = "ظاهر في الموقع";
const PENDING = "بانتظار تأكيد المالك";
const PENDING_HINT = "مستورد من الموقع القديم ولم يُؤكَّد. ارفع العلامة بعد التأكد، ثم أظهره.";
const NONE = {} as const;

const LEGAL_FIELDS = {
  published: "انشر الصفحة",
  reviewed: "راجعه مختص قانوني",
  updatedOn: "تاريخ آخر تحديث",
  intro: "المقدمة",
  sections: "الأقسام",
  heading: "عنوان القسم",
  body: "فقرات القسم",
} as const;
const LEGAL_HINTS = {
  published: "قبل النشر الصفحة تردّ «غير موجودة» ولا تظهر في التذييل ولا خريطة الموقع.",
  reviewed: "النص مسودة من الموقع القديم. لا يُنشر قبل مراجعة مختص قانوني.",
  body: "كل سطر فقرة. نص عادي بلا وسوم. الملصوق من Word تُحوَّل أرقامه إلى 0-9 وتُضبط مسافاته وأسطره عند الحفظ، فراجعه بعده.",
} as const;

const YALLA_LEGAL_HINTS = {
  published:
    "قبل النشر الصفحة تردّ «غير موجودة» ولا يظهر رابطها. حين تُنشر صفحتا يلا ستارت معًا يذكرهما مربع الموافقة في الدفع.",
  reviewed: "فعّلها بعد أن يعتمد المستشار القانوني هذا النص نفسه.",
  intro: "اختيارية. موقع يلا ستارت بالعربية وحدها: خانات الإنجليزية لا تُعرض.",
  body: LEGAL_HINTS.body,
} as const;

const program = (title: string) =>
  ({
    title,
    lead: "وصف البرنامج في بطاقته بالرئيسية وفي صفحته. لا سعر هنا: السعر عند التواصل حتى يُضاف البرنامج إلى الكتالوج.",
    fields: {
      summary: "الوصف",
      note: "تنبيه",
      points: "ماذا يشمل",
      text: "النقطة",
      visible: VISIBLE,
      pending: PENDING,
    },
    hints: { note: "اختياري، يظهر تحت الوصف.", pending: PENDING_HINT },
    options: NONE,
  }) as const;

/** نصوص إعدادات الصفحات: القانونية للنادي وليلا ستارت، والموقع، والبرامج. */
export const settingPagesAr = {
  "legal.terms": {
    title: "الشروط والأحكام",
    lead: "صفحة ‎/terms‎: أقسام بعنوان وفقرات. مسودة من الموقع القديم، لا تُنشر قبل المراجعة القانونية.",
    fields: LEGAL_FIELDS,
    hints: LEGAL_HINTS,
    options: NONE,
  },
  "legal.returns": {
    title: "سياسة الاسترجاع والتجميد",
    lead: "صفحة ‎/returns‎: أقسام بعنوان وفقرات. مسودة من الموقع القديم، لا تُنشر قبل المراجعة القانونية.",
    fields: LEGAL_FIELDS,
    hints: LEGAL_HINTS,
    options: NONE,
  },
  "legal.yallaTerms": {
    title: "يلا ستارت: الشروط والأحكام",
    lead: "صفحة ‎/online/terms‎ في موقع يلا ستارت، مستقلة عن شروط النادي. فارغة حتى تلصق فيها النص المعتمد من المستشار القانوني.",
    fields: LEGAL_FIELDS,
    hints: YALLA_LEGAL_HINTS,
    options: NONE,
  },
  "legal.yallaReturns": {
    title: "يلا ستارت: سياسة الاسترداد",
    lead: "صفحة ‎/online/returns‎ في موقع يلا ستارت، مستقلة عن سياسة النادي. فارغة حتى تلصق فيها النص المعتمد من المستشار القانوني.",
    fields: LEGAL_FIELDS,
    hints: YALLA_LEGAL_HINTS,
    options: NONE,
  },
  "page.location": {
    title: "صفحة الموقع والاتجاهات",
    lead: "صفحة ‎/location‎ تعرض العنوان والخريطة والأوقات من إعداداتها. هنا ما يخص الوصول وحده.",
    fields: { parking: "المواقف", arrival: "ملاحظة الوصول" },
    hints: {
      parking: "فارغ = لا يُعرض. لا معلومة مؤكدة عن المواقف بعد.",
      arrival: "اختياري: علامة قريبة أو مدخل النادي.",
    },
    options: NONE,
  },
  "program.personalTraining": program("التدريب الشخصي"),
  "program.rehab": program("تأهيل الإصابات الرياضية"),
  "program.swimming": program("تعليم السباحة للكبار"),
} as const;
