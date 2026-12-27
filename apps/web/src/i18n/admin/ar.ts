import { auditAr } from "./audit-ar";
import { blogAr } from "./blog-ar";
import { blogErrorsAr, blogNoticesAr, blogReviewAr } from "./blog-review-ar";
import { backupAr } from "./backup-ar";
import { complaintsAdminAr, complaintsErrorsAr, complaintsNoticesAr } from "./complaints-ar";
import { contentAr, contentErrorsAr, contentNoticesAr } from "./content-ar";
import { mediaAr, sliderErrorsAr, sliderNoticesAr } from "./media-ar";
import { errorPageAr } from "./error-ar";
import { kitAr } from "./kit-ar";
import { integrationsAr, integrationsErrorsAr, integrationsNoticesAr } from "./integrations-ar";
import { shellAr } from "./shell-ar";
import { settingsAr, settingsErrorsAr } from "./settings-ar";
import { sliderAr } from "./slider-ar";
import { onlineTargetsAr } from "./online-targets-ar";
import { onlineTiersAr } from "./online-tiers-ar";
import { onlineAr, onlineErrorsAr, onlineNoticesAr } from "./online-ar";
import { overviewAr } from "./overview-ar";
import { partnersAr, partnersErrorsAr, partnersNoticesAr } from "./partners-ar";
import { salesAr, salesErrorsAr, salesNoticesAr } from "./sales-ar";
import { servicesAr } from "./services-ar";
import { servicesErrorsAr, servicesNoticesAr } from "./services-codes-ar";
import { servicesScheduleAr } from "./services-schedule-ar";

/**
 * نصوص لوحة التحكم. العربي هو المرجع، وأي لغة تُضاف لاحقًا تتبع شكله (`AdminDictionary`).
 * مفاتيح `errors` و`notices` و`audit.actions` أسباب ثابتة يكتبها الكود، لا نصوص حرة.
 */
