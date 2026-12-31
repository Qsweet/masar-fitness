import { blogAuditActionsAr } from "./blog-review-ar";
import { complaintsAuditAr } from "./complaints-ar";
import { contentAuditActionsAr, contentAuditDetailsAr } from "./content-ar";
import { healthAuditActionsAr, healthAuditDetailsAr } from "./health-ar";
import { integrationsAuditAr } from "./integrations-ar";
import { installmentDeskAr } from "./installment-desk-ar";
import {
  partnerAuditActionsAr,
  partnerAuditDetailsAr,
  partnerAuditReasonsAr,
} from "./partners-audit-ar";
import { servicesAuditAr } from "./services-codes-ar";
import { onlineAuditActionsAr, onlineAuditDetailsAr } from "./online-targets-ar";
import { sliderAuditActionsAr, sliderAuditDetailsAr } from "./media-ar";
import { onlineAuditAr } from "./online-ar";
import {
  membershipReasonsAr,
  salesAr,
  salesAuditActionsAr,
  salesAuditDetailsAr,
  salesAuditValuesAr,
  salesErrorsAr,
} from "./sales-ar";
import { walletAuditActionsAr, walletAuditDetailsAr } from "./wallet-ar";

/** نصوص سجل التدقيق: العناوين، وأسماء الكيانات والفاعلين والأحداث وتسميات بياناتها. جزء من `adminAr`. */
export const auditAr = {
  title: "سجل التدقيق",
  lead: "كل حدث مهم في النظام: من فعل ماذا ومتى. السجل للإلحاق فقط ولا يُعدَّل.",
  leadRevealsLead:
    "كشوف جوال طلب زائر واحد: من رأى الرقم ومتى. اختر من التصفية للعودة إلى السجل كله.",
  filters: {
    legend: "تصفية السجل",
    entity: "النوع",
    actor: "الفاعل",
    all: "الكل",
    apply: "صفِّ",
    clear: "امسح التصفية",
  },
  columns: { time: "الوقت", actor: "الفاعل", action: "الحدث", subject: "على", details: "تفاصيل" },
  emptyTitle: "لا أحداث تطابق التصفية",
  emptyLead: "غيّر التصفية أو امسحها لترى كل السجل.",
  /** {from} و{to}: أرقام الصفوف المعروضة، {total}: العدد الكلي. بالكلمات: الشرطة بين رقمين تنقلب في RTL. */
  range: "{from} إلى {to} من {total}",
  newer: "الأحدث",
  older: "الأقدم",
  pagination: "صفحات السجل",
  entities: {
    order: "طلب",
    membership: "اشتراك",
    refund: "استرداد",
    assessment_request: "طلب تقييم",
    payment_attempt: "محاولة دفع",
    customer: "عميل",
    manual_payment: "دفعة يدوية",
    product: "منتج",
    promotion: "عرض",
    club: "إعدادات النادي",
    staff_user: "موظف",
    content_release: "إصدار محتوى",
    content_draft: "مسودة المحتوى",
    content_slide: "شريحة",
    media_asset: "صورة",
    tracking_integration: "إعداد الربط",
    showcase_offer: "عرض واجهة",
    blog_article: "مقال",
    person: "شخص (مؤلف أو مراجع)",
    content_generation: "خط توليد المقالات",
    partner: "شريك متجر",
    partner_offer: "عرض شريك",
    wallet_account: "محفظة عميل",
    ...onlineAuditAr.entities,
  },
  serviceStates: servicesAuditAr.states,
  actors: { staff: "موظف", system: "النظام", customer: "عميل", provider: "مزوّد الدفع" },
  unknownStaff: "موظف غير معروف",
  unknownAccount: "حساب غير موجود",
  actions: {
    login_succeeded: "دخول ناجح",
    login_failed: "دخول فاشل",
    account_locked: "قُفل الحساب",
    logout: "خروج",
    mfa_verified: "نجح التحقق بخطوتين",
    mfa_failed: "رمز تحقق خاطئ",
    mfa_enrolled: "فُعّل التحقق بخطوتين",
    mfa_reset: "أُعيد ضبط التحقق بخطوتين",
    recovery_code_used: "استُعمل رمز استرجاع",
    password_changed: "غُيّرت كلمة المرور",
    password_reset: "وُضعت كلمة مرور مؤقتة",
    staff_created: "أُنشئ حساب موظف",
    role_changed: "غُيّر الدور",
    staff_disabled: "عُطّل الحساب",
    staff_enabled: "فُعّل الحساب",
    session_revoked: "أُلغيت جلسة",
  },
  /** أحداث البيع والدفع: تُعرض في السجل والخط الزمني بالنص نفسه. */
  salesActions: {
    ...salesAuditActionsAr,
    ...contentAuditActionsAr,
    ...sliderAuditActionsAr,
    ...integrationsAuditAr.actions,
    ...blogAuditActionsAr,
    ...partnerAuditActionsAr,
    ...servicesAuditAr.actions,
    ...complaintsAuditAr.actions,
    ...onlineAuditActionsAr,
    ...walletAuditActionsAr,
    ...healthAuditActionsAr,
    ...onlineAuditAr.actions,
  },
  details: {
    ...servicesAuditAr.details,
    ...complaintsAuditAr.details,
    ip: "العنوان",
    reason: "السبب",
    method: "الطريقة",
    remaining: "الرموز الباقية",
    session: "الجلسة",
    ...salesAuditDetailsAr,
    ...contentAuditDetailsAr,
    ...sliderAuditDetailsAr,
    ...integrationsAuditAr.details,
    ...partnerAuditDetailsAr,
    ...onlineAuditDetailsAr,
    ...walletAuditDetailsAr,
    ...healthAuditDetailsAr,
  },
  reasons: {
    ...servicesAuditAr.reasons,
    bad_password: "كلمة مرور خاطئة",
    locked: "الحساب مقفل",
    disabled: "الحساب معطَّل",
    unknown_account: "لا حساب بهذا البريد",
    ...partnerAuditReasonsAr,
    ...salesAr.orders.cancel.reasons,
    ...salesErrorsAr,
    ...membershipReasonsAr,
    ...installmentDeskAr.end.reasons,
    installments: "التقسيط",
  },
  methods: {
    totp: "رمز التطبيق",
    recovery: "رمز استرجاع",
    ...salesAr.statuses.manualMethod,
  },
  ...salesAuditValuesAr,
  changedFields: { ...salesAuditValuesAr.changedFields, ...integrationsAuditAr.changedFields },
  platforms: integrationsAuditAr.platforms,
} as const;
