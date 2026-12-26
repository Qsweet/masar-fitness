import "server-only";
import { createOrder, quoteCart, type CreatedOrder } from "@masar/db";
import {
  DomainError,
  err,
  type Buyer,
  type CouponCode,
  type PurchaseAgreement,
  type Quote,
  type RequestLocale,
  type Result,
} from "@masar/domain";
import { MAX_PENDING_ORDERS_PER_CUSTOMER } from "@/config/checkout";
import { guardCheckout } from "../checkout/failure";
import { newPublicToken } from "../checkout/place-order";
import { getDb } from "../db";
import { isServicesEnabled } from "./flag";
import { getServiceSaleGaps } from "./sale-gate";

/**
 * مسار الخدمات الوحيد إلى السلة (القرار 173): هو وحده يمرّر `allowService`، وخلف علمه. شراء النادي ويلا ستارت
 * وعروض الواجهة ترى منتج الخدمة غير متاح، فلا يُباع من باب آخر.
 */
function closed(): Result<never, DomainError> {
  return err(new DomainError("not_found", "cart.product_unavailable"));
}

/**
 * بوابة البيع (القرار 178): خدمة ناقصة السعر أو الباقة أو الشروط أو المدرب أو المقاعد، أو تأهيل بلا تأكيد
 * الترخيص، لا تُسعَّر ولا تُطلب. قائمة النواقص للوحة من `getServiceSaleGaps`؛ العميل يرى أنها غير متاحة.
 */
async function refusal(slug: string): Promise<Result<never, DomainError> | null> {
  if (!isServicesEnabled()) {
    return closed();
  }
  const gaps = await getServiceSaleGaps(slug);
  if (gaps === null) {
    return closed();
  }
  return gaps.length === 0 ? null : err(new DomainError("conflict", "service.not_ready"));
}

export interface ServiceQuoteRequest {
  readonly slug: string;
  /** كوبون يسمّي الخدمة في قائمته؛ «كل المنتجات» لا تشملها. */
  readonly couponCode: CouponCode | null;
}

/** سعر الخدمة المعلن، وهو سعر واحد للجميع؛ سعر العضو دفعة لاحقة. */
export async function getServiceQuote(
  request: ServiceQuoteRequest,
): Promise<Result<Quote, DomainError>> {
  return guardCheckout("services.quote_failed", async () => {
    const refused = await refusal(request.slug);
    if (refused !== null) {
      return refused;
    }
    return quoteCart(
      getDb(),
      {
        planSlug: request.slug,
        addonSlugs: [],
        couponCode: request.couponCode,
        allowService: true,
      },
      new Date(),
    );
  });
}

export interface PlaceServiceOrderInput {
  readonly slug: string;
  readonly couponCode: CouponCode | null;
  readonly buyer: Buyer;
  readonly customerEmail: string;
  /** نسختا الشروط وسياسة الاسترجاع اللتان وافق عليهما المشتري. إلزامية: لا خدمة بلا موافقة مختومة. */
  readonly agreement: PurchaseAgreement;
  readonly locale: RequestLocale;
  readonly idempotencyKey: string;
  readonly quotedTotalMinor: number;
}

/**
 * ينشئ طلب خدمة معلّقًا وحقّه المعلّق معه. لا حقل ملاحظة ولا أي بيان صحي: المدخلات هي مدخلات شراء
 * النادي نفسها. الحق يُفعَّل عند الدفع المتحقق منه وحده.
 */
export async function placeServiceOrder(
  input: PlaceServiceOrderInput,
): Promise<Result<CreatedOrder, DomainError>> {
  return guardCheckout("services.place_order_failed", async () => {
    const refused = await refusal(input.slug);
    if (refused !== null) {
      return refused;
    }
    return createOrder(getDb(), {
      planSlug: input.slug,
      addonSlugs: [],
      couponCode: input.couponCode,
      buyer: input.buyer,
      customerEmail: input.customerEmail,
      agreement: input.agreement,
      locale: input.locale,
      idempotencyKey: input.idempotencyKey,
      publicToken: newPublicToken(),
      quotedTotalMinor: input.quotedTotalMinor,
      allowService: true,
      maxPendingOrders: MAX_PENDING_ORDERS_PER_CUSTOMER,
      now: new Date(),
    });
  });
}
