import { errorPageAr } from "./error-ar";
import {
  incidentAr,
  incidentAuditActionsAr,
  incidentAuditDetailsAr,
  incidentErrorsAr,
  incidentNoticesAr,
} from "./incident-ar";
import {
  refundAr,
  refundAuditActionsAr,
  refundAuditDetailsAr,
  refundErrorsAr,
  refundNoticesAr,
} from "./refund-ar";
import { messagesAr } from "./messages-ar";
import { salesAbandonedAr } from "./sales-abandoned-ar";
import { salesOrderActionsAr } from "./sales-actions-ar";
import { salesCustomersAr } from "./sales-customers-ar";
import { leadsAuditActionsAr, leadsAuditDetailsAr, salesLeadsAr } from "./sales-leads-ar";
import {
  catalogAuditActionsAr,
  catalogAuditDetailsAr,
  catalogChangedFieldsAr,
  catalogErrorsAr,
  catalogNoticesAr,
} from "./sales-catalog-codes-ar";
import {
  installmentAuditActionsAr,
  installmentAuditDetailsAr,
  installmentDeskAr,
  installmentErrorsAr,
  installmentNoticesAr,
} from "./installment-desk-ar";
import { salesInstallmentsAr } from "./sales-installments-ar";
import { salesOrdersAr } from "./sales-orders-ar";
import { salesPlansAr } from "./sales-plans-ar";
import { salesPromotionsAr } from "./sales-promotions-ar";
import { salesSettingsAr } from "./sales-settings-ar";
import {
  salesShowcaseAr,
  showcaseAuditActionsAr,
  showcaseAuditDetailsAr,
  showcaseChangedFieldsAr,
  showcaseErrorsAr,
  showcaseNoticesAr,
} from "./sales-showcase-ar";
import { salesStatusesAr } from "./statuses-ar";

/** نصوص مجموعة «المبيعات» في اللوحة (ADMIN_A2_SALES §12). تُركَّب في `adminAr.sales`. */
export const salesAr = {
  nav: {
    orders: "الطلبات",
    abandoned: salesAbandonedAr.title,
    customers: "العملاء",
    leads: salesLeadsAr.title,
    plans: salesPlansAr.title,
    promotions: salesPromotionsAr.title,
    showcase: salesShowcaseAr.title,
    installments: installmentDeskAr.title,
    salesSettings: salesSettingsAr.title,
  },
  breadcrumbs: {
    group: "المبيعات",
    order: "تفصيل الطلب",
    cancel: "إلغاء الطلب",
    settle: "دفع يدوي",
    incident: "إغلاق حادثة دفع",
    refund: refundAr.title,
    customer: "صفحة العميل",
    planNew: "منتج جديد",
    plan: "صفحة المنتج",
    planStatus: "تأكيد",
    promotionNew: salesPromotionsAr.new.title,
    promotion: "صفحة العرض",
    promotionStatus: "تأكيد",
    showcaseNew: salesShowcaseAr.new.title,
    showcaseOffer: "صفحة العرض",
  },
  errorPage: errorPageAr,
  statuses: salesStatusesAr,
  messages: messagesAr,
  orders: { ...salesOrdersAr, ...salesOrderActionsAr, incident: incidentAr, refund: refundAr },
  customers: salesCustomersAr,
  leads: salesLeadsAr,
  plans: salesPlansAr,
  abandoned: salesAbandonedAr,
  promotions: salesPromotionsAr,
  showcase: salesShowcaseAr,
  installments: salesInstallmentsAr,
  installmentDesk: installmentDeskAr,
  settings: salesSettingsAr,
} as const;

