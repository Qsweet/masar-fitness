import "server-only";
import { randomBytes } from "node:crypto";
import {
  createOrder,
  findReplayedOrder,
  type CreatedOrder,
  type CreateOrderInput,
} from "@masar/db";
import type {
  Buyer,
  CouponCode,
  DomainError,
  PurchaseAgreement,
  RequestLocale,
  Result,
} from "@masar/domain";
import { MAX_PENDING_ORDERS_PER_CUSTOMER } from "@/config/checkout";
import { readAuthenticatedCustomer } from "../account/session";
import { getDb } from "../db";
import { guardCheckout } from "./failure";

/** 32 بايت عشوائي: رمز رابط صفحة الطلب، لا يُخمَّن ولا يُشتق من المرجع. */
const PUBLIC_TOKEN_BYTES = 32;

export interface PlaceOrderInput {
  readonly slug: string;
  readonly addonSlugs: readonly string[];
  readonly couponCode: CouponCode | null;
  readonly buyer: Buyer;
  readonly customerEmail: string;
  /** نسختا الشروط وسياسة الاسترجاع حين كانت الموافقة مطلوبة وقُبلت، وإلا null. */
  readonly agreement: PurchaseAgreement | null;
  readonly locale: RequestLocale;
  readonly idempotencyKey: string;
  readonly quotedTotalMinor: number;
}

/** رمز صفحة الطلب: base64url بلا حشو، 43 محرفًا. */
export function newPublicToken(): string {
  return randomBytes(PUBLIC_TOKEN_BYTES).toString("base64url");
}

function createInput(input: PlaceOrderInput, verifiedCustomerId?: string): CreateOrderInput {
  return {
    ...(verifiedCustomerId === undefined ? {} : { verifiedCustomerId }),
    planSlug: input.slug,
    addonSlugs: input.addonSlugs,
    couponCode: input.couponCode,
    buyer: input.buyer,
    customerEmail: input.customerEmail,
    ...(input.agreement === null ? {} : { agreement: input.agreement }),
    locale: input.locale,
    idempotencyKey: input.idempotencyKey,
    publicToken: newPublicToken(),
    quotedTotalMinor: input.quotedTotalMinor,
    membershipOnly: true,
    maxPendingOrders: MAX_PENDING_ORDERS_PER_CUSTOMER,
    now: new Date(),
  };
}

/**
 * ينشئ الطلب المعلّق. أخطاء العمل تُرجَع نتيجة ليعرضها النموذج؛ عطل القاعدة يُسجَّل منقّحًا
 * (بلا جوال) ويُرمى خطأً عامًا. الضغطتان بالمفتاح نفسه ترجعان الطلب نفسه برمزه الأول.
 */
export function placeOrder(input: PlaceOrderInput): Promise<Result<CreatedOrder, DomainError>> {
  return guardCheckout("checkout.place_order_failed", async () => {
    // الجلسة وحدها تثبت صاحب الجوال: بها يُرفض بيع التذكرة لصاحب اشتراك حي (القرار 174)
    const auth = await readAuthenticatedCustomer();
    return createOrder(getDb(), createInput(input, auth?.customerId));
  });
}

/**
 * الطلب الذي أنشأه هذا النموذج نفسه من قبل (المفتاح والبيانات نفسها)، أو null. قراءة فقط: لمن أعاد
 * إرسال نموذج طلبه قائم وموافقته المعروضة لم تعد تطابق المنشور؛ يعود إلى طلبه وموافقته كما خُتمت.
 */
export function findPlacedOrder(input: PlaceOrderInput): Promise<CreatedOrder | null> {
  return guardCheckout("checkout.place_order_failed", () =>
    findReplayedOrder(getDb(), createInput(input)),
  );
}
