/** نصوص «طلبات الزوار» في مجموعة المبيعات (القرار 162): قائمة قراءة فقط. جزء من `salesAr`. */
export const salesLeadsAr = {
  title: "طلبات الزوار",
  lead: "تذاكر التجربة المجانية واستفسارات «تواصل معنا» كما كتبها الزائر قبل فتح واتساب. للقراءة فقط، وتُحذف آليًا بعد سنة. الجوال مقنَّع، وكل فتح للصفحة وكل كشف لرقم يُسجَّل في سجل التدقيق.",
  tabs: { label: "نوع الطلب", all: "الكل", trial: "التجربة المجانية", contact: "الاستفسارات" },
  search: {
    legend: "بحث برمز التذكرة",
    code: "رمز التذكرة",
    codePlaceholder: "MSR-DAY-0000",
    submit: "ابحث",
    clear: "امسح البحث",
  },
  caption: "طلبات الزوار، الأحدث أولًا",
  columns: {
    createdAt: "الوقت",
    kind: "النوع",
    name: "الاسم",
    mobile: "الجوال",
    detail: "التفاصيل",
    repeats: "طلبات الجوال نفسه",
    pass: "التذكرة",
  },
  kinds: { trial: "تجربة مجانية", contact: "استفسار" },
  noMobile: "لم يُكتب",
  /** أسماء اهتمامات نموذج الاستفسار كما تظهر للزائر. */
  unknownChoice: "غير معروف",
  empty: {
    title: "لا طلبات بعد",
    lead: "يظهر هنا كل طلب تجربة مجانية أو استفسار يرسله زائر من الموقع.",
    codeTitle: "لا تذكرة بهذا الرمز",
    codeLead:
      "اكتب الرمز كاملًا كما يظهر عند الزائر، مثل MSR-DAY-4567. الرمز غير المحفوظ لا يظهر هنا.",
    invalidCodeTitle: "صيغة الرمز غير صحيحة",
  },
  /** حال تذكرة التجربة: صالحة سبعة أيام من إصدارها، وواحدة لكل جوال. */
  pass: { valid: "صالحة حتى {date}", expired: "انتهت {date}" },
  /** رابط الصف إلى سجل التدقيق لمن يملك قراءته: من كشف جوال هذا الطلب. */
  revealLog: "سجل كشف الجوال",
  revealLogFor: "سجل كشف جوال {name}",
  range: "{from} إلى {to} من {total}",
  newer: "الأحدث",
  older: "الأقدم",
  pagination: "صفحات طلبات الزوار",
} as const;

/** سطر فتح القائمة في سجل التدقيق. يُدمج في `salesAuditActionsAr`. */
export const leadsAuditActionsAr = {
  leads_viewed: "فُتحت قائمة طلبات الزوار",
  lead_phone_revealed: "كُشف جوال طلب زائر",
} as const;

export const leadsAuditDetailsAr = {
  leadId: "طلب الزائر",
} as const;
