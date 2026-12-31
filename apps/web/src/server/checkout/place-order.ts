import "server-only";
import { randomBytes } from "node:crypto";
import {
  createOrder,
  findReplayedOrder,
  quoteCart,
  type CreatedOrder,
  type CreateOrderInput,
  type InstallmentRequest,
} from "@masar/db";
import {
  DomainError,
  err,
  ok,
  type Buyer,
  type CouponCode,
  type PurchaseAgreement,
  type RequestLocale,
  type Result,
  type SignedContract,
} from "@masar/domain";
import { MAX_PENDING_ORDERS_PER_CUSTOMER } from "@/config/checkout";
import { readAuthenticatedCustomer, type AuthenticatedCustomer } from "../account/session";
import { getDb } from "../db";
import { MEMBER_PHONE, serviceGate } from "../services/service-order";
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
  /** العقد الموقّع حين كان منشورًا، وإلا null. */
  readonly contract: SignedContract | null;
  /** التقسيط المباشر وشروطه الموقّعة (القرار 220)، أو null للدفع كاملًا. */
  readonly installments: InstallmentRequest | null;
  readonly locale: RequestLocale;
  readonly idempotencyKey: string;
  /** مفتاح الطلب السابق الذي صُحّح توقيعه، إن رُفضت إعادته. */
  readonly correctsKey: string | undefined;
  readonly quotedTotalMinor: number;
}

/** رمز صفحة الطلب: base64url بلا حشو، 43 محرفًا. */
export function newPublicToken(): string {
  return randomBytes(PUBLIC_TOKEN_BYTES).toString("base64url");
}

interface CreateAs {
  readonly verifiedCustomerId?: string | undefined;
  /** مرّت من بوابة الخدمات (القرار 181)؛ غيرها اشتراك وحده كما كان. */
  readonly service?: boolean;
}

function createInput(input: PlaceOrderInput, as: CreateAs = {}): CreateOrderInput {
  const { verifiedCustomerId, service = false } = as;
  return {
    ...(verifiedCustomerId === undefined ? {} : { verifiedCustomerId }),
    planSlug: input.slug,
    addonSlugs: input.addonSlugs,
    couponCode: input.couponCode,
    buyer: input.buyer,
    customerEmail: input.customerEmail,
    ...(input.agreement === null ? {} : { agreement: input.agreement }),
    ...(input.contract === null ? {} : { contract: input.contract }),
    ...(input.installments === null ? {} : { installments: input.installments }),
    locale: input.locale,
    idempotencyKey: input.idempotencyKey,
    ...(input.correctsKey === undefined ? {} : { correctsKey: input.correctsKey }),
    publicToken: newPublicToken(),
    quotedTotalMinor: input.quotedTotalMinor,
    ...(service ? { allowService: true } : { membershipOnly: true }),
    maxPendingOrders: MAX_PENDING_ORDERS_PER_CUSTOMER,
    now: new Date(),
  };
}

/**
 * هل رُفض السعر لأن المعروض سعر أعضاء صاحب الجلسة والجوال المكتوب لغيره؟ يُقال ذلك على حقل الجوال بدل
 * «تغيّر السعر» الذي يعود كلما أُعيد فتح الصفحة.
 */
async function isOthersMemberPrice(
  input: PlaceOrderInput,
  auth: AuthenticatedCustomer | null,
): Promise<boolean> {
  if (auth === null || auth.phoneE164 === input.buyer.mobile) {
    return false;
  }
  const { slug: planSlug, addonSlugs, couponCode, quotedTotalMinor } = input;
  const request = { planSlug, addonSlugs, couponCode, allowService: true };
  const forMember = { ...request, verifiedCustomerId: auth.customerId };
  const quote = await quoteCart(getDb(), forMember, new Date());
  return (
    quote.ok && quote.value.memberPriceApplied && quote.value.total.amountMinor === quotedTotalMinor
  );
}

const PRICE_CHANGED = "cart.price_changed";

/**
 * ينشئ الطلب المعلّق. أخطاء العمل تُرجَع نتيجة ليعرضها النموذج؛ عطل القاعدة يُسجَّل منقّحًا
 * (بلا جوال) ويُرمى خطأً عامًا. الضغطتان بالمفتاح نفسه ترجعان الطلب نفسه برمزه الأول.
 */
export function placeOrder(input: PlaceOrderInput): Promise<Result<CreatedOrder, DomainError>> {
  return guardCheckout("checkout.place_order_failed", async () => {
    // الجلسة وحدها تثبت صاحب الجوال: بها يُرفض بيع التذكرة لصاحب اشتراك حي (القرار 174)
    // وبها وحدها يُعطى سعر الأعضاء على الخدمة (القرار 181)
    const auth = await readAuthenticatedCustomer();
    const gate = await serviceGate(input.slug);
    if (gate.kind === "refused") {
      // موعد امتلأ بين الضغطتين لا يحجب طلبًا أنشأته الأولى
      const placed = await findReplayedOrder(getDb(), createInput(input));
      return placed === null ? err(gate.error) : ok(placed);
    }
    const as = { verifiedCustomerId: auth?.customerId, service: gate.kind === "open" };
    const created = await createOrder(getDb(), createInput(input, as));
    const repriced = as.service && !created.ok && created.error.reason === PRICE_CHANGED;
    return repriced && (await isOthersMemberPrice(input, auth))
      ? err(new DomainError("validation", MEMBER_PHONE, { field: "mobile" }))
      : created;
  });
}

/**
 * الطلب الذي أنشأه هذا النموذج نفسه من قبل (المفتاح والبيانات نفسها)، أو null. قراءة فقط: لمن أعاد
 * إرسال نموذج طلبه قائم وموافقته المعروضة لم تعد تطابق المنشور؛ يعود إلى طلبه وموافقته كما خُتمت.
 * توقيع مكتوب غير المحفوظ يعيد الطلب المدفوع أو الجاري دفعه وحده؛ غيره يصححه صاحبه.
 */
export function findPlacedOrder(
  input: PlaceOrderInput,
  typedSignature: string | undefined,
): Promise<CreatedOrder | null> {
  return guardCheckout("checkout.place_order_failed", () =>
    findReplayedOrder(getDb(), createInput(input), typedSignature),
  );
}