/** أسباب أخطاء المبيعات (`DomainError.reason`) بنصوصها. تُدمج في `adminAr.errors`. */
export const salesErrorsAr = {
  "order.not_found": "الطلب غير موجود.",
  "order.not_cancellable":
    "هذا الطلب لا يُلغى: دُفع أو انتهت مهلته أو أُلغي من قبل. حدّث الصفحة لترى حالته.",
  "order.cancel_blocked_by_live_attempt":
    "العميل في صفحة الدفع الآن. انتظر حتى تنتهي محاولته ثم حاول.",
  "order.cancel_reason_invalid": "اختر سببًا من القائمة.",
  "order.not_payable": "هذا الطلب لا يُدفع: انتهى أو أُلغي. يحتاج العميل طلبًا جديدًا.",
  "order.payment_window_passed":
    "انتهت مهلة الدفع لهذا الطلب، فلا يُسجَّل له دفع. يحتاج العميل طلبًا جديدًا.",
  "order.already_paid": "هذا الطلب مدفوع من قبل. لم يُسجَّل شيء.",
  "order.settle_blocked_by_live_attempt":
    "العميل يدفع الآن عبر بوابة الدفع. انتظر نتيجة محاولته قبل تسجيل دفع يدوي.",
  "orders.settle_preview_refused":
    "الشراء في وضع المعاينة: طلباته للعرض فقط ولا يُسجَّل عليها دفع.",
  "orders.settle_confirmation_required": "أكّد أنك تحققت من وصول المبلغ.",
  "orders.settle_token_invalid":
    "انتهت صلاحية نموذج التأكيد أو تغيّرت بياناته. أدخل البيانات من جديد.",
  "orders.settle_too_many_attempts": "محاولات كثيرة لتسجيل الدفع. انتظر عشر دقائق ثم حاول.",
  "payment.amount_mismatch": "المبلغ المستلم لا يساوي إجمالي الطلب. لا يُسجَّل دفع جزئي ولا زائد.",
  "payment.currency_mismatch": "عملة الدفعة لا تطابق عملة الطلب.",
  "payment.already_used": "هذه الدفعة مسجّلة على طلب آخر.",
  "manual_payment.method_invalid": "اختر طريقة الدفع من القائمة.",
  "manual_payment.reference_invalid":
    "المرجع الخارجي من 3 إلى 64 محرفًا، وفيه ثلاثة أحرف أو أرقام على الأقل.",
  "manual_payment.reference_used":
    "هذا المرجع مسجَّل من قبل على طلب آخر. المرجع الواحد لا يسوّي طلبين: تحقق من رقم الحوالة أو السند.",
  "manual_payment.received_on_invalid": "تاريخ الاستلام يجب أن يكون بين يوم إنشاء الطلب واليوم.",
  "manual_payment.note_too_long": "الملاحظة أطول من 500 محرف.",
  "amount.invalid_format": "اكتب المبلغ بالأرقام، مثل 1499 أو 1,499.50.",
  "amount.too_many_decimals": "خانتان عشريتان على الأكثر.",
  "amount.negative": "المبلغ لا يكون سالبًا.",
  "amount.too_large": "المبلغ أكبر من الحد المقبول.",
  "date.invalid_format": "اكتب التاريخ كاملًا.",
  "date.invalid": "هذا التاريخ غير صحيح.",
  "customer.not_found": "لا عميل بهذا الرقم.",
  "customers.mobile_invalid": "اكتب رقم جوال سعوديًا كاملًا، مثل 05XXXXXXXX.",
  "customers.too_many_lookups": "عمليات بحث كثيرة. انتظر عشر دقائق ثم حاول.",
  "customers.too_many_reveals": "كشفتَ أرقامًا كثيرة في وقت قصير. انتظر عشر دقائق ثم حاول.",
  "lead.not_found": "لم يُعثر على هذا الطلب أو لا جوال فيه. حدّث الصفحة.",
  "lead.reset_unconfirmed": "أكّد الإلغاء بتحديد الخانة أولًا.",
  "sales.invalid_request": "طلب غير صالح. حدّث الصفحة وحاول من جديد.",
  ...incidentErrorsAr,
  ...refundErrorsAr,
  ...catalogErrorsAr,
  ...installmentErrorsAr,
  ...showcaseErrorsAr,
} as const;

