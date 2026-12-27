import type { AuthLimitRule } from "./auth-limits";
import {
  CHECKOUT_THROTTLE_WINDOW_MS,
  MAX_CHECKOUT_SUBMITS_PER_MOBILE,
  MAX_EMAIL_INPUT_LENGTH,
} from "./checkout";
import {
  LEAD_DAILY_CAP_PER_CLUB,
  LEAD_DAILY_CAP_WINDOW_MS,
  LEAD_LIMITS,
  LEAD_MAX_MOBILE,
  LEAD_MAX_NAME,
} from "./leads";

/** حدود نموذج الشكاوى (القرار 185)، مطابقة لقيود جدول `complaints`. */
export const COMPLAINT_LIMITS_TEXT = {
  description: 2_000,
  name: LEAD_MAX_NAME,
  mobile: LEAD_MAX_MOBILE,
  email: MAX_EMAIL_INPUT_LENGTH,
  relatedNumber: 40,
  reference: 40,
} as const;

/** أعضاء النادي على شبكته الواحدة، وشركات الجوال تشرك عملاء كثيرين في عنوان: 60 لا 15. */
const SUBMITS_PER_IP_DAY = 60;
/** لا يبلغه صاحب جوال حقيقي، ويمنع رقمًا واحدًا من ملء سقف النادي. */
const SUBMITS_PER_MOBILE_DAY = 10;

/**
 * حدود المحاولات بأرقام نماذج الزوار القائمة ونطاقات خاصة، فلا يستهلك نموذج من حصة الآخر. المتابعة بحد
 * عنوان وحده: الرقم المرجعي 60 بتًا فلا يُخمَّن، وحد على الجوال يمنع صاحبه بمحاولات غيره.
 */
export const COMPLAINT_RATE_LIMITS = {
  submitIp: { ...LEAD_LIMITS.ipWindow, scope: "complaint.submit.ip" },
  submitIpDay: {
    ...LEAD_LIMITS.ipDay,
    scope: "complaint.submit.ip.day",
    limit: SUBMITS_PER_IP_DAY,
  },
  submitMobile: {
    scope: "complaint.submit.mobile",
    limit: MAX_CHECKOUT_SUBMITS_PER_MOBILE,
    windowMs: CHECKOUT_THROTTLE_WINDOW_MS,
  },
  submitMobileDay: {
    ...LEAD_LIMITS.ipDay,
    scope: "complaint.submit.mobile.day",
    limit: SUBMITS_PER_MOBILE_DAY,
  },
  trackIp: { ...LEAD_LIMITS.ipWindow, scope: "complaint.track.ip" },
} as const satisfies Readonly<Record<string, AuthLimitRule>>;

/** سقف ما يُحفظ للنادي في يوم: حاجز إغراق، بقيمة طلبات الزوار نفسها. */
export const COMPLAINT_DAILY_CAP = LEAD_DAILY_CAP_PER_CLUB;
export const COMPLAINT_DAILY_CAP_WINDOW_MS = LEAD_DAILY_CAP_WINDOW_MS;

/** حقل خفي لا يراه الناس ولا قارئ الشاشة: ما يملؤه برنامج آلي لا يُحفظ. */
export const COMPLAINT_TRAP_FIELD = "contact_page";
