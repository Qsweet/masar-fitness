"use server";

import type { CreatedOrder } from "@masar/db";
import {
  err,
  ok,
  parseBuyer,
  parseCouponCode,
  signContract,
  type Buyer,
  type ContractDocument,
  type CouponCode,
  type DomainError,
  type Result,
  type SignedContract,
} from "@masar/domain";
import { redirect } from "next/navigation";
import { signedOrderPath } from "@/config/payments";
import { localizedPath } from "@/i18n/locales";
import { EMPTY_CART } from "../cart/codec";
import { saveCart } from "../cart/cookie";
import { currentContract, currentInstallmentTerms } from "../contract/current";
import { refreshContractText } from "../contract/refresh";
import { getServiceTerms } from "../services/service-order";
import { stampOrderTracking } from "../tracking/stamp-order";
import { afterOrderPath } from "./after-order";
import { checkAgreement, currentAgreement, type AgreementTerms } from "./agreement";
import { parseCustomerEmail } from "./email";
import { requireCheckout } from "./flag";
import { parseCheckoutForm, typedValues, type CheckoutForm } from "./form-schema";
import { domainFieldErrors, stateAfterRejection, type CheckoutFormState } from "./form-state";
import { acceptPlan, planRejection, type AcceptedPlan } from "./installment-choice";
import { saveIntent } from "./intent";
import { planScope } from "./intent-codec";
import { findPlacedOrder, placeOrder, type PlaceOrderInput } from "./place-order";
import { checkoutThrottledError, publicSubmitError } from "./public-errors";
import { allowSubmitForMobile, allowSubmitFromIp, requestIp } from "./throttle";

function throttled(state: CheckoutFormState): CheckoutFormState {
  return { ...state, errors: domainFieldErrors([checkoutThrottledError()]) };
}

interface CheckoutDetails {
  readonly buyer: Buyer;
  readonly customerEmail: string;
  readonly couponCode: CouponCode | null;
}

/** ما يلزم قبوله قبل الطلب الجديد، من قراءة واحدة للمنشور. null: غير مطلوب. */
interface Required {
  readonly terms: AgreementTerms | null;
  readonly contract: ContractDocument | null;
  readonly planTerms: ContractDocument | null;
}

interface ReadDetails {
  /** الاسم والجوال والبريد والكوبون، أو أخطاؤها ومعها أخطاء القبول. */
  readonly details: Result<CheckoutDetails, readonly DomainError[]>;
  readonly contract: SignedContract | null;
  /** التقسيط الذي وافق على شروطه (القرار 220)، أو null للدفع كاملًا. */
  readonly plan: AcceptedPlan | null;
  /** أخطاء الموافقة وتوقيع العقد على النص المنشور الآن. فارغة: قُبل كل ما يلزم. */
  readonly consentErrors: readonly DomainError[];
}

/** الموافقة على الشروط وتوقيع العقد معًا، كلٌّ على نصه المنشور الآن. */
function readConsent(form: CheckoutForm, { terms, contract, planTerms }: Required) {
  const { termsVersion, returnsVersion } = form;
  const agreement = checkAgreement(
    { accepted: form.agreement === "yes", termsVersion, returnsVersion },
    terms,
  );
  const signed = signContract(contract, {
    signature: form.signature,
    consented: form.contractConsent === "yes",
    version: form.contractVersion,
  });
  const plan = acceptPlan(form, planTerms);
  const single = [plan, agreement].flatMap((result) => (result.ok ? [] : [result.error]));
  return {
    contract: signed.ok ? signed.value : null,
    plan: plan.ok ? plan.value : null,
    consentErrors: [...(signed.ok ? [] : signed.error), ...single],
  };
}

