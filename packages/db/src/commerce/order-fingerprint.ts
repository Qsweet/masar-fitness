import { createHash } from "node:crypto";
import { canonicalOrderRequest } from "@masar/domain";
import type { CreateOrderInput } from "./create-order";

/** طلب بلا بريد ولا برنامج رقمي يحتفظ بصيغته السابقة، فبصمات الطلبات القائمة لا تتغير. */
function fingerprintPayload(canonical: string, input: CreateOrderInput): string {
  const { customerEmail, digital } = input;
  if (digital !== undefined) {
    return JSON.stringify([canonical, digital.versionId, digital.termsVersion, digital.email]);
  }
  const base = customerEmail === undefined ? canonical : JSON.stringify([canonical, customerEmail]);
  const { installments } = input;
  if (installments === undefined) {
    return base;
  }
  // الجدول والشروط الموافَق عليهما جزء من الطلب: مفتاح قديم لا يعيد طلبًا بجدول آخر (القرار 220)
  const { frequency, offerKey, terms } = installments;
  return JSON.stringify([base, "installments", frequency, offerKey, terms.version]);
}

/** بصمة الطلب: sha256 للصيغة المعيارية، 64 محرفًا ست عشريًا. */
export function orderFingerprint(input: CreateOrderInput): string {
  const canonical = canonicalOrderRequest({
    planSlug: input.planSlug,
    addonSlugs: input.addonSlugs,
    couponCode: input.couponCode,
    buyer: input.buyer,
    locale: input.locale,
  });
  return createHash("sha256").update(fingerprintPayload(canonical, input)).digest("hex");
}
