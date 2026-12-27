/**
 * نصوص «يلا ستارت» في اللوحة: اللوحة، المشتركون، الاستفسارات، وقراءات القوام. `onlineErrorsAr`
 * و`onlineNoticesAr` أسباب ثابتة يكتبها الكود. صفحتا البرامج ومحرر المحتوى لم تُنقلا بعد.
 */
export const onlineAr = {
  home: {
    title: "يلا ستارت",
    lead: "الاشتراك الرقمي: برامجه ومشتركوه واستفساراتهم وقراءات القوام.",
    statsLabel: "ملخص يلا ستارت",
    stats: {
      offers: "برامج منشورة",
      offersHint: "معروضة للبيع الآن",
      active: "مشتركون فعّالون",
      activeHint: "اشتراكهم سارٍ اليوم",
      cases: "استفسارات مفتوحة",
      casesHint: "تنتظر رد المدرب",
      sets: "جولات مسجّلة",
      setsHint: "مجموع ما سجّله المشتركون في التمارين",
    },
    trialLabel: "التجربة المجانية",
    trial: {
      started: "تجارب بدأت",
      startedHint: "بريد مثبت لكل تجربة، منذ أول يوم",
      active: "تجارب قائمة",
      activeHint: "لم تنتهِ مدتها ولم يشترك صاحبها",
      trained: "أنهوا تمرينًا",
      trainedHint: "تمرين واحد على الأقل، بلا من حذف بياناته",
      converted: "اشتركوا",
      convertedHint: "اشتراك بالبريد نفسه بعد بدء التجربة، غير مسترد كاملًا",
      rate: "نسبة التحويل",
      rateHint: "من اشترك من كل من بدأ، ومنهم من لم تنتهِ تجربته",
      held: "رسائل متوقفة",
      heldHint: "رسالة بدء أو قرب نهاية لم تُرسل أو لم يتأكد إرسالها",
    },
    sectionsLabel: "أقسام يلا ستارت",
    sections: {
      content: { title: "صفحة يلا ستارت", lead: "نصوص الصفحة العامة وصورها وأسئلتها الشائعة." },
      legal: {
        title: "الشروط وسياسة الاسترداد",
        lead: "مجموعة «يلا ستارت» في إعدادات الموقع: نص كل صفحة وحالتها، مستقلة عن صفحتي النادي.",
      },
      programs: { title: "البرامج", lead: "جلسات كل برنامج ووجباته وأهداف الماء والبروتين." },
      cases: { title: "استفسارات المشتركين", lead: "أسئلة المشتركين للمدرب والرد عليها." },
      scans: {
        title: "قراءات القوام والأداء",
        lead: "نتائج فحص القوام وتحليل التمرين، وتوجيه المدرب.",
      },
      enrollments: { title: "المشتركون", lead: "الاستبيان والجلسات المكتملة وتاريخ الانتهاء." },
    },
  },
  enrollments: {
    title: "مشتركو يلا ستارت",
    lead: "حال كل اشتراك: الاستبيان، الجلسات المكتملة، وتاريخ الانتهاء.",
    columns: {
      email: "البريد",
      program: "البرنامج",
      survey: "الاستبيان",
      sessions: "الجلسات",
      sets: "الجولات",
      expires: "ينتهي",
      freeze: "التجميد",
    },
    surveyDone: "مكتمل",
    surveyPending: "لم يُكمل",
    /** {done} من {total}. */
    sessions: "{done} من {total}",
    empty: { title: "لا مشتركين بعد", lead: "يظهر المشترك هنا عند تفعيل اشتراكه." },
  },
  cases: {
    title: "استفسارات المشتركين",
    lead: "أسئلة مشتركي يلا ستارت للمدرب. الرد يظهر للمشترك في صفحته فور حفظه.",
    statuses: { open: "ينتظر الرد", answered: "أُجيب", closed: "مغلق" },
    question: "السؤال",
    answer: "الرد",
    answerHint: "يقرؤه المشترك كما تكتبه.",
    status: "حال الاستفسار بعد الرد",
    statusOptions: { answered: "أُجيب", closed: "أُجيب وأُغلق" },
    submit: "أرسل الرد",
    noAnswer: "لا رد بعد.",
    readOnly: "الرد على الاستفسارات لمن يملك صلاحية تعديل الكتالوج.",
    empty: { title: "لا استفسارات", lead: "يظهر السؤال هنا عند إرساله من صفحة المشترك." },
  },
  scans: {
    title: "قراءات القوام والأداء",
    lead: "نتائج فحص القوام وتحليل التمرين لكل مشترك. توجيه المدرب يظهر للمشترك في صفحة تقدمه.",
    genders: { male: "رجال", female: "نساء" },
    stages: { pregnant: "حامل", postpartum_nursing: "بعد الولادة" },
    reviewed: "رُوجعت",
    pending: "تنتظر المراجعة",
    /** {date}: تاريخ آخر مراجعة. */
    lastReview: "آخر مراجعة: {date}",
    /** {program}: اسم البرنامج، لقارئ الشاشة. */
    statsLabel: "قراءات {program}",
    stats: {
      baseline: "القراءة الأولى",
      latest: "أحدث قراءة للقوام",
      priority: "أولوية القوام",
      form: "آخر تحليل تمرين",
    },
    outOf: "من 100",
    /** {points}: الفرق عن القراءة الأولى بإشارته. */
    delta: "الفرق عن الأولى: {points}",
    /** {ratio}: نسبة الكتف إلى الورك. */
    ratio: "الكتف إلى الورك: {ratio}",
    /** {exercise}: التمرين، {reps}: التكرارات. */
    formHint: "{exercise} · التكرارات: {reps}",
    none: "لا قراءة بعد",
    coachName: "اسم المدرب المعتمد",
    coachNameHint: "يظهر للمشترك بجانب التوجيه.",
    /** الاسم حين يُترك الحقل فارغًا، وهو ما يظهر للمشترك. */
    coachNameDefault: "مدرب مسار المعتمد",
    note: "توجيه المدرب",
    noteHint: "يقرؤه المشترك كما تكتبه.",
    submit: "احفظ التوجيه",
    /** {coach}: اسم المدرب. */
    noteBy: "توجيه {coach}",
    readOnly: "كتابة التوجيه لمن يملك صلاحية تعديل الكتالوج.",
    empty: { title: "لا قراءات بعد", lead: "تظهر القراءة هنا عند إتمام مشترك أول فحص." },
  },
} as const;

