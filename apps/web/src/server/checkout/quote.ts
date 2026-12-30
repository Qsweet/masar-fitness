import "server-only";
import { listPlanAddons, quoteCart, type PlanAddonOption } from "@masar/db";
import {
  err,
  ok,
  parseCouponCode,
  type DomainError,
  type Quote,
  type Result,
  type ServiceOfferTerms,
} from "@masar/domain";
import { refreshClubMember, type ClubMemberCheck } from "../account/club-member";
import { readAuthenticatedCustomer } from "../account/session";
import { getDb } from "../db";
import { serviceGate } from "../services/service-order";
import { guardCheckout } from "./failure";
import { couponThrottledError, publicQuoteCouponError } from "./public-errors";
import { allowCouponCheck, requestIp } from "./throttle";

export interface CheckoutQuoteRequest {
  readonly slug: string;
  readonly addonSlugs: readonly string[];
  /** نص الكوبون كما كتبه الزائر؛ يُنظَّف ويُتحقق من صيغته هنا. */
  readonly couponInput: string;
}

export type CheckoutViewer = "guest" | ClubMemberCheck["kind"];

export interface CheckoutQuote {
  readonly quote: Quote;
  /** الإضافات المعروضة مع الباقة (خانات نموذج الخيارات). */
  readonly addons: readonly PlanAddonOption[];
  /** الكوبون منظَّفًا كما سيُرسل مع الطلب، أو "" بلا كوبون أو بصيغة خاطئة أو بلا فحص. */
  readonly couponCode: string;
  /** شروط الباقة حين يكون المنتج خدمة تُباع الآن (القرار 181)، وإلا null. */
  readonly service: ServiceOfferTerms | null;
  /** من يرى سعر المشتركين: زائر يُدعى للدخول، أو من دخل وجوابُ اشتراكه. */
  readonly viewer: CheckoutViewer;
}

/**
 * الكوبون الذي يُفحص فعلًا: صيغته صحيحة وضمن حد فحوص العنوان. خطأ الصيغة أو الحد يُعاد على
 * حقله، والعرض يُسعَّر بلا كوبون فيرى العميل السعر بلا خصمه.
 */
async function couponToCheck(input: string) {
  const parsed = parseCouponCode(input);
  if (!parsed.ok) {
    return { code: null, error: parsed.error };
  }
  if (parsed.value !== null && !allowCouponCheck(await requestIp())) {
    return { code: null, error: couponThrottledError() };
  }
  return { code: parsed.value, error: null };
}

/** الخدمة تُسعَّر بإذنها، ولصاحب الجلسة الموثقة سعر الأعضاء إن استحقه. غيرها لا يُسأل عن جلسة. */
async function serviceOptions(service: ServiceOfferTerms | null) {
  if (service === null) {
    return { viewer: "guest" as const, options: {} };
  }
  const auth = await readAuthenticatedCustomer();
  if (auth === null) {
    return { viewer: "guest" as const, options: { allowService: true } };
  }
  const { kind } = await refreshClubMember(auth);
  return {
    viewer: kind,
    options: { allowService: true, verifiedCustomerId: auth.customerId },
  };
}

/**
 * عرض السعر قبل الجوال (المكانة unknown) بمحرك الطلب نفسه. الصفحة عامة بلا هوية، فكل رفض
 * للكوبون نص واحد (`publicQuoteCouponError`) وفحوصه محدودة لكل عنوان، فلا تصلح لتخمين الرموز.
 */
export async function getCheckoutQuote(
  request: CheckoutQuoteRequest,
): Promise<Result<CheckoutQuote, DomainError>> {
  const coupon = await couponToCheck(request.couponInput);
  const now = new Date();
  return guardCheckout<Result<CheckoutQuote, DomainError>>("checkout.quote_failed", async () => {
    const db = getDb();
    const gate = await serviceGate(request.slug);
    if (gate.kind === "refused") {
      return err(gate.error);
    }
    const service = gate.kind === "open" ? gate.terms : null;
    const { viewer, options } = await serviceOptions(service);
    const quoted = await quoteCart(
      db,
      {
        planSlug: request.slug,
        addonSlugs: request.addonSlugs,
        couponCode: coupon.code,
        ...options,
      },
      now,
    );
    if (!quoted.ok) {
      return quoted;
    }
    const couponError = coupon.error ?? publicQuoteCouponError(quoted.value.couponError);
    const addons = await listPlanAddons(db, request.slug, now);
    const couponCode = coupon.code ?? "";
    return ok({ quote: { ...quoted.value, couponError }, addons, couponCode, service, viewer });
  });
}