export const adminAr = {
  onlineTargets: onlineTargetsAr,
  onlineTiers: onlineTiersAr,
  meta: { title: "لوحة التحكم", titleTemplate: "%s | لوحة التحكم" },
  brand: { name: "لوحة التحكم", logoAlt: "مسار الأبطال الرياضي" },
  skipToContent: "تخطَّ إلى المحتوى",
  nav: {
    label: "أقسام اللوحة",
    overview: "نظرة عامة",
    ...salesAr.nav,
    ...contentAr.nav,
    ...sliderAr.nav,
    ...settingsAr.nav,
    blog: blogAr.title,
    blogPeople: blogReviewAr.people.title,
    blogGeneration: blogReviewAr.generation.title,
    online: "لوحة يلا ستارت",
    onlinePrograms: "برامج يلا ستارت",
    onlineCases: onlineAr.cases.title,
    onlineScans: onlineAr.scans.title,
    onlineEnrollments: "مشتركو يلا ستارت",
    onlineContent: onlineAr.home.sections.content.title,
    partners: partnersAr.title,
    ...servicesAr.nav,
    complaints: complaintsAdminAr.title,
    staff: "الموظفون",
    audit: "سجل التدقيق",
    integrations: integrationsAr.nav,
    account: "حسابي",
    logout: "خروج",
    viewSite: "عرض الموقع",
    /** عناوين مجموعات الشريط الجانبي. تُضاف مجموعات المراحل القادمة مع صفحاتها. */
    groups: {
      general: "عام",
      sales: salesAr.breadcrumbs.group,
      services: servicesAr.group,
      online: "يلا ستارت الرقمي",
      content: contentAr.breadcrumbs.group,
      blog: blogAr.title,
      management: "الإدارة",
      personal: "الحساب",
    },
  },
  shell: shellAr,
  breadcrumbs: {
    label: "مسار التنقل",
    root: "اللوحة",
    staffMember: "بيانات موظف",
    /** مقطع بلا اسم معروف (معرّف تحت قسم لم يُسمَّ تفصيله). */
    detail: "تفصيل",
  },
  userMenu: {
    label: "قائمة الحساب",
    themes: { light: "المظهر الفاتح", dark: "المظهر الداكن" },
  },
  roles: { owner: "مالك", manager: "مدير", editor: "محرر", sales: "مبيعات" },
  roleHints: {
    owner: "كل شيء، ومنه إدارة الموظفين.",
    manager: "كل شيء عدا إدارة الموظفين.",
    editor: "نصوص الموقع ومسودات المدونة: يكتب ويعاين ويراجع، ولا ينشر.",
    sales: "الطلبات والعملاء، وقراءة الكتالوج والعروض.",
  },
  statuses: { active: "نشط", disabled: "معطَّل" },
  kit: kitAr,
  common: {
    yes: "نعم",
    no: "لا",
    never: "لم يحدث بعد",
  },
  errors: {
    fallback: "تعذّر تنفيذ الطلب. حاول مرة أخرى.",
    "staff.login_failed":
      "تعذّر الدخول. تحقق من البريد وكلمة المرور. بعد خمس محاولات خاطئة يُقفل الحساب 15 دقيقة.",
    "staff.mfa_failed":
      "الرمز غير صحيح أو استُعمل من قبل. انتظر رمزًا جديدًا من التطبيق ثم حاول. المحاولات الخاطئة المتكررة تقفل الحساب 15 دقيقة.",
    "staff.password_too_short": "كلمة المرور أقصر من 12 حرفًا.",
    "staff.password_too_long": "كلمة المرور أطول من 128 حرفًا.",
    "staff.password_common": "كلمة مرور شائعة أو متكررة يسهل تخمينها. اختر غيرها.",
    "staff.password_contains_identity": "كلمة المرور تحوي بريدك أو اسم النادي. اختر غيرها.",
    "staff.password_mismatch": "الكلمتان الجديدتان غير متطابقتين.",
    "staff.current_password_wrong": "كلمة المرور الحالية غير صحيحة.",
    "staff.password_same": "الكلمة الجديدة هي كلمتك الحالية نفسها. اختر كلمة مختلفة.",
    "staff.too_many_attempts": "محاولات كثيرة. انتظر عشر دقائق ثم حاول.",
    "staff.session_ended": "انتهت الجلسة. ادخل من جديد.",
    "staff.email_invalid": "اكتب بريدًا إلكترونيًا صحيحًا.",
    "staff.email_taken": "هذا البريد مستعمل لحساب آخر.",
    "staff.name_invalid": "الاسم من حرفين إلى 80 حرفًا.",
    "staff.last_owner": "لا بد من مالك نشط واحد على الأقل. أضف مالكًا آخر أولًا.",
    "staff.self_change":
      "لا تغيّر حسابك من هنا. كلمة مرورك وجلساتك في «حسابي»، والتحقق بخطوتين للمالك يُعاد ضبطه من الخادم.",
    "staff.not_found": "الموظف غير موجود.",
    "staff.invalid_request": "طلب غير صالح. حدّث الصفحة وحاول من جديد.",
    ...salesErrorsAr,
    ...contentErrorsAr,
    ...sliderErrorsAr,
    ...settingsErrorsAr,
    ...integrationsErrorsAr,
    ...blogErrorsAr,
    ...partnersErrorsAr,
    ...onlineErrorsAr,
    ...servicesErrorsAr,
    ...complaintsErrorsAr,
  },
  notices: {
    password_changed: "غُيّرت كلمة المرور، وأُلغيت جلساتك الأخرى.",
    session_revoked: "أُلغيت الجلسة.",
    staff_created: "أُنشئ الحساب.",
    role_changed: "غُيّر الدور، وأُلغيت جلسات الموظف.",
    staff_disabled: "عُطّل الحساب، وأُلغيت جلساته.",
    staff_enabled: "فُعّل الحساب.",
    mfa_reset: "أُعيد ضبط التحقق بخطوتين. يسجّله الموظف من جديد عند دخوله التالي.",
    password_reset: "وُضعت كلمة مرور مؤقتة، وأُلغيت جلسات الموظف.",
    ...salesNoticesAr,
    ...contentNoticesAr,
    ...sliderNoticesAr,
    ...integrationsNoticesAr,
    ...blogNoticesAr,
    ...partnersNoticesAr,
    ...onlineNoticesAr,
    ...servicesNoticesAr,
    ...complaintsNoticesAr,
  },
  login: {
    title: "دخول الموظفين",
    lead: "هذه الصفحة لموظفي النادي فقط.",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    submit: "دخول",
    help: "نسيت كلمة المرور؟ اطلب من مالك الحساب إعادة ضبطها.",
  },
  verify: {
    title: "التحقق بخطوتين",
    lead: "افتح تطبيق التحقق على جوالك واكتب الرمز المكوّن من ستة أرقام.",
    code: "رمز التطبيق",
    codeHint: "ستة أرقام تتغير كل 30 ثانية.",
    submit: "تحقق",
    recoveryTitle: "لا يصل إليك التطبيق؟",
    recoveryLead: "استعمل أحد رموز الاسترجاع التي حفظتها عند التسجيل. كل رمز يعمل مرة واحدة.",
    recoveryCode: "رمز الاسترجاع",
    recoverySubmit: "ادخل برمز الاسترجاع",
    lost: "فقدت الجوال ورموز الاسترجاع؟ يعيد المالك ضبط التحقق بخطوتين لحسابك.",
  },
  enrol: {
    title: "فعّل التحقق بخطوتين",
    lead: "إلزامي لكل حسابات اللوحة. تحتاج تطبيق تحقق على جوالك مثل Google Authenticator أو Microsoft Authenticator.",
    stepScan: "امسح الرمز بتطبيق التحقق",
    qrAlt: "رمز QR لإضافة الحساب إلى تطبيق التحقق",
    manualTitle: "لا تستطيع المسح؟ اكتب هذا المفتاح في التطبيق:",
    stepConfirm: "اكتب الرمز الذي يعرضه التطبيق",
    code: "رمز التطبيق",
    submit: "فعّل",
  },
  recoveryCodes: {
    title: "احفظ رموز الاسترجاع",
    lead: "فُعّل التحقق بخطوتين. هذه الرموز تُدخلك إن فقدت جوالك، وكل رمز يعمل مرة واحدة. لن تُعرض مرة أخرى: انسخها الآن واحفظها في مكان آمن خارج هذا الجهاز.",
    listLabel: "رموز الاسترجاع",
    confirm: "حفظتها، ادخل اللوحة",
  },
  forcedPassword: {
    title: "اختر كلمة مرورك",
    lead: "دخلت بكلمة مرور مؤقتة. اختر كلمة خاصة بك قبل المتابعة.",
    submit: "احفظ وتابع",
  },
  passwordFields: {
    current: "كلمة المرور الحالية",
    next: "كلمة المرور الجديدة",
    nextHint: "12 حرفًا على الأقل. جملة من عدة كلمات أسهل حفظًا وأصعب تخمينًا.",
    confirmation: "أعد كتابة الكلمة الجديدة",
  },
  online: onlineAr,
  overview: overviewAr,
  partners: partnersAr,
  services: servicesAr,
  serviceDesk: servicesScheduleAr,
  sales: salesAr,
  complaints: complaintsAdminAr,
  content: contentAr,
  slider: sliderAr,
  settings: settingsAr,
  media: mediaAr,
  backup: backupAr,
  blog: { ...blogAr, ...blogReviewAr },
  staff: {
    title: "الموظفون",
    lead: "حسابات من يدخلون هذه اللوحة وأدوارهم.",
    add: "أضف موظفًا",
    columns: {
      name: "الاسم",
      email: "البريد",
      role: "الدور",
      status: "الحالة",
      mfa: "التحقق بخطوتين",
      lastLogin: "آخر دخول",
    },
    mfaOn: "مفعّل",
    mfaOff: "لم يُسجَّل بعد",
    you: "أنت",
    /** {count}: عدد الحسابات. */
    count: "عدد الحسابات: {count}",
    /** {name}: اسم الموظف، لقارئ الشاشة. */
    manageLabel: "إدارة حساب {name}",
  },
  staffNew: {
    title: "أضف موظفًا",
    lead: "يُنشأ الحساب بكلمة مرور مؤقتة تظهر لك مرة واحدة، ويغيّرها الموظف ويفعّل التحقق بخطوتين عند أول دخول.",
    detailsLead: "الاسم والبريد للدخول، والدور يحدد ما يراه في اللوحة.",
    name: "الاسم",
    nameHint: "كما يظهر في اللوحة وسجل التدقيق.",
    email: "البريد الإلكتروني",
    role: "الدور",
    submit: "أنشئ الحساب",
  },
  staffMember: {
    details: "بيانات الحساب",
    detailsLead: "الدور والحالة وآخر دخول.",
    securityTitle: "الأمن",
    securityLead: "حين يفقد الموظف جواله أو ينسى كلمته. كل إعادة ضبط تلغي جلساته.",
    status: "الحالة",
    created: "أُنشئ في",
    lockedUntil: "مقفل حتى",
    temporaryTitle: "كلمة المرور المؤقتة",
    temporaryLead:
      "تظهر الآن فقط. انسخها وسلّمها للموظف بطريقة آمنة. سيُطلب منه تغييرها عند أول دخول.",
    temporaryDismiss: "نسختها، أخفِها",
    roleTitle: "الدور",
    roleLead: "تغيير الدور يلغي جلسات الموظف، وتسري صلاحياته الجديدة من دخوله التالي.",
    roleSubmit: "احفظ الدور",
    statusTitle: "حالة الحساب",
    disableLead: "الحساب المعطَّل لا يدخل اللوحة، وتُلغى جلساته فورًا. لا يُحذف شيء.",
    disable: "عطّل الحساب",
    enableLead: "الحساب معطَّل الآن ولا يستطيع الدخول.",
    enable: "أعد تفعيل الحساب",
    mfaTitle: "التحقق بخطوتين",
    mfaLead: "فقد جواله ورموز الاسترجاع؟ يسجّل تطبيقًا جديدًا عند دخوله التالي.",
    mfaSubmit: "أعد ضبط التحقق بخطوتين",
    passwordTitle: "كلمة المرور",
    passwordLead: "نسي كلمته؟ كلمة مؤقتة تظهر لك مرة واحدة، ويغيّرها عند دخوله التالي.",
    passwordSubmit: "ضع كلمة مرور مؤقتة",
    selfNote: "هذا حسابك. غيّر كلمة مرورك وراجع جلساتك من «حسابي».",
  },
  audit: auditAr,
  integrations: integrationsAr,
  account: {
    title: "حسابي",
    lead: "بياناتك وكلمة مرورك وجلساتك المفتوحة.",
    profile: "بياناتي",
    profileLead: "اسمك وبريد الدخول ودورك في النادي.",
    tabsLabel: "أقسام حسابي",
    tabs: { password: "كلمة المرور", sessions: "الجلسات" },
    name: "الاسم",
    email: "البريد",
    role: "الدور",
    passwordTitle: "كلمة المرور",
    passwordLead: "تغييرها يلغي كل جلساتك الأخرى.",
    passwordSubmit: "غيّر كلمة المرور",
    sessionsTitle: "جلساتي",
    sessionsLead:
      "الأجهزة الداخلة بحسابك الآن. تنتهي الجلسة بعد أربع ساعات بلا نشاط، وبعد 12 ساعة من الدخول في كل الأحوال.",
    columns: { device: "المتصفح", ip: "العنوان", started: "بدأت", lastSeen: "آخر نشاط" },
    current: "هذه الجلسة",
    revoke: "ألغِ",
    /** {started}: وقت بدء الجلسة، لقارئ الشاشة. */
    revokeLabel: "ألغِ الجلسة التي بدأت {started}",
    unknownDevice: "متصفح غير معروف",
  },
  /** عطل غير متوقع في صفحة من اللوحة (error.tsx)، أو في بطاقة واحدة لا تُسقط صفحتها. */
  errorPage: errorPageAr,
  notFound: {
    title: "الصفحة غير موجودة",
    lead: "لا صفحة بهذا الرابط في اللوحة، أو لا تملك صلاحية فتحها.",
    home: "العودة إلى اللوحة",
  },
} as const;
