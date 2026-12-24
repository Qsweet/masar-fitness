/**
 * ثوابت تقنية لمسار الشراء: حدود حماية من الإغراق والإدخال الضخم، لا سياسات عمل.
 * أي سياسة عمل (مهلة الدفع، قاعدة البدء…) تأتي من إعدادات النادي في القاعدة، لا من هنا.
 */

/** أقصى عدد من الطلبات المعلقة بانتظار الدفع لعميل واحد، يحدّ من حجز الطلبات بالإغراق. */
export const MAX_PENDING_ORDERS_PER_CUSTOMER = 3;

/** أقصى طول يُقبل لحقل الاسم قبل التحقق منه، يرفض المدخلات الضخمة مبكرًا. */
export const MAX_NAME_INPUT_LENGTH = 200;

/** أقصى طول يُقبل لحقل الجوال قبل تطبيعه (مسافات وشرطات ورمز الدولة متسامح معها). */
export const MAX_MOBILE_INPUT_LENGTH = 32;

/** أقصى طول لبريد العميل، وهو حد قيد القاعدة `orders_customer_email_shape` وحد يلا ستارت. */
export const MAX_EMAIL_INPUT_LENGTH = 254;

/** أقصى طول يُقبل لحقل الكوبون قبل تطبيعه والتحقق من صيغته. */
export const MAX_COUPON_INPUT_LENGTH = 64;

const MINUTE_MS = 60_000;
/** طول نافذة حدود المحاولات في مسار الشراء بالدقائق. */
const THROTTLE_WINDOW_MINUTES = 10;
export const CHECKOUT_THROTTLE_WINDOW_MS = THROTTLE_WINDOW_MINUTES * MINUTE_MS;

/**
 * أقصى إرسالات لنموذج الشراء من عنوان واحد في النافذة. سخيّ عمدًا: شبكات الجوال تشارك العنوان
 * بين مشتركين كثيرين (CGNAT)، والغرض إيقاف السكربت لا العميل.
 */
export const MAX_CHECKOUT_SUBMITS_PER_IP = 30;

/** أقصى محاولات إنشاء طلب لجوال واحد في النافذة، يحدّ من حجز طلبات أو كوبونات باسم جوال غيرك. */
export const MAX_CHECKOUT_SUBMITS_PER_MOBILE = 5;

/** أقصى فحوص كوبون في صفحة الشراء من عنوان واحد في النافذة، يحدّ من تخمين الرموز. */
export const MAX_COUPON_CHECKS_PER_IP = 60;

/** أقصى مفاتيح يحفظها كل محدِّد في الذاكرة، فلا تكبر مع مفاتيح مختلقة. */
export const MAX_THROTTLE_KEYS = 10_000;
