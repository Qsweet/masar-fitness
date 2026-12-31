import "server-only";
import { randomUUID } from "node:crypto";
import { money, type DomainError, type Money } from "@masar/domain";
import { moneyParts, type MoneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";
import type { AgreementTerms } from "./agreement";
import type { ReusableIntent } from "./intent";
import type { CheckoutField, CheckoutFieldErrors, CheckoutTyped } from "./form-schema";

export type CheckoutNotice = "price_changed" | "data_changed";

/**
 * حالة نموذج البيانات بين المحاولات (useActionState). الأخطاء مفاتيح أسباب تُترجم في العرض،
 * والإجمالي منسَّق هنا على الخادم فلا يُحسب في المتصفح.
 */
export interface CheckoutFormState {
  readonly values: CheckoutTyped;
  /** ما تلزم الموافقة عليه الآن بروابطه ونسختيه؛ null ما دامت الشروط أو سياسة الاسترجاع غير منشورة. */
  readonly agreement: AgreementTerms | null;
  readonly errors: CheckoutFieldErrors;
  readonly idempotencyKey: string;
  /** مفتاح المحاولة التي رُفضت لاختلاف بياناتها أو توقيعها؛ يرسله النموذج مع مفتاحه الجديد. */
  readonly correctsKey: string | null;
  readonly quotedTotalMinor: number;
  readonly total: MoneyParts;
  readonly notice: CheckoutNotice | null;
}

/**
 * الحالة الأولى عند عرض الصفحة: الإجمالي المعروض ومفتاح هذه النية. المفتاح جديد، إلا لمتصفح له طلب
 * معلّق بهذه النية نفسها (`reusableIntent`) فيُعاد مفتاحه واسم الموقّع ليعود الإرسال إلى طلبه القائم. علامة
 * الموافقة لا تعود.
 */
export function initialCheckoutState(
  total: Money,
  locale: Locale,
  agreement: AgreementTerms | null,
  intent: ReusableIntent | null = null,
  /** المطلوب الآن في زر الدفع: الدفعة الأولى لمن اختار التقسيط (القرار 220). */
  dueNow: Money = total,
): CheckoutFormState {
  return {
    values: {
      name: "",
      mobile: "",
      email: "",
      agreed: false,
      signature: intent?.signature ?? "",
      consentedVersion: null,
      planConsentedVersion: null,
      method: "moyasar",
    },
    agreement,
    errors: {},
    idempotencyKey: intent?.idempotencyKey ?? randomUUID(),
    correctsKey: null,
    quotedTotalMinor: total.amountMinor,
    total: moneyParts(dueNow, locale),
    notice: null,
  };
}

const VISIBLE_FIELDS: readonly CheckoutField[] = [
  "name",
  "mobile",
  "email",
  "coupon",
  "signature",
  "contract",
  "planConsent",
  "agreement",
];

/** أخطاء المجال على حقولها؛ ما لا حقل ظاهر له يذهب إلى النموذج. */
export function domainFieldErrors(errors: readonly DomainError[]): CheckoutFieldErrors {
  const result: CheckoutFieldErrors = {};
  for (const error of errors) {
    const field = VISIBLE_FIELDS.find((known) => known === error.field) ?? "form";
    result[field] ??= error.reason;
  }
  return result;
}

/** الإجمالي الجديد من سبب `cart.price_changed` كما يكتبه createOrder. */
function changedTotal(error: DomainError): number | undefined {
  const { cause } = error;
  if (typeof cause === "object" && cause !== null && "totalMinor" in cause) {
    return typeof cause.totalMinor === "number" ? cause.totalMinor : undefined;
  }
  return undefined;
}

/**
 * حالة النموذج بعد رفض الإنشاء. تغيّر السعر يأخذ الإجمالي الجديد ومفتاحًا جديدًا، فالتأكيد الثاني
 * يطابق ولا تنشأ حلقة؛ وتعارض المفتاح مفتاح جديد. غيرهما خطأ على حقله والمفتاح نفسه.
 */
export function stateAfterRejection(
  state: CheckoutFormState,
  error: DomainError,
  locale: Locale,
): CheckoutFormState {
  const total = error.reason === "cart.price_changed" ? changedTotal(error) : undefined;
  if (total !== undefined) {
    return {
      ...state,
      errors: {},
      idempotencyKey: randomUUID(),
      quotedTotalMinor: total,
      // العملة الوحيدة المدعومة (CURRENCIES)؛ السعر نفسه من القاعدة
      total: moneyParts(money(total), locale),
      notice: "price_changed",
    };
  }
  if (error.reason === "order.idempotency_key_reused") {
    const { idempotencyKey: correctsKey } = state;
    return {
      ...state,
      errors: {},
      idempotencyKey: randomUUID(),
      correctsKey,
      notice: "data_changed",
    };
  }
  return { ...state, errors: domainFieldErrors([error]), notice: null };
}
