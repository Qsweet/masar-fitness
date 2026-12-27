import type { SettingId } from "@masar/domain";
import { settingItemsAr } from "./settings-items-ar";

/** نص إعداد واحد في اللوحة: عنوانه وسطره، وتسميات حقوله بمسارها بلا فهارس، وتلميحاتها وخياراتها. */
export interface SettingText {
  readonly title: string;
  readonly lead: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly hints: Readonly<Record<string, string>>;
  readonly options: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

export type SettingGroupId = "club" | "home" | "pages" | "yalla";

/** نصوص «إعدادات الموقع» (ADMIN_A3_CONTENT §5، §9). تُركَّب في `adminAr.settings`. */
export const settingsAr = {
  nav: { contentSettings: "إعدادات الموقع" },
  title: "إعدادات الموقع",
  lead: "بيانات النادي وأقسام الرئيسية والصفحات. كل تعديل يُحفظ في المسودة، ولا يغيّر الموقع حتى يُنشر.",
  caption: "إعدادات الموقع",
  columns: { name: "الإعداد", status: "الحالة", review: "يحتاج مراجعة" },
  /** أسماء الرموز المرفوضة: الاسم مكتوب لأن شكل الرمز ينعكس في النص العربي. */
  markupNames: {
    "<": "علامة أصغر من ‎<‎",
    ">": "علامة أكبر من ‎>‎",
    "{": "القوس المعقوف الفاتح ‎{‎",
    "}": "القوس المعقوف الغالق ‎}‎",
  },
  /** {name}: اسم الإعداد. */
  open: "افتح {name}",
  groups: {
    club: "بيانات النادي",
    home: "الرئيسية وشريط الإعلان",
    pages: "الصفحات",
    yalla: "يلا ستارت: التجربة المجانية والشروط",
  } satisfies Record<SettingGroupId, string>,
  statuses: {
    default: "الافتراضي",
    draft: "مسودة غير منشورة",
    published: "منشور",
  },
  pending: "بانتظار تأكيد المالك",
  /** {count}: عدد البنود المعلّقة. */
  pendingCount: "{count} بانتظار تأكيدك",
  legalReview: "بانتظار الاعتماد",
  unpublishedPage: "الصفحة غير منشورة",
  none: "—",
  form: {
    save: "احفظ في المسودة",
    saveNote: "لا يتغير الموقع حتى يُنشر الإصدار.",
    revert: "عودة إلى الافتراضي",
    revertNote: "يعيد هذا الإعداد كله إلى قيمته في الكود.",
    add: "أضف بندًا",
    remove: "احذف",
    up: "قدّم",
    down: "أخّر",
    /** {n}: ترتيب البند. */
    item: "البند {n}",
    empty: "لا بنود بعد.",
    /** {count}، {limit}. */
    counter: "{count} من {limit}",
    /** {label}: اسم الحقل، {locale}: اللغة. */
    localized: "{label} ({locale})",
    readOnly: "هذا الإعداد من حقائق النادي: يعدّله المالك والمدير وحدهما.",
    previewLink: "عاين المسودة",
    publishLink: "راجع وانشر",
  },
  items: settingItemsAr satisfies Record<SettingId, SettingText>,
} as const;

/** أسباب رفض حفظ إعداد (`settings.*`). تُدمج في `adminAr.errors`. */
export const settingsErrorsAr = {
  "settings.required": "هذا الحقل مطلوب.",
  "settings.shape": "قيمة غير صالحة. حدّث الصفحة وحاول من جديد.",
  "settings.choice": "اختر قيمة من القائمة.",
  /** {name}: اسم الرمز ومقتطف حوله. */
  "settings.markup": "احذف {name}: النص عادي بلا وسوم.",
  "settings.no_price": "لا تكتب سعرًا أو عملة هنا: الأسعار من الباقات والعروض وحدها.",
  "settings.list_too_long": "عدد البنود أكثر من {name}.",
  "settings.list_empty": "أضف قسمًا واحدًا على الأقل.",
  "settings.format_plain": "قيمة غير صالحة.",
  "settings.format_phone": "اكتب الهاتف بالصيغة الدولية، مثل ‎+966163240111.",
  "settings.format_mobile": "رقم جوال سعودي غير صحيح.",
  "settings.format_email": "بريد إلكتروني غير صحيح.",
  "settings.format_digits": "أرقام فقط، بالعدد المطلوب.",
  "settings.format_int": "عدد صحيح بلا فواصل.",
  "settings.format_year": "سنة من أربعة أرقام.",
  "settings.format_decimal": "رقم عشري، مثل 26.4077931.",
  "settings.format_rating": "تقييم من 1.0 إلى 5.0 بخانة عشرية واحدة، مثل 4.5.",
  "settings.format_date": "تاريخ غير صحيح.",
  "settings.format_time": "وقت بصيغة 24 ساعة، مثل 06:00.",
  "settings.format_plusCode": "رمز Plus Code غير صحيح، مثل CW53+4G.",
  "settings.format_path": "مسار داخلي يبدأ بـ‎/‎ بحروف لاتينية صغيرة.",
  "settings.format_url": "رابط https على الموقع المسموح لهذا الحقل وحده.",
  "settings.coordinate_range": "الإحداثي خارج حدود المملكة.",
  "settings.show_needs_value": "أدخل الرقم أولًا ثم فعّل عرضه.",
  "settings.vat_length": "الرقم الضريبي 15 رقمًا.",
  "settings.count_min": "عدد التقييمات واحد على الأقل.",
  "settings.range_order": "تاريخ النهاية قبل تاريخ البداية.",
  "settings.period_too_long": "الفترة أطول من 100 يوم. قسّمها فترتين.",
  "settings.period_overlap": "هذه الفترة تتداخل مع فترة قبلها.",
  "settings.window_too_long": "نافذة الإعلان أطول من 90 يومًا.",
  "settings.sections_incomplete": "قائمة الأقسام ناقصة أو مكررة. حدّث الصفحة.",
  "settings.section_required": "هذا القسم لا يُخفى: تشير إليه روابط الموقع.",
  "settings.pending_visible": "هذا البند «بانتظار تأكيد المالك». ارفع التعليق أولًا ثم أظهره.",
  "settings.consent_required": "سجّل موافقة صاحب الرأي قبل إظهاره.",
  "settings.legal_review_required":
    "لا تُنشر الصفحة قبل تفعيل خانة الاعتماد أو المراجعة أعلى النص.",
  "settings.legal_too_large":
    "النص كله أطول مما يُحفظ في صفحة واحدة. اختصر الأقسام أو احذف المكرر.",
  "settings.trial_days": "المدة من يوم واحد إلى 7 أيام.",
  "settings.unknown": "الإعداد غير معروف.",
  "settings.facts_only": "هذا الإعداد يعدّله المالك والمدير وحدهما.",
  "content.setting_invalid": "إعداد في المسودة لا يصح بقواعد اليوم ({name}). افتحه وصحّحه ثم انشر.",
} as const;
