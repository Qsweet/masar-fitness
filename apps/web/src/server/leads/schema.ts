import "server-only";
import {
  CONTACT_INTERESTS,
  parseSaudiMobile,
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

/** محارف التحكم (ومنها NUL الذي يرفضه PostgreSQL) والعلامات غير المرئية لا مكان لها في اسم. */
const CONTROL = /\p{Cc}/u;
const INVISIBLE = /\p{Cf}/gu;
/** محارف التحكم عدا السطر الجديد والجدولة: الرسالة نص حر بأسطر. */
const MESSAGE_CONTROL = /[^\P{Cc}\n\r\t]/u;
/** جوال غير سعودي في نموذج الاستفسار: أرقام فقط بعلامة + اختيارية (قيد `lead_requests_mobile_shape`). */
const FOREIGN_MOBILE = /^\+?\d{5,19}$/;

const name = z
  .string()
  .max(LEAD_MAX_NAME)
  .transform((value) => value.replace(INVISIBLE, "").trim())
  .refine((value) => value !== "" && !CONTROL.test(value));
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
  message: z
    .string()
    .max(LEAD_MAX_MESSAGE)
    .default("")
    .transform((value) => value.trim())
    .refine((value) => !MESSAGE_CONTROL.test(value)),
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

/** الجوال اختياري: E.164 حين يكون سعوديًا، وإلا أرقامه كما كُتبت، وما ليس رقمًا يُرفض. */
function contactMobile(typed: string): Parsed<string | null> {
  const cleaned = typed.replace(INVISIBLE, "").trim();
  if (cleaned === "") {
    return { ok: true, value: null };
  }
  const saudi = parseSaudiMobile(cleaned);
  if (saudi.ok) {
    return { ok: true, value: saudi.value };
  }
  const digits = cleaned.replace(/[\s\-.()]/g, "");
  return FOREIGN_MOBILE.test(digits)
    ? { ok: true, value: digits }
    : { ok: false, reason: "mobile" };
}

export function parseContactLead(raw: unknown): Parsed<ContactLead> {
  const form = contactSchema.safeParse(raw);
  if (!form.success) {
    return { ok: false, reason: "input" };
  }
  const mobile = contactMobile(form.data.mobile);
  if (!mobile.ok) {
    return mobile;
  }
  const { message, ...rest } = form.data;
  return {
    ok: true,
    value: { ...rest, mobile: mobile.value, message: message === "" ? null : message },
  };
}
