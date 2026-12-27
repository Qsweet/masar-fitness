/**
 * حدود محاولات المصادقة (EA-008، EA-009): كلها في هذا الملف، وعدّاداتها في القاعدة
 * (`server/rate-limit/shared.ts`) فتصمد لإعادة التشغيل وتشترك فيها كل العمليات.
 *
 * ما عليه «مقترح» رقم اختاره المهندس وينتظر اعتماد المالك. الباقي منقول من حدود كانت قائمة.
 */
import {
  ADMIN_THROTTLE_WINDOW_MS,
  MAX_CURRENT_PASSWORD_CHECKS_PER_STAFF,
  MAX_LOGIN_ATTEMPTS_PER_EMAIL,
  MAX_LOGIN_ATTEMPTS_PER_IP,
  MAX_MFA_ATTEMPTS_PER_IP,
  MAX_MFA_ATTEMPTS_PER_STAFF,
} from "./admin";
import {
  CHECKOUT_THROTTLE_WINDOW_MS,
  MAX_CHECKOUT_SUBMITS_PER_IP,
  MAX_CHECKOUT_SUBMITS_PER_MOBILE,
} from "./checkout";

export interface AuthLimitRule {
  /** اسم ثابت يدخل في مفتاح العدّاد: تغييره يبدأ عدًّا جديدًا. */
  readonly scope: string;
  readonly limit: number;
  readonly windowMs: number;
  /** بلوغه يُسجَّل تحذيرًا للمشغّل: قد يكون شبكة كبيرة حقيقية لا مهاجمًا. */
  readonly warnWhenReached?: true;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

function rule(scope: string, limit: number, windowMs: number): AuthLimitRule {
  return { scope, limit, windowMs };
}

/** تهدئة إرسال رمز الدخول للجوال الواحد (قائمة سابقًا في القاعدة، وتسري الآن على كل رقم مسجَّلًا أو لا). */
export const OTP_COOLDOWN_MS = 60_000;

/**
 * الحد الضيق على **الزوج** (صاحب الحساب مع العنوان)، والحد على الحساب وحده أوسع منه بأضعاف: من يعرف جوال
 * عضو يستهلك زوجه هو، ولا يقفل العضو من عنوانه إلا بعناوين كثيرة. كل أرقام 24 ساعة هنا مقترحة.
 */
const OTP_SENDS_PER_PHONE_AND_IP_PER_DAY = 5;
const OTP_SENDS_PER_PHONE_PER_DAY = 20;
/** أقصى طلبات رمز من عنوان واحد في 24 ساعة. مقترح، وسخيّ: شبكات الجوال تشارك العنوان (CGNAT). */
const OTP_SENDS_PER_IP_PER_DAY = 300;
/** أقصى رموز خاطئة عبر كل الرموز المعاد إصدارها: للجوال من عنوان واحد، ثم للجوال من كل العناوين. مقترحة. */
const OTP_FAILURES_PER_PHONE_AND_IP_PER_HOUR = 5;
const OTP_FAILURES_PER_PHONE_AND_IP_PER_DAY = 10;
const OTP_FAILURES_PER_PHONE_PER_DAY = 50;

export const OTP_SEND_LIMITS = {
  ipWindow: rule("otp.send.ip", MAX_CHECKOUT_SUBMITS_PER_IP, CHECKOUT_THROTTLE_WINDOW_MS),
  ipDay: {
    ...rule("otp.send.ip.day", OTP_SENDS_PER_IP_PER_DAY, DAY_MS),
    warnWhenReached: true,
  },
  pairDay: rule("otp.send.pair.day", OTP_SENDS_PER_PHONE_AND_IP_PER_DAY, DAY_MS),
  phoneCooldown: rule("otp.send.phone.cooldown", 1, OTP_COOLDOWN_MS),
  phoneDay: rule("otp.send.phone.day", OTP_SENDS_PER_PHONE_PER_DAY, DAY_MS),
} as const;

export const OTP_VERIFY_LIMITS = {
  ipWindow: rule("otp.verify.ip", MAX_LOGIN_ATTEMPTS_PER_IP, ADMIN_THROTTLE_WINDOW_MS),
  pairHour: rule("otp.verify.pair.hour", OTP_FAILURES_PER_PHONE_AND_IP_PER_HOUR, HOUR_MS),
  pairDay: rule("otp.verify.pair.day", OTP_FAILURES_PER_PHONE_AND_IP_PER_DAY, DAY_MS),
  phoneDay: rule("otp.verify.phone.day", OTP_FAILURES_PER_PHONE_PER_DAY, DAY_MS),
} as const;

/** أقصى روابط دخول يلا ستارت في 24 ساعة: للبريد من عنوان واحد، وللبريد كله، وللعنوان. مقترحة. */
const LINK_SENDS_PER_EMAIL_AND_IP_PER_DAY = 5;
const LINK_SENDS_PER_EMAIL_PER_DAY = 20;
const LINK_SENDS_PER_IP_PER_DAY = 100;

export const LINK_SEND_LIMITS = {
  ipWindow: rule("online_link.send.ip", MAX_CHECKOUT_SUBMITS_PER_IP, CHECKOUT_THROTTLE_WINDOW_MS),
  ipDay: rule("online_link.send.ip.day", LINK_SENDS_PER_IP_PER_DAY, DAY_MS),
  pairDay: rule("online_link.send.pair.day", LINK_SENDS_PER_EMAIL_AND_IP_PER_DAY, DAY_MS),
  emailWindow: rule(
    "online_link.send.email",
    MAX_CHECKOUT_SUBMITS_PER_MOBILE,
    CHECKOUT_THROTTLE_WINDOW_MS,
  ),
  emailDay: rule("online_link.send.email.day", LINK_SENDS_PER_EMAIL_PER_DAY, DAY_MS),
} as const;

/**
 * روابط التجربة المجانية في 24 ساعة (القرار 184)، فوق حدود رابط الدخول لا بدلها: النموذج يراسل أي بريد يُكتب فيه،
 * ورابط الدخول للمشتركين وحدهم. كلها مقترحة. حد الموقع كله يحمي سمعة البريد إن وُزِّع الإرسال على عناوين كثيرة.
 */
const TRIAL_LINKS_PER_MAILBOX_PER_DAY = 3;
const TRIAL_LINKS_PER_IP_PER_DAY = 20;
export const TRIAL_LINKS_SITE_PER_DAY = 300;

export const TRIAL_LINK_LIMITS = {
  ipDay: rule("online_trial.send.ip.day", TRIAL_LINKS_PER_IP_PER_DAY, DAY_MS),
  mailboxDay: rule("online_trial.send.email.day", TRIAL_LINKS_PER_MAILBOX_PER_DAY, DAY_MS),
  siteDay: rule("online_trial.send.site.day", TRIAL_LINKS_SITE_PER_DAY, DAY_MS),
} as const;

export const LINK_CLAIM_LIMIT = rule(
  "online_link.claim.ip",
  MAX_CHECKOUT_SUBMITS_PER_IP,
  CHECKOUT_THROTTLE_WINDOW_MS,
);

const PARTNER_PIN_FAILURES_PER_SLUG = 5;
/** فرع فيه أكثر من موظف خلف عنوان واحد. */
const PARTNER_PIN_FAILURES_PER_IP = 20;
/** حدّا اليوم يحميان الرموز القديمة القصيرة من تخمين بطيء. مقترحان. */
const PARTNER_PIN_FAILURES_PER_SLUG_PER_DAY = 50;
const PARTNER_PIN_FAILURES_PER_IP_PER_DAY = 100;

export const PARTNER_PIN_LIMITS = {
  ipWindow: rule("partner.pin.ip", PARTNER_PIN_FAILURES_PER_IP, ADMIN_THROTTLE_WINDOW_MS),
  ipDay: rule("partner.pin.ip.day", PARTNER_PIN_FAILURES_PER_IP_PER_DAY, DAY_MS),
  slugWindow: rule("partner.pin.slug", PARTNER_PIN_FAILURES_PER_SLUG, ADMIN_THROTTLE_WINDOW_MS),
  slugDay: rule("partner.pin.slug.day", PARTNER_PIN_FAILURES_PER_SLUG_PER_DAY, DAY_MS),
} as const;

export const STAFF_LIMITS = {
  loginIp: rule("staff.login.ip", MAX_LOGIN_ATTEMPTS_PER_IP, ADMIN_THROTTLE_WINDOW_MS),
  loginEmail: rule("staff.login.email", MAX_LOGIN_ATTEMPTS_PER_EMAIL, ADMIN_THROTTLE_WINDOW_MS),
  mfaIp: rule("staff.mfa.ip", MAX_MFA_ATTEMPTS_PER_IP, ADMIN_THROTTLE_WINDOW_MS),
  mfaStaff: rule("staff.mfa.staff", MAX_MFA_ATTEMPTS_PER_STAFF, ADMIN_THROTTLE_WINDOW_MS),
  currentPassword: rule(
    "staff.password.staff",
    MAX_CURRENT_PASSWORD_CHECKS_PER_STAFF,
    ADMIN_THROTTLE_WINDOW_MS,
  ),
} as const;
