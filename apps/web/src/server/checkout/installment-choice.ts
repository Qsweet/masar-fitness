import "server-only";
import {
  DomainError,
  err,
  installmentOfferKey,
  money,
  ok,
  type ContractDocument,
  type InstallmentFrequency,
  type Money,
  type Quote,
  type Result,
} from "@masar/domain";
import {
  directOffers,
  directOption,
  type DirectOptionView,
} from "@/components/installments/direct-view";
import type { Locale } from "@/i18n/locales";
import { readAuthenticatedCustomer } from "../account/session";
import { currentInstallmentTerms } from "../contract/current";
import { directInstallments } from "../installments";
import { getPayments } from "../payments/runtime";
import type { CheckoutForm, CheckoutOptions } from "./form-schema";

/** الخطة التي اختارها الزائر، بكل ما يوافق عليه. */
export interface ChosenPlan {
  readonly option: DirectOptionView;
  readonly offerKey: string;
  readonly firstPayment: Money;
  readonly terms: ContractDocument;
  /** جوال صاحب الجلسة: روابط الأقساط تصله. null: زائر يُدعى للدخول أولًا. */
  readonly mobile: string | null;
}

export interface PlanChoice {
  /** فارغة: التقسيط غير معروض لهذا الشراء. */
  readonly options: readonly DirectOptionView[];
  readonly chosen: ChosenPlan | null;
  /** طلب التقسيط برابط، وهو غير متاح الآن. */
  readonly unavailable: boolean;
}

interface ChoiceInput {
  readonly slug: string;
  readonly quote: Quote;
  readonly options: CheckoutOptions;
  readonly locale: Locale;
}

/**
 * التقسيط لاشتراك وحده بسعره المعروض: بلا إضافة ولا كوبون (قاعدة `agreedOffer` نفسها، وهي الحَكَم عند الإنشاء)،
 * وبمزوّد بطاقة يحصّل الدفعة الأولى.
 */
function installmentSource({ slug, quote, options }: ChoiceInput) {
  const [line, ...rest] = quote.lines;
  const plain = rest.length === 0 && options.couponInput === "" && options.addonSlugs.length === 0;
  return line === undefined || !plain || line.kind !== "membership" || getPayments() === null
    ? null
    : { slug, paidMonths: line.paidMonths, price: quote.total };
}

/** خيارات الدفع على دفعات في صفحة الشراء (القرار 220)، والمختار منها من الرابط. */
export async function planChoice(input: ChoiceInput): Promise<PlanChoice> {
  const { slug, options, locale } = input;
  const asked = options.payPlan;
  const source = installmentSource(input);
  const settings = source === null ? null : await directInstallments(slug);
  const offers = source === null ? [] : directOffers(settings, source);
  const offer = offers.find(({ frequency }) => frequency === asked);
  const terms = offer === undefined ? null : await currentInstallmentTerms();
  if (source === null || offer === undefined || terms === null) {
    const shown = source === null ? [] : offers.map((item) => directOption(item, source, locale));
    return { options: shown, chosen: null, unavailable: asked !== null };
  }
  const auth = await readAuthenticatedCustomer();
  return {
    options: offers.map((item) => directOption(item, source, locale)),
    unavailable: false,
    chosen: {
      option: directOption(offer, source, locale),
      offerKey: installmentOfferKey(offer),
      firstPayment: money(offer.firstPaymentMinor, source.price.currency),
      terms,
      mobile: auth?.phoneE164 ?? null,
    },
  };
}

/** ما وافق عليه المشتري من النموذج. اسم الموقّع اسمه في الطلب. */
export interface AcceptedPlan {
  readonly frequency: InstallmentFrequency;
  readonly offerKey: string;
  readonly terms: ContractDocument;
}

/**
 * يحكم على الموافقة مقابل الشروط المنشورة الآن. الدفع كاملًا: null بلا خطأ. نص آخر غير الذي رآه: الصفحة تُحدَّث،
 * فلا يُختم ما لم يُقرأ.
 */
export function acceptPlan(
  form: CheckoutForm,
  terms: ContractDocument | null,
): Result<AcceptedPlan | null, DomainError> {
  if (form.payPlan === undefined) {
    return ok(null);
  }
  if (terms === null) {
    return err(new DomainError("conflict", "installments.closed"));
  }
  if (form.planTermsVersion !== terms.version || form.planOffer === undefined) {
    return err(new DomainError("conflict", "installments.terms_changed"));
  }
  if (form.planConsent !== "yes") {
    const field = "planConsent";
    return err(new DomainError("validation", "installments.consent_required", { field }));
  }
  return ok({ frequency: form.payPlan, offerKey: form.planOffer, terms });
}

const PRICE_CHANGED = "cart.price_changed";
const SIGN_IN = "installments.sign_in_required";

/**
 * رفض الإنشاء لطلب مقسَّط: سعر جديد جدول جديد، فلا يُؤكَّد بالضغط ثانية كالدفع الكامل؛ والجوال المختلف عن الجلسة
 * على حقله.
 */
export function planRejection(error: DomainError): DomainError {
  if (error.reason === PRICE_CHANGED) {
    return new DomainError("conflict", "installments.terms_changed", { cause: error });
  }
  return error.reason === SIGN_IN
    ? new DomainError("conflict", SIGN_IN, { field: "mobile", cause: error })
    : error;
}
