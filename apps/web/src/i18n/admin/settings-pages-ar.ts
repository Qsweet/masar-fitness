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
/** شروط النادي وسياسة استرجاعه: يكفي لنشرهما اعتماد المالك (القرار 192). يلا ستارت والعقدان على مراجعة المختص. */
const CLUB_LEGAL_FIELDS = {
  ...LEGAL_FIELDS,
  reviewed: "اعتمده المالك للنشر",
} as const;
const LEGAL_HINTS = {
  published: "قبل النشر الصفحة تردّ «غير موجودة» ولا تظهر في التذييل ولا خريطة الموقع.",
  reviewed:
    "فعّلها بعد أن تقرأ النص كله بالعربية والإنجليزية وتعتمده. هي اعتماد المالك، وليست مراجعة قانونية.",
  body: "كل سطر فقرة. نص عادي بلا وسوم. الملصوق من Word تُحوَّل أرقامه إلى 0-9 وتُضبط مسافاته وأسطره عند الحفظ، فراجعه بعده.",
} as const;

const YALLA_LEGAL_HINTS = {
  published:
    "قبل النشر الصفحة تردّ «غير موجودة» ولا يظهر رابطها. حين تُنشر صفحتا يلا ستارت معًا يذكرهما مربع الموافقة في الدفع.",
  reviewed: "فعّلها بعد أن يعتمد المستشار القانوني هذا النص نفسه.",
  intro: "اختيارية. موقع يلا ستارت بالعربية وحدها: خانات الإنجليزية لا تُعرض.",
  body: LEGAL_HINTS.body,
} as const;

const CONTRACT_REVIEWED = "فعّلها بعد أن يعتمد المستشار القانوني نص هذا العقد نفسه.";
const CONTRACT_PUBLISHED =
  "قبل النشر لا يُطلب من أحد توقيع ولا يظهر العقد. بعده لا يكتمل شراء بلا قراءة العقد وكتابة الاسم الكامل والموافقة. كل تعديل تنشره نسخة جديدة، ومن وقّع قبلها تبقى نسخته بنصها.";
const CONTRACT_HINTS = {
  published: CONTRACT_PUBLISHED,
  reviewed: CONTRACT_REVIEWED,
  intro: "اختيارية. من يشتري بالإنجليزية يرى النص العربي لكل خانة إنجليزية فارغة.",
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
    lead: "صفحة ‎/terms‎: أقسام بعنوان وفقرات. تُنشر باعتماد المالك.",
    fields: CLUB_LEGAL_FIELDS,
    hints: LEGAL_HINTS,
    options: NONE,
  },
  "legal.returns": {
    title: "سياسة الاسترجاع والتجميد",
    lead: "صفحة ‎/returns‎: أقسام بعنوان وفقرات. تُنشر باعتماد المالك.",
    fields: CLUB_LEGAL_FIELDS,
    hints: LEGAL_HINTS,
    options: NONE,
  },
  "legal.contract": {
    title: "عقد النادي (يوقَّع قبل الدفع)",
    lead: "يظهر في صفحة الدفع لكل ما يبيعه النادي في الموقع: الاشتراكات وتذاكر اليوم والأسبوع والخدمات. فارغ حتى تلصق فيه نص عقد نادارو المعتمد.",
    fields: LEGAL_FIELDS,
    hints: CONTRACT_HINTS,
    options: NONE,
  },
  "legal.installments": {
    title: "شروط التقسيط (توقَّع قبل الدفعة الأولى)",
    lead: "يوقّعها من يختار التقسيط مع جدول دفعاته. نصها المعتمد مكتوب أدناه كمسودة: انشره بعد رأي المحامي. ولا يُفتح التقسيط قبل نشرها.",
    fields: LEGAL_FIELDS,
    hints: CONTRACT_HINTS,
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
  "legal.yallaContract": {
    title: "يلا ستارت: العقد (يوقَّع قبل الدفع)",
    lead: "يظهر في صفحة دفع يلا ستارت وحدها، مستقل عن عقد النادي. فارغ حتى تلصق فيه النص المعتمد من المستشار القانوني.",
    fields: LEGAL_FIELDS,
    hints: { ...CONTRACT_HINTS, intro: YALLA_LEGAL_HINTS.intro },
    options: NONE,
  },
  "yalla.trial": {
    title: "يلا ستارت: التجربة المجانية",
    lead: "تجربة بالبريد وحده، بلا بطاقة ولا دفع، ومرة واحدة لكل بريد. ما دامت مطفأة لا يظهر عنها شيء في الموقع، وصفحاتها تردّ «غير موجودة».",
    fields: {
      enabled: "فعّل التجربة المجانية",
      days: "مدة التجربة بالأيام",
      meals: "افتح وجبات اليوم في التجربة",
    },
    hints: {
      enabled: "إطفاؤها يوقف التجارب الجديدة ويغلق القائمة أيضًا، ولا يحذف بيانات أحد.",
      days: "من 1 إلى 7. تُفتح أول تمارين البرنامج بعدد الأيام. تغييرها لا يمس تجربة بدأت.",
      meals:
        "بلا هذا الخيار تُفتح التمارين وحدها. ولا تظهر وجبة قبل إكمال أسئلة السلامة والحساسية.",
    },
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