export const onlineErrorsAr = {
  "online.invalid_reply": "اكتب ردًا لا يتجاوز 1,500 حرف.",
  "online.case_not_found": "الاستفسار غير موجود.",
  "online.invalid_review": "اكتب توجيهًا لا يتجاوز 600 حرف.",
  "online.invalid_coach_name": "اكتب اسم المدرب بما لا يتجاوز 80 حرفًا.",
  "online.enrollment_not_found": "الاشتراك غير موجود.",
  "online.review_conflict": "تغيّر ملف المشترك أثناء الكتابة. أعد الحفظ.",
} as const;

export const onlineNoticesAr = {
  online_case_replied: "أُرسل الرد إلى المشترك.",
  online_scan_reviewed: "حُفظ التوجيه وظهر للمشترك.",
} as const;

/** أحداث يلا ستارت في سجل التدقيق وكياناتها. أسطر فتح البيانات الصحية في `health-ar.ts` (القرار 159). */
export const onlineAuditAr = {
  actions: {
    "online.case.replied": "رُدّ على استفسار مشترك",
    "online.scan.reviewed": "كُتب توجيه على قراءات مشترك",
  },
  entities: {
    digital_support_case: "استفسار مشترك",
    digital_enrollment: "اشتراك يلا ستارت",
  },
} as const;
