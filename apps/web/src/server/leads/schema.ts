import "server-only";
import {
  CHECK_DAYS,
  CHECK_GOALS,
  CHECK_OBSTACLES,
  CONTACT_INTERESTS,
  parseSaudiMobile,
  toAsciiDigits,
  TRIAL_GOALS,
  TRIAL_SLOTS,
  type ContactInterest,
  type FitnessCheckLead,
  type SaudiMobile,
  type TrialGoal,
  type TrialSlot,
} from "@masar/domain";
import { z } from "zod";
import { LEAD_MAX_MESSAGE, LEAD_MAX_MOBILE, LEAD_MAX_NAME } from "@/config/leads";
import { LOCALES, type Locale } from "@/i18n/locales";
import { visibleName } from "@/lib/visible-name";

/**
 * التنظيف لا الرفض: النموذج يقبل أي نص، فما يُلصق فيه (جدولة في الاسم، سطر عمودي في الرسالة) يُنظَّف ويُحفظ
 * ولا يُسقط الطلب كله. محارف التحكم (ومنها NUL الذي يرفضه PostgreSQL) تصير مسافة، والعلامات غير المرئية تُحذف
 * من الاسم والجوال.
 */
const INVISIBLE = /\p{Cf}/gu;
const LINE_BREAK = /\r\n?|[\v\f\u0085\u2028\u2029]/gu;
/** محارف التحكم عدا السطر الجديد والجدولة: الرسالة نص حر بأسطر. */
const MESSAGE_CONTROL = /[^\P{Cc}\n\t]/gu;
const SEPARATORS = /[\s\-.()]/g;
/** جوال غير سعودي في نموذج الاستفسار: أرقام فقط بعلامة + اختيارية (قيد `lead_requests_mobile_shape`). */
const FOREIGN_MOBILE = /^\+?\d{5,19}$/;
/** قطعة فيها رقم: أرقام تتخللها فواصل الكتابة داخل الرقم الواحد (مسافة، شرطة، نقطة، قوسان). */
const NUMBER_CHUNK = /\+?\d[\d \-.()]*/g;
const DIGIT_GROUP = /\d+/g;
/** مجموعتا أرقام بهذا الطول في قطعة واحدة رقمان لا رقم واحد مفصَّل («0551234567 0561234»). */
const FULL_NUMBER_DIGITS = 7;

function cleanMessage(value: string): string {
  return value.replace(LINE_BREAK, "\n").replace(MESSAGE_CONTROL, " ").trim();
}

const name = z
  .string()
  .max(LEAD_MAX_NAME)
  .transform(visibleName)
  .refine((value) => value !== "");
const mobileText = z.string().max(LEAD_MAX_MOBILE);

const trialSchema = z.object({
  name,
  mobile: mobileText,
  goal: z.enum(TRIAL_GOALS),
  slot: z.enum(TRIAL_SLOTS),
  locale: z.enum(LOCALES),
  check: z
    .object({
      goal: z.enum(CHECK_GOALS),
      days: z.enum(CHECK_DAYS),
      obstacle: z.enum(CHECK_OBSTACLES),
    })
    .nullable()
    .default(null),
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
  /** إجابات «اختبر لياقتك» المحفوظة، أو null من نموذج الزيارة. */
  readonly check: FitnessCheckLead | null;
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
 * جوال الاستفسار اختياري والحقل يقبل أي نص، فلا يُسقط الطلب بسببه أبدًا، ولا يُحفظ رقم مخمَّن: يُحفظ الرقم فقط
 * حين يكون في النص رقم واحد معقول (E.164 إن كان سعوديًا، وإلا أرقامه). قطعتان فيهما أرقام («055/1234567»،
 * «0551234567 أو 0559876543») أو رقمان كاملان متجاوران: null. الأرقام العربية تُوحَّد أولًا.
 */
export function contactMobile(typed: string): string | null {
  const ascii = toAsciiDigits(typed.replace(INVISIBLE, "")).trim();
  const chunks = ascii.match(NUMBER_CHUNK) ?? [];
  const [only] = chunks;
  if (chunks.length !== 1 || only === undefined) {
    return null;
  }
  const full = (only.match(DIGIT_GROUP) ?? []).filter(
    (group) => group.length >= FULL_NUMBER_DIGITS,
  );
  return full.length > 1 ? null : asMobile(only);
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
