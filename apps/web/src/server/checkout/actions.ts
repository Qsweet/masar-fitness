"use server";

import type { CreatedOrder } from "@masar/db";
import {
  err,
  ok,
  parseBuyer,
  parseCouponCode,
  type Buyer,
  type CouponCode,
  type DomainError,
  type Result,
} from "@masar/domain";
import { redirect } from "next/navigation";
import { localizedPath } from "@/i18n/locales";
import { EMPTY_CART } from "../cart/codec";
import { saveCart } from "../cart/cookie";
import { getServiceTerms } from "../services/service-order";
import { stampOrderTracking } from "../tracking/stamp-order";
import { afterOrderPath } from "./after-order";
import { checkAgreement, currentAgreement, type AgreementTerms } from "./agreement";
import { parseCustomerEmail } from "./email";
import { requireCheckout } from "./flag";
import { parseCheckoutForm, typedValues, type CheckoutForm } from "./form-schema";
import { domainFieldErrors, stateAfterRejection, type CheckoutFormState } from "./form-state";
import { saveIntent } from "./intent";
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

interface ReadDetails {
  /** الاسم والجوال والبريد والكوبون، أو أخطاؤها. */
  readonly details: Result<CheckoutDetails, readonly DomainError[]>;
  /** خطأ الموافقة إن لم تُقبل على النص المنشور الآن. */
  readonly agreementError: DomainError | null;
}

/** الاسم والجوال والبريد والكوبون والموافقة معًا: كل أخطاء الحقول دفعة واحدة. */
function readDetails(form: CheckoutForm, terms: AgreementTerms | null): ReadDetails {
  const buyer = parseBuyer({ name: form.name, mobile: form.mobile });
  const email = parseCustomerEmail(form.email);
  const coupon = parseCouponCode(form.coupon);
  const { termsVersion, returnsVersion } = form;
  const submitted = { accepted: form.agreement === "yes", termsVersion, returnsVersion };
  const agreement = checkAgreement(submitted, terms);
  const agreementError = agreement.ok ? null : agreement.error;
  if (buyer.ok && email.ok && coupon.ok) {
    const value = { buyer: buyer.value, customerEmail: email.value, couponCode: coupon.value };
    return { details: ok(value), agreementError };
  }
  const single = [email, coupon, agreement].flatMap((result) => (result.ok ? [] : [result.error]));
  return { details: err([...(buyer.ok ? [] : buyer.error), ...single]), agreementError };
}

/**
 * الطلب الجديد يلزمه موافقة على النص المنشور الآن. بلا موافقة مطابقة لا يُنشأ شيء، لكن نموذجًا أنشأ
 * طلبه من قبل (المفتاح والبيانات نفسها) يعود إلى طلبه القائم وموافقته كما خُتمت، ولو تغيّر النص بعده.
 */
async function placeOrReplay(
  input: PlaceOrderInput,
  agreementError: DomainError | null,
): Promise<Result<CreatedOrder, DomainError>> {
  if (agreementError === null) {
    return placeOrder(input);
  }
  const existing = await findPlacedOrder(input);
  return existing === null ? err(agreementError) : ok(existing);
}

/** خطأ الموافقة يمسح علامتها: النص تغيّر أو لم يُقبل، فتُطلب من جديد على ما يُعرض الآن. */
function rejectedDetails(
  state: CheckoutFormState,
  errors: readonly DomainError[],
): CheckoutFormState {
  const fields = domainFieldErrors(errors);
  const agreed = state.values.agreed && fields.agreement === undefined;
  return { ...state, values: { ...state.values, agreed }, errors: fields };
}

interface ReadyCheckout {
  readonly form: CheckoutForm;
  readonly terms: AgreementTerms | null;
  readonly details: CheckoutDetails;
  readonly agreementError: DomainError | null;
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
  const terms = await currentAgreement(form.value.locale);
  state = { ...state, agreement: terms };
  const { details, agreementError } = readDetails(form.value, terms);
  if (!details.ok) {
    return { ok: false, state: rejectedDetails(state, details.error) };
  }
  if (!allowSubmitForMobile(details.value.buyer.mobile)) {
    return { ok: false, state: throttled(state) };
  }
  const ready = { form: form.value, terms, details: details.value, agreementError };
  return { ok: true, ready, state };
}

function orderInput({ form, terms, details }: ReadyCheckout): PlaceOrderInput {
  return {
    slug: form.slug,
    addonSlugs: form.addons,
    ...details,
    // مطلوبة ومقبولة على النص المنشور الآن ⇒ نسختاه؛ غير مطلوبة ⇒ null بلا اختلاق
    agreement: terms?.versions ?? null,
    locale: form.locale,
    idempotencyKey: form.idempotencyKey,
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
  const { form, agreementError } = ready;
  const placed = await placeOrReplay(orderInput(ready), agreementError);
  if (!placed.ok) {
    return placed.error === agreementError
      ? rejectedDetails(state, [agreementError])
      : stateAfterRejection(state, publicSubmitError(placed.error), form.locale);
  }
  await recordPlaced(form, placed.value);
  redirect(await afterOrderPath({ order: placed.value, locale: form.locale, method: form.method }));
}