/** الاسم والجوال والبريد والكوبون والموافقة والتوقيع معًا: كل أخطاء الحقول دفعة واحدة. */
function readDetails(form: CheckoutForm, required: Required): ReadDetails {
  const buyer = parseBuyer({ name: form.name, mobile: form.mobile });
  const email = parseCustomerEmail(form.email);
  const coupon = parseCouponCode(form.coupon);
  const consent = readConsent(form, required);
  if (buyer.ok && email.ok && coupon.ok) {
    const value = { buyer: buyer.value, customerEmail: email.value, couponCode: coupon.value };
    return { details: ok(value), ...consent };
  }
  const single = [email, coupon].flatMap((result) => (result.ok ? [] : [result.error]));
  const errors = [...(buyer.ok ? [] : buyer.error), ...single, ...consent.consentErrors];
  return { details: err(errors), ...consent };
}

/**
 * الطلب الجديد يلزمه قبول النص المنشور الآن. بلا قبول مطابق لا يُنشأ شيء (null)، لكن نموذجًا أنشأ طلبه من
 * قبل (المفتاح والبيانات نفسها) يعود إلى طلبه القائم وموافقته وتوقيعه كما خُتما، ولو تغيّر النص بعده، ما لم يكتب توقيعًا آخر
 * والطلب لم يُدفع ولا يُدفع الآن.
 */
async function placeOrReplay(
  input: PlaceOrderInput,
  { form, consentErrors }: ReadyCheckout,
): Promise<Result<CreatedOrder, DomainError> | null> {
  if (consentErrors.length === 0) {
    return placeOrder(input);
  }
  const existing = await findPlacedOrder(input, form.signature);
  return existing === null ? null : ok(existing);
}

/**
 * خطأ الموافقة يمسح علامتها: النص تغيّر أو لم يُقبل، فتُطلب من جديد على ما يُعرض الآن. والعقد مثلها، ونصه
 * الجديد يُرسم مع هذا الرد.
 */
function rejectedDetails(
  state: CheckoutFormState,
  errors: readonly DomainError[],
): CheckoutFormState {
  const fields = domainFieldErrors(errors);
  const agreed = state.values.agreed && fields.agreement === undefined;
  const consentedVersion = fields.contract === undefined ? state.values.consentedVersion : null;
  const { planConsentedVersion: planned } = state.values;
  const planConsentedVersion = fields.planConsent === undefined ? planned : null;
  refreshContractText(fields.contract);
  const values = { ...state.values, agreed, consentedVersion, planConsentedVersion };
  return { ...state, values, errors: fields };
}

interface ReadyCheckout extends Omit<ReadDetails, "details"> {
  readonly form: CheckoutForm;
  readonly terms: AgreementTerms | null;
  readonly details: CheckoutDetails;
}

type Checked =
  | { readonly ok: true; readonly ready: ReadyCheckout; readonly state: CheckoutFormState }
  | { readonly ok: false; readonly state: CheckoutFormState };

/** حد العنوان، ثم شكل النموذج، ثم الحقول والموافقة معًا، ثم حد الجوال. لا كتابة هنا. */
async function checkSubmission(prev: CheckoutFormState, formData: FormData): Promise<Checked> {
  let state: CheckoutFormState = { ...prev, values: typedValues(formData), notice: null };
  if (!allowSubmitFromIp(await requestIp())) {
    return { ok: false, state: throttled(state) };
  }
  const form = parseCheckoutForm(formData);
  if (!form.ok) {
    return { ok: false, state: { ...state, errors: form.errors } };
  }
  // المربع يصل مع خطئه إلى من فتح الصفحة قبل نشر الشروط
  const [terms, contract, planTerms] = await Promise.all([
    currentAgreement(form.value.locale),
    currentContract("club"),
    form.value.payPlan === undefined ? null : currentInstallmentTerms(),
  ]);
  state = { ...state, agreement: terms };
  const { details, ...consent } = readDetails(form.value, { terms, contract, planTerms });
  if (!details.ok) {
    return { ok: false, state: rejectedDetails(state, details.error) };
  }
  if (!allowSubmitForMobile(details.value.buyer.mobile)) {
    return { ok: false, state: throttled(state) };
  }
  const ready = { form: form.value, terms, details: details.value, ...consent };
  return { ok: true, ready, state };
}

