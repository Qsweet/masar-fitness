import "server-only";
import {
  CONTACT_INTERESTS,
  parseSaudiMobile,
  toAsciiDigits,
  TRIAL_GOALS,
  TRIAL_SLOTS,
  type ContactInterest,
  type SaudiMobile,
  type TrialGoal,
  type TrialSlot,
} from "@masar/domain";
import { z } from "zod";
import { LEAD_MAX_MESSAGE, LEAD_MAX_MOBILE, LEAD_MAX_NAME } from "@/config/leads";
import { LOCALES, type Locale } from "@/i18n/locales";

/**
 * التنظيف لا الرفض: النموذج يقبل أي نص، فما يُلصق فيه (جدولة في الاسم، سطر عمودي في الرسالة) يُنظَّف ويُحفظ
 * ولا يُسقط الطلب كله. محارف التحكم (ومنها NUL الذي يرفضه PostgreSQL) تصير مسافة، والعلامات غير المرئية تُحذف
 * من الاسم والجوال.
 */
const CONTROL = /\p{Cc}/gu;
const INVISIBLE = /\p{Cf}/gu;
const WHITESPACE_RUN = /\s+/gu;
const LINE_BREAK = /\r\n?|[\v\f\u0085\u2028\u2029]/gu;
/** محارف التحكم عدا السطر الجديد والجدولة: الرسالة نص حر بأسطر. */
const MESSAGE_CONTROL = /[^\P{Cc}\n\t]/gu;
const SEPARATORS = /[\s\-.()]/g;
/** جوال غير سعودي في نموذج الاستفسار: أرقام فقط بعلامة + اختيارية (قيد `lead_requests_mobile_shape`). */
const FOREIGN_MOBILE = /^\+?\d{5,19}$/;
/** رقم واحد وسط نص («واتس 0551234567»): أرقام تتخللها فواصل الكتابة المعتادة. */
const NUMBER_IN_TEXT = /\+?\d[\d \-.()]{3,}\d/g;

function cleanName(value: string): string {
  return value.replace(INVISIBLE, "").replace(CONTROL, " ").replace(WHITESPACE_RUN, " ").trim();
}

function cleanMessage(value: string): string {
  return value.replace(LINE_BREAK, "\n").replace(MESSAGE_CONTROL, " ").trim();
}

const name = z
  .string()
  .max(LEAD_MAX_NAME)
  .transform(cleanName)
  .refine((value) => value !== "");
const mobileText = z.string().max(LEAD_MAX_MOBILE);

const trialSchema = z.object({
  name,
  mobile: mobileText,
  goal: z.enum(TRIAL_GOALS),
  slot: z.enum(TRIAL_SLOTS),
  locale: z.enum(LOCALES),
});

const contactSchema = z.object({
  name,
  mobile: mobileText.default(""),
  interest: z.enum(CONTACT_INTERESTS),
  message: z.string().max(LEAD_MAX_MESSAGE).default("").transform(cleanMessage),
  locale: z.enum(LOCALES),
});

export interface TrialLead {
  readonly name: string;
  readonly mobile: SaudiMobile;
  readonly goal: TrialGoal;
  readonly slot: TrialSlot;
  readonly locale: Locale;
}

export interface ContactLead {
  readonly name: string;
  readonly mobile: string | null;
  readonly interest: ContactInterest;
  readonly message: string | null;
  readonly locale: Locale;
}

/** `mobile`: الجوال ليس سعوديًا صحيحًا (يُعرض خطؤه بجانب الحقل). `input`: شكل لا يصدر عن النموذج. */
export type LeadRejection = "mobile" | "input";
export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: LeadRejection };

export function parseTrialLead(raw: unknown): Parsed<TrialLead> {
  const form = trialSchema.safeParse(raw);
  if (!form.success) {
    return { ok: false, reason: "input" };
  }
  const mobile = parseSaudiMobile(form.data.mobile);
  if (!mobile.ok) {
    return { ok: false, reason: "mobile" };
  }
  return { ok: true, value: { ...form.data, mobile: mobile.value } };
}

function asMobile(text: string): string | null {
  const saudi = parseSaudiMobile(text);
  if (saudi.ok) {
    return saudi.value;
  }
  const digits = text.replace(SEPARATORS, "");
  return FOREIGN_MOBILE.test(digits) ? digits : null;
}

/**
 * جوال الاستفسار اختياري والحقل يقبل أي نص، فلا يُسقط الطلب بسببه أبدًا: E.164 حين يكون سعوديًا، وإلا أرقامه،
 * وإلا الرقم الوحيد وسط النص، وإلا null (رقمان أو ما لا يُقرأ رقمًا). الأرقام العربية تُوحَّد أولًا.
 */
export function contactMobile(typed: string): string | null {
  const ascii = toAsciiDigits(typed.replace(INVISIBLE, "")).trim();
  if (ascii === "") {
    return null;
  }
  const whole = asMobile(ascii);
  if (whole !== null) {
    return whole;
  }
  const numbers = ascii.match(NUMBER_IN_TEXT) ?? [];
  const [only] = numbers;
  return numbers.length === 1 && only !== undefined ? asMobile(only) : null;
}

export function parseContactLead(raw: unknown): Parsed<ContactLead> {
  const form = contactSchema.safeParse(raw);
  if (!form.success) {
    return { ok: false, reason: "input" };
  }
  const { message, mobile, ...rest } = form.data;
  return {
    ok: true,
    value: { ...rest, mobile: contactMobile(mobile), message: message === "" ? null : message },
  };
}
