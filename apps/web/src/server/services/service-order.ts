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

/**
 * مسار الخدمات الوحيد إلى السلة (القرار 173): هو وحده يمرّر `allowService`، وخلف علمه. شراء النادي ويلا ستارت
 * وعروض الواجهة ترى منتج الخدمة غير متاح، فلا يُباع من باب آخر.
 */
function closed(): Result<never, DomainError> {
  return err(new DomainError("not_found", "cart.product_unavailable"));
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
  if (!isServicesEnabled()) {
    return closed();
  }
  return guardCheckout("services.quote_failed", () =>
    quoteCart(
      getDb(),
      {
        planSlug: request.slug,
        addonSlugs: [],
        couponCode: request.couponCode,
        allowService: true,
      },
      new Date(),
    ),
  );
}

export interface PlaceServiceOrderInput {
  readonly slug: string;
  readonly couponCode: CouponCode | null;
  readonly buyer: Buyer;
  readonly customerEmail: string;
  readonly agreement: PurchaseAgreement | null;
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
  if (!isServicesEnabled()) {
    return closed();
  }
  return guardCheckout("services.place_order_failed", () =>
    createOrder(getDb(), {
      planSlug: input.slug,
      addonSlugs: [],
      couponCode: input.couponCode,
      buyer: input.buyer,
      customerEmail: input.customerEmail,
      ...(input.agreement === null ? {} : { agreement: input.agreement }),
      locale: input.locale,
      idempotencyKey: input.idempotencyKey,
      publicToken: newPublicToken(),
      quotedTotalMinor: input.quotedTotalMinor,
      allowService: true,
      maxPendingOrders: MAX_PENDING_ORDERS_PER_CUSTOMER,
      now: new Date(),
    }),
  );
}
