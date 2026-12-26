import "server-only";
import type { PurchaseAgreement } from "@masar/domain";
import {
  MAX_COUPON_INPUT_LENGTH,
  MAX_EMAIL_INPUT_LENGTH,
  MAX_MOBILE_INPUT_LENGTH,
  MAX_NAME_INPUT_LENGTH,
} from "@/config/checkout";
import type { AgreementProblem } from "./legal";

/** حالة نموذج شراء يلا ستارت بين المحاولات: ما كتبه المشتري، وما تلزم الموافقة عليه الآن. */
export interface OnlineCheckoutState {
  readonly values: {
    readonly name: string;
    readonly email: string;
    readonly mobile: string;
    readonly coupon: string;
    readonly adult: boolean;
  };
  /** نسختا الصفحتين المنشورتين، أو null قبل نشرهما معًا. */
  readonly versions: PurchaseAgreement | null;
  /** سبب طلب الموافقة من جديد. العلامة نفسها لا تعود محددة أبدًا. */
  readonly problem: AgreementProblem | null;
}

export function initialOnlineCheckout(
  versions: PurchaseAgreement | null,
  email = "",
): OnlineCheckoutState {
  return {
    values: { name: "", email, mobile: "", coupon: "", adult: false },
    versions,
    problem: null,
  };
}

function typed(form: FormData, name: string, max: number): string {
  const value = form.get(name);
  return typeof value === "string" ? value.slice(0, max) : "";
}

export function askAgreementAgain(
  form: FormData,
  versions: PurchaseAgreement | null,
  problem: AgreementProblem,
): OnlineCheckoutState {
  return {
    values: {
      name: typed(form, "name", MAX_NAME_INPUT_LENGTH),
      email: typed(form, "email", MAX_EMAIL_INPUT_LENGTH),
      mobile: typed(form, "mobile", MAX_MOBILE_INPUT_LENGTH),
      coupon: typed(form, "coupon", MAX_COUPON_INPUT_LENGTH),
      adult: form.get("adult") === "yes",
    },
    versions,
    problem,
  };
}