export const salesNoticesAr = {
  order_cancelled: "أُلغي الطلب.",
  manual_payment_recorded: "سُجّل الدفع وفُعّل الطلب.",
  ...incidentNoticesAr,
  ...refundNoticesAr,
  ...catalogNoticesAr,
  ...installmentNoticesAr,
  ...showcaseNoticesAr,
} as const;

/** أحداث البيع والدفع في سجل التدقيق والخط الزمني. المفاتيح رموز يكتبها الكود. */
export const salesAuditActionsAr = {
  ...leadsAuditActionsAr,
  order_created: "أُنشئ الطلب",
  order_expired: "انتهت مهلة الطلب",
  order_cancelled: "أُلغي الطلب",
  order_fulfilled: "اكتمل الطلب",
  payment_verified: "سُجّل الدفع",
  payment_rejected: "رُفضت دفعة",
  membership_created: "أُنشئ الاشتراك",
  membership_activated: "فُعّل الاشتراك المجدول",
  membership_closed_by_renewal: "أُغلق الاشتراك لأن تجديدًا حل محله",
  assessment_requested: "طُلب تقييم",
  payment_attempt_created: "بدأت محاولة دفع",
  payment_attempt_session_opened: "فُتحت جلسة الدفع",
  payment_attempt_pending: "محاولة الدفع بانتظار العميل",
  payment_attempt_authorized: "حُجز المبلغ",
  payment_attempt_captured: "حُصّل المبلغ",
  payment_attempt_failed: "فشلت محاولة الدفع",
  payment_attempt_voided: "عُكست محاولة الدفع",
  payment_attempt_expired: "انتهت جلسة الدفع",
  payment_attempt_refunded: "استُردت محاولة الدفع",
  payment_attempt_settled: "سُوّيت محاولة الدفع",
  manual_payment_recorded: "سُجّل دفع يدوي",
  phone_revealed: "كُشف جوال عميل",
  customer_sign_in_unlocked: "فُكّ قفل دخول عميل",
  ...incidentAuditActionsAr,
  ...refundAuditActionsAr,
  ...catalogAuditActionsAr,
  ...installmentAuditActionsAr,
  ...showcaseAuditActionsAr,
} as const;

/** تسميات مفاتيح `data` في أسطر تدقيق البيع. */
/** لماذا أُنشئ الاشتراك مجدولًا (`membership_created`)؛ `renewal_rule_undecided` في السجل قبل القرار 143. */
export const membershipReasonsAr = {
  awaiting_first_visit: "ينتظر تسجيل أول زيارة",
  previous_frozen: "الاشتراك السابق مجمَّد",
  payment_reversal_open: "دفعة عكسها المزوّد ولم تُراجَع",
  renewal_rule_undecided: "كان للعميل اشتراك حي، قبل حسم قاعدة التجديد",
} as const;

export const salesAuditDetailsAr = {
  ...leadsAuditDetailsAr,
  reference: "المرجع",
  orderReference: "مرجع الطلب",
  orderId: "الطلب",
  source: "من",
  externalReference: "المرجع الخارجي",
  receivedOn: "تاريخ الاستلام",
  amountMinor: "المبلغ بالهللة",
  currency: "العملة",
  provider: "المزوّد",
  providerPaymentId: "معرّف الدفعة",
  startsOn: "يبدأ",
  endsOn: "ينتهي",
  carriedDays: "أيام من السابق",
  closedOn: "أُغلق في",
  renewalId: "التجديد",
  ...incidentAuditDetailsAr,
  ...refundAuditDetailsAr,
  ...catalogAuditDetailsAr,
  ...installmentAuditDetailsAr,
  ...showcaseAuditDetailsAr,
} as const;

/** قيم تُترجم في أسطر تدقيق البيع: مصدر كشف الجوال، واسم «المزوّد» (المجهول باسمه العام لا برمزه). */
export const salesAuditValuesAr = {
  sources: { order: "تفصيل طلب", customer: "صفحة العميل" },
  providers: salesStatusesAr.payment.providers,
  unknownProvider: salesStatusesAr.payment.unknownProvider,
  changedFields: { ...catalogChangedFieldsAr, ...showcaseChangedFieldsAr },
} as const;
