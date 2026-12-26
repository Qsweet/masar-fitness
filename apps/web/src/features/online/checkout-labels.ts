import { contractAr } from "@/i18n/dictionaries/contract-ar";
import { online } from "@/i18n/dictionaries/online-ar";
import { onlineLegal } from "@/i18n/dictionaries/online-legal-ar";

/** نصوص نموذج الشراء وحدها، يمررها الخادم إلى مكوّن المتصفح. */
export const checkoutLabels = {
  name: online.name,
  email: online.email,
  mobile: online.mobile,
  age: online.age,
  buy: online.buy,
  demoBuy: online.demoBuy,
  contract: { title: contractAr.titles.yalla, ...contractAr.form, errors: contractAr.errors },
  legal: {
    terms: onlineLegal.terms.title,
    returns: onlineLegal.returns.title,
    privacy: onlineLegal.privacy,
    agreement: onlineLegal.agreement,
    agreementProgramOnly: onlineLegal.agreementProgramOnly,
    required: onlineLegal.required,
    changed: onlineLegal.changed,
  },
} as const;
export type CheckoutLabels = typeof checkoutLabels;