function orderInput({ form, terms, details, contract, plan }: ReadyCheckout): PlaceOrderInput {
  return {
    slug: form.slug,
    addonSlugs: form.addons,
    ...details,
    // مطلوبة ومقبولة على النص المنشور الآن ⇒ نسختاه؛ غير مطلوبة ⇒ null بلا اختلاق
    agreement: terms?.versions ?? null,
    contract,
    installments: plan === null ? null : { ...plan, signerName: details.buyer.name },
    locale: form.locale,
    idempotencyKey: form.idempotencyKey,
    correctsKey: form.correctsKey,
    quotedTotalMinor: form.quotedTotalMinor,
  };
}

/**
 * ما يُكتب مع الطلب المنشأ: الموافقة والإسناد (لا يُسقطه فشلها)، ثم نية هذا المتصفح ليعود الرجوع
 * والتحديث إلى الطلب نفسه، ثم السلة أدّت غرضها.
 */
async function recordPlaced(form: CheckoutForm, order: CreatedOrder): Promise<void> {
  await stampOrderTracking(order.orderId, localizedPath(form.locale, `/checkout/${form.slug}`));
  await saveIntent(form.idempotencyKey, {
    slug: form.slug,
    addonSlugs: form.addons,
    coupon: form.coupon,
    totalMinor: form.quotedTotalMinor,
    locale: form.locale,
    contractVersion: form.contractVersion ?? null,
    payPlan:
      form.payPlan === undefined
        ? null
        : planScope(form.payPlan, form.planOffer ?? "", form.planTermsVersion ?? ""),
  });
  // السلة للاشتراك وحده: شراء خدمة لا يمسح اشتراكًا ينتظر فيها
  if ((await getServiceTerms(form.slug)) === null) {
    await saveCart(EMPTY_CART);
  }
}

/**
 * إجراء صفحة الشراء الواحد (القرار 176): ينشئ الطلب ثم يبدأ دفعه بالطريقة المختارة ويحوّل إلى صفحة
 * المزوّد المستضافة. الترتيب ثابت: العلم أولًا (404 بلا أي قراءة)، ثم حد العنوان، ثم شكل النموذج، ثم
 * الاسم والجوال والبريد والكوبون معًا، ثم حد الجوال، ثم الإنشاء، ثم بدء الدفع (`afterOrderPath`).
 * لا قيمة من النموذج تُعتمد سعرًا: الإجمالي المرسل للمقارنة فقط، والسعر يُحسب من القاعدة. الضغطة الثانية
 * بالمفتاح نفسه تعود إلى الطلب نفسه ومحاولته نفسها. لا تفعيل هنا: التفعيل بتحقق الخادم من المزوّد وحده.
 * الحدّان يبطئان السكربت لا يمنعان منتحل الجوال: التحقق من الجوال شرط قبل فتح البيع للعموم.
 */
export async function submitCheckout(
  prev: CheckoutFormState,
  formData: FormData,
): Promise<CheckoutFormState> {
  requireCheckout();
  const checked = await checkSubmission(prev, formData);
  if (!checked.ok) {
    return checked.state;
  }
  const { ready, state } = checked;
  const { form, consentErrors } = ready;
  const placed = await placeOrReplay(orderInput(ready), ready);
  if (placed === null) {
    return rejectedDetails(state, consentErrors);
  }
  if (!placed.ok) {
    const error = form.payPlan === undefined ? placed.error : planRejection(placed.error);
    return stateAfterRejection(state, publicSubmitError(error), form.locale);
  }
  if (placed.value.firstSignatureKept) {
    // الطلب مدفوع أو يُدفع الآن بالتوقيع الأول: صفحته كما هو، بلا محاولة دفع ثانية
    redirect(localizedPath(form.locale, signedOrderPath(placed.value.publicToken)));
  }
  await recordPlaced(form, placed.value);
  // الدفعة الأولى بالبطاقة وحدها (القرار 220)
  const method = form.payPlan === undefined ? form.method : "moyasar";
  redirect(await afterOrderPath({ order: placed.value, locale: form.locale, method }));
}
