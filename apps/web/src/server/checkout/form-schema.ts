import "server-only";
import {
  INSTALLMENT_FREQUENCIES,
  MAX_ADDONS_PER_ORDER,
  MAX_AMOUNT_MINOR,
  type InstallmentFrequency,
} from "@masar/domain";
import { z } from "zod";
import {
  ADDED_PARAM,
  MAX_COUPON_INPUT_LENGTH,
  MAX_EMAIL_INPUT_LENGTH,
  MAX_MOBILE_INPUT_LENGTH,
  MAX_NAME_INPUT_LENGTH,
} from "@/config/checkout";
import { PAY_METHODS, PAY_PLAN_PARAM, type PayMethod } from "@/config/payments";
import { LOCALES } from "@/i18n/locales";

/** شكل slug المنتج كما في قيد القاعدة `products_slug_shape`. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_SLUG_LENGTH = 80;
/** الإجمالي بالهللة أرقام فقط بلا إشارة ولا كسور، وطوله يكفي حد int4. */
const MINOR_AMOUNT_PATTERN = /^\d{1,10}$/;

/** طول بصمة SHA-256 ست عشرية. */
const MAX_LEGAL_VERSION_LENGTH = 64;

/** `installmentOfferKey` لأطول خطة (51 قسطًا) أقل من هذا. */
const MAX_OFFER_KEY_LENGTH = 2000;

const slugSchema = z.string().max(MAX_SLUG_LENGTH).regex(SLUG_PATTERN);

/** حقول النموذج كما تصل: نصوص فقط، والأطوال حماية من المدخلات الضخمة قبل التحقق الحقيقي. */
const checkoutFormSchema = z.object({
  name: z.string().max(MAX_NAME_INPUT_LENGTH),
  mobile: z.string().max(MAX_MOBILE_INPUT_LENGTH),
  email: z.string().max(MAX_EMAIL_INPUT_LENGTH),
  coupon: z.string().max(MAX_COUPON_INPUT_LENGTH).default(""),
  idempotencyKey: z.uuid(),
  /** مفتاح الطلب الذي صُحّح توقيعه (القرار 183): يُفحص من جديد عند الإنشاء */
  correctsKey: z.uuid().optional(),
  quotedTotalMinor: z
    .string()
    .regex(MINOR_AMOUNT_PATTERN)
    .transform(Number)
    .pipe(z.number().int().min(0).max(MAX_AMOUNT_MINOR)),
  addons: z.array(slugSchema).max(MAX_ADDONS_PER_ORDER),
  locale: z.enum(LOCALES),
  slug: slugSchema,
  /** مربع الموافقة: غيابه مقبول هنا، ويحكم `checkAgreement` إن كان مطلوبًا */
  agreement: z.literal("yes").optional(),
  /** نسختا النصين كما رُسمتا مع المربع: للمقارنة بالمنشور عند الإرسال، ولا تُحفظان */
  termsVersion: z.string().max(MAX_LEGAL_VERSION_LENGTH).optional(),
  returnsVersion: z.string().max(MAX_LEGAL_VERSION_LENGTH).optional(),
  /** توقيع العقد حين يكون منشورًا (القرار 183): يحكم فيه `signContract`. النسخة للمقارنة وحدها. */
  signature: z.string().max(MAX_NAME_INPUT_LENGTH).optional(),
  contractConsent: z.literal("yes").optional(),
  contractVersion: z.string().max(MAX_LEGAL_VERSION_LENGTH).optional(),
  /** طريقة الدفع المختارة في الصفحة؛ غيابها البطاقة. تفعيلها يحكم به الخادم عند بدء الدفع. */
  method: z.enum(PAY_METHODS).default("moyasar"),
  /** التقسيط المباشر (القرار 220): غيابه الدفع كاملًا. العرض والنسخة للمقارنة بما يُحسب ويُنشر الآن وحدها. */
  payPlan: z.enum(INSTALLMENT_FREQUENCIES).optional(),
  planOffer: z.string().max(MAX_OFFER_KEY_LENGTH).optional(),
  planTermsVersion: z.string().max(MAX_LEGAL_VERSION_LENGTH).optional(),
  planConsent: z.literal("yes").optional(),
});

export type CheckoutForm = z.infer<typeof checkoutFormSchema>;

/** حقول النموذج التي يظهر الخطأ بجانبها، و`form` لما لا حقل له. */
export type CheckoutField =
  | "name"
  | "mobile"
  | "email"
  | "coupon"
  | "signature"
  | "contract"
  | "planConsent"
  | "agreement"
  | "form";

export type CheckoutFieldErrors = Partial<Record<CheckoutField, string>>;

/** أول خطأ لكل حقل ظاهر؛ أي حقل مخفي عُبث به خطأ عام على النموذج. */
const FIELD_REASONS: Readonly<Record<string, readonly [CheckoutField, string]>> = {
  name: ["name", "buyer.name_too_long"],
  mobile: ["mobile", "mobile.not_saudi_mobile"],
  email: ["email", "buyer.email_invalid"],
  coupon: ["coupon", "coupon.invalid_format"],
  signature: ["signature", "contract.signature_invalid"],
};

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function rawForm(formData: FormData) {
  return {
    name: text(formData, "name"),
    mobile: text(formData, "mobile"),
    email: text(formData, "email"),
    coupon: text(formData, "coupon"),
    idempotencyKey: text(formData, "idempotencyKey"),
    correctsKey: text(formData, "correctsKey"),
    quotedTotalMinor: text(formData, "quotedTotalMinor"),
    addons: formData.getAll("addon"),
    locale: text(formData, "locale"),
    slug: text(formData, "slug"),
    agreement: text(formData, "agreement"),
    termsVersion: text(formData, "termsVersion"),
    returnsVersion: text(formData, "returnsVersion"),
    signature: text(formData, "signature"),
    contractConsent: text(formData, "contractConsent"),
    contractVersion: text(formData, "contractVersion"),
    method: text(formData, "method"),
    payPlan: text(formData, "payPlan"),
    planOffer: text(formData, "planOffer"),
    planTermsVersion: text(formData, "planTermsVersion"),
    planConsent: text(formData, "planConsent"),
  };
}

