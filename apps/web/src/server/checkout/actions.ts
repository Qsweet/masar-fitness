"use server";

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
import { stampOrderTracking } from "../tracking/stamp-order";
import { checkAgreement, currentAgreement, type AgreementTerms } from "./agreement";
import { parseCustomerEmail } from "./email";
import { requireCheckout } from "./flag";
import { parseCheckoutForm, typedValues, type CheckoutForm } from "./form-schema";
import { domainFieldErrors, stateAfterRejection, type CheckoutFormState } from "./form-state";
import { placeOrder } from "./place-order";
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

/** الاسم والجوال والبريد والكوبون والموافقة معًا: كل أخطاء الحقول دفعة واحدة. */
function readDetails(
  form: CheckoutForm,
  terms: AgreementTerms | null,
): Result<CheckoutDetails, readonly DomainError[]> {
  const buyer = parseBuyer({ name: form.name, mobile: form.mobile });
  const email = parseCustomerEmail(form.email);
  const coupon = parseCouponCode(form.coupon);
  const { termsVersion, returnsVersion } = form;
  const submitted = { accepted: form.agreement === "yes", termsVersion, returnsVersion };
  const agreement = checkAgreement(submitted, terms);
  if (buyer.ok && email.ok && coupon.ok && agreement.ok) {
    return ok({ buyer: buyer.value, customerEmail: email.value, couponCode: coupon.value });
  }
  const single = [email, coupon, agreement].flatMap((result) => (result.ok ? [] : [result.error]));
  return err([...(buyer.ok ? [] : buyer.error), ...single]);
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

/**
 * إجراء نموذج بيانات الشراء. الترتيب ثابت: العلم أولًا (404 بلا أي قراءة)، ثم حد العنوان، ثم شكل
 * النموذج، ثم الاسم والجوال والبريد والكوبون معًا، ثم حد الجوال، ثم الإنشاء، ثم التحويل إلى صفحة الطلب.
 * بعد النجاح تُفرَّغ السلة. لا قيمة من النموذج تُعتمد سعرًا: الإجمالي المرسل للمقارنة فقط، والسعر يُحسب من القاعدة.
 * الحدّان يبطئان السكربت لا يمنعان منتحل الجوال: التحقق من الجوال شرط قبل فتح البيع للعموم.
 */
export async function submitCheckout(
  prev: CheckoutFormState,
  formData: FormData,
): Promise<CheckoutFormState> {
  requireCheckout();
  let state: CheckoutFormState = { ...prev, values: typedValues(formData), notice: null };
  if (!allowSubmitFromIp(await requestIp())) {
    return throttled(state);
  }
  const form = parseCheckoutForm(formData);
  if (!form.ok) {
    return { ...state, errors: form.errors };
  }
  // المربع يصل مع خطئه إلى من فتح الصفحة قبل نشر الشروط
  const terms = await currentAgreement(form.value.locale);
  state = { ...state, agreement: terms };
  const details = readDetails(form.value, terms);
  if (!details.ok) {
    return rejectedDetails(state, details.error);
  }
  if (!allowSubmitForMobile(details.value.buyer.mobile)) {
    return throttled(state);
  }
  const placed = await placeOrder({
    slug: form.value.slug,
    addonSlugs: form.value.addons,
    ...details.value,
    // مطلوبة ومقبولة على النص المنشور الآن (وإلا رُفض أعلاه) ⇒ نسختاه؛ غير مطلوبة ⇒ null بلا اختلاق
    agreement: terms?.versions ?? null,
    locale: form.value.locale,
    idempotencyKey: form.value.idempotencyKey,
    quotedTotalMinor: form.value.quotedTotalMinor,
  });
  if (!placed.ok) {
    return stateAfterRejection(state, publicSubmitError(placed.error), form.value.locale);
  }
  // الموافقة والإسناد مع الطلب (لا يُسقطه فشلها)، ثم السلة أدّت غرضها
  await stampOrderTracking(
    placed.value.orderId,
    localizedPath(form.value.locale, `/checkout/${form.value.slug}`),
  );
  await saveCart(EMPTY_CART);
  redirect(localizedPath(form.value.locale, `/checkout/orders/${placed.value.publicToken}`));
}