function toFieldErrors(issues: readonly z.core.$ZodIssue[]): CheckoutFieldErrors {
  const errors: CheckoutFieldErrors = {};
  for (const issue of issues) {
    const [field, reason] = FIELD_REASONS[String(issue.path[0])] ?? ["form", "form.invalid"];
    errors[field] ??= reason;
  }
  return errors;
}

export type CheckoutFormResult =
  | { readonly ok: true; readonly value: CheckoutForm }
  | { readonly ok: false; readonly errors: CheckoutFieldErrors };

/** يتحقق من شكل النموذج وأطواله فقط؛ صحة الاسم والجوال والبريد والكوبون في المجال بعده. */
export function parseCheckoutForm(formData: FormData): CheckoutFormResult {
  const parsed = checkoutFormSchema.safeParse(rawForm(formData));
  if (!parsed.success) {
    return { ok: false, errors: toFieldErrors(parsed.error.issues) };
  }
  return { ok: true, value: parsed.data };
}

export interface CheckoutTyped {
  readonly name: string;
  readonly mobile: string;
  readonly email: string;
  /** علامة مربع الموافقة: تعود مع الخطأ كبقية ما أدخله */
  readonly agreed: boolean;
  /** التوقيع وموافقة العقد: يعودان مع الخطأ في الصفحة نفسها، ولا يُحفظان في المتصفح. */
  readonly signature: string;
  /** نسخة العقد التي وافق عليها. نص آخر على الشاشة لا تُحدَّد موافقته. */
  readonly consentedVersion: string | null;
  /** نسخة شروط التقسيط التي وافق عليها، كالعقد. */
  readonly planConsentedVersion: string | null;
  /** طريقة الدفع المختارة: تعود مع الخطأ كذلك. قيمة غريبة تُقرأ البطاقة. */
  readonly method: PayMethod;
}

/** النسخة التي وُضعت علامة الموافقة معها، أو null بلا علامة. */
function consentedTo(formData: FormData, consent: string, version: string): string | null {
  return text(formData, consent) === "yes"
    ? (text(formData, version) ?? "").slice(0, MAX_LEGAL_VERSION_LENGTH)
    : null;
}

/** بيانات المشتري كما كتبها الزائر، لإعادتها في النموذج مع الخطأ. */
export function typedValues(formData: FormData): CheckoutTyped {
  return {
    agreed: text(formData, "agreement") === "yes",
    signature: (text(formData, "signature") ?? "").slice(0, MAX_NAME_INPUT_LENGTH),
    consentedVersion: consentedTo(formData, "contractConsent", "contractVersion"),
    planConsentedVersion: consentedTo(formData, "planConsent", "planTermsVersion"),
    method: PAY_METHODS.find((known) => known === text(formData, "method")) ?? "moyasar",
    name: (text(formData, "name") ?? "").slice(0, MAX_NAME_INPUT_LENGTH),
    mobile: (text(formData, "mobile") ?? "").slice(0, MAX_MOBILE_INPUT_LENGTH),
    email: (text(formData, "email") ?? "").slice(0, MAX_EMAIL_INPUT_LENGTH),
  };
}

export interface CheckoutOptions {
  readonly addonSlugs: readonly string[];
  readonly couponInput: string;
  /** رقم ضغطة «اختر» التي أوصلت إلى الصفحة (`addToCart`)، أو undefined لمن وصل برابط. للقياس وحده. */
  readonly addedId: string | undefined;
  /** التقسيط المطلوب من الرابط، أو null للدفع كاملًا. */
  readonly payPlan: InstallmentFrequency | null;
}

/** معرّف ضغطة الإضافة في الرابط: UUID بالضبط، فلا يصير مفتاح التخزين نصًا يكتبه الزائر. */
const ADDED_ID = z.uuid();

type SearchValue = string | string[] | undefined;

function asList(value: SearchValue): string[] {
  return value === undefined ? [] : [value].flat();
}

export function isSlug(value: string): boolean {
  return value.length <= MAX_SLUG_LENGTH && SLUG_PATTERN.test(value);
}

/**
 * خيارات صفحة الشراء من الرابط (نموذج GET): `addon` متكرر و`coupon`. slug بشكل غريب ⇒ undefined
 * (404)؛ عدد الإضافات وصلاحيتها وصيغة الكوبون يحكم بها عرض السعر نفسه.
 */
export function parseCheckoutOptions(
  searchParams: Readonly<Record<string, SearchValue>>,
): CheckoutOptions | undefined {
  const addons = asList(searchParams.addon);
  if (!addons.every(isSlug)) {
    return undefined;
  }
  const [coupon = ""] = asList(searchParams.coupon);
  const added = ADDED_ID.safeParse(asList(searchParams[ADDED_PARAM])[0]);
  const [plan] = asList(searchParams[PAY_PLAN_PARAM]);
  // الأطول من الحد يبقى أطول من صيغة الكوبون فيُرفض بخطأ الصيغة، دون حمل نص ضخم
  return {
    addonSlugs: [...new Set(addons)],
    couponInput: coupon.slice(0, MAX_COUPON_INPUT_LENGTH + 1),
    addedId: added.success ? added.data : undefined,
    payPlan: INSTALLMENT_FREQUENCIES.find((known) => known === plan) ?? null,
  };
}
