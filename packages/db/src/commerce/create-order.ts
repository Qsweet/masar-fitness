/**
 * إنشاء الطلب في معاملة واحدة بالترتيب الحرفي لقسم «createOrder» في التصميم.
 * الطبقة تجمع الحقائق تحت الأقفال وتستدعي `buildOrderDraft` وتكتب ناتجها؛ لا قرار عمل هنا.
 */
import { createHash } from "node:crypto";
import {
  DomainError,
  blockerError,
  buildOrderDraft,
  canonicalOrderRequest,
  checkoutBlockers,
  err,
  isStoredSignature,
  ok,
  replayDecision,
  type Buyer,
  type CommercePolicy,
  type CouponCode,
  type OrderFacts,
  type PurchaseAgreement,
  type RequestLocale,
  type Result,
  type SignedContract,
} from "@masar/domain";
import type { Db } from "../client";
import { attachServiceEntitlement } from "../services/entitlement-write";
import { attachDigitalEnrollment, type DigitalCheckout } from "./digital";
import { EXPIRE_BATCH_SIZE, expireAllDueOrders } from "./expire-orders";
import {
  cartVersionIds,
  loadBenefits,
  loadCartLines,
  withBenefits,
  type CatalogCart,
} from "./load-catalog";
import { countPendingOrders, loadStanding } from "./load-customer";
import {
  candidateIdList,
  loadCandidateIds,
  loadPromotionCandidates,
  toPromotionFacts,
} from "./load-promotions";
import {
  ensureCustomerLocked,
  lockIdempotencyKey,
  lockPromotions,
  lockVersionsForShare,
} from "./locks";
import { hasActiveMembership, loadMembershipStandings } from "./membership-read";
import { loadCommercePolicy } from "./policy";
import { IDEMPOTENCY_RETRY, mapCommerceDbError } from "./sql-errors";
import { abort, inTransaction, type Tx } from "./transaction";
import { insertOrderDraft } from "./write-order";

export interface CreateOrderInput {
  readonly planSlug: string;
  readonly addonSlugs: readonly string[];
  readonly couponCode: CouponCode | null;
  readonly buyer: Buyer;
  /** بريد مشتري النادي موحَّدًا بحروف صغيرة. بريد البرنامج الرقمي في `digital`. */
  readonly customerEmail?: string;
  readonly locale: RequestLocale;
  /** UUID يولّده النموذج عند العرض؛ الضغطتان بالمفتاح نفسه طلب واحد. */
  readonly idempotencyKey: string;
  /** 32 بايت عشوائي base64url يولّده المستدعي. */
  readonly publicToken: string;
  /** الإجمالي الذي رآه العميل؛ أي فرق ⇒ `cart.price_changed` بلا كتابة. */
  readonly quotedTotalMinor: number;
  readonly digital?: DigitalCheckout;
  /** الموافقة على الصفحتين القانونيتين (للنادي أو ليلا ستارت) حين كانت مطلوبة؛ غيابها يُحفظ NULL. خارج البصمة: الإعادة ترجع الطلب الأول. */
  readonly agreement?: PurchaseAgreement;
  /** العقد الموقّع حين كان منشورًا (القرار 183). خارج البصمة مثل الموافقة، لكن إعادةً باسم موقّع آخر تعارض لا إعادة: التوقيع المصحَّح يلزمه طلب جديد. */
  readonly contract?: SignedContract;
  readonly membershipOnly?: boolean;
  /** مسار الخدمات وحده يمرّره (القرار 173)؛ بدونه طلب الخدمة `cart.product_unavailable`. */
  readonly allowService?: boolean;
  /**
   * العميل الذي أثبت جواله بجلسة حسابه. التذكرة تُرفض لصاحب اشتراك حي حين يكون هو صاحب الطلب (القرار
   * 174)؛ وبلا جلسة لا يُفحص شيء، فالجوال المكتوب وحده لا يكشف هل لصاحبه اشتراك.
   */
  readonly verifiedCustomerId?: string;
  readonly maxPendingOrders: number;
  readonly now: Date;
}

export interface CreatedOrder {
  readonly orderId: string;
  readonly reference: string;
  readonly publicToken: string;
  readonly replayed: boolean;
}

/** ما يكفي للحكم على إعادة الإرسال، ومنه اسم الموقّع. */
export const STORED_ORDER_SELECT = {
  id: true,
  reference: true,
  publicToken: true,
  requestFingerprint: true,
  contract: { select: { signerName: true } },
} as const;

interface StoredOrder {
  readonly id: string;
  readonly reference: string;
  readonly publicToken: string;
  readonly requestFingerprint: string;
  readonly contract: { readonly signerName: string } | null;
}

/** طلب بلا بريد ولا برنامج رقمي يحتفظ بصيغته السابقة، فبصمات الطلبات القائمة لا تتغير. */
function fingerprintPayload(canonical: string, input: CreateOrderInput): string {
  const { customerEmail, digital } = input;
  if (digital !== undefined) {
    return JSON.stringify([canonical, digital.versionId, digital.termsVersion, digital.email]);
  }
  return customerEmail === undefined ? canonical : JSON.stringify([canonical, customerEmail]);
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

function findByKey(client: Tx, idempotencyKey: string): Promise<StoredOrder | null> {
  return client.order.findUnique({
    where: { idempotencyKey },
    select: STORED_ORDER_SELECT,
  });
}

/** المفتاح نفسه ببصمة مطابقة وتوقيع مطابق ⇒ الطلب نفسه، وغير ذلك ⇒ تعارض بلا كتابة. */
export function replayOrConflict(
  stored: StoredOrder,
  fingerprint: string,
  signature: string | undefined,
): Result<CreatedOrder, DomainError> {
  if (
    replayDecision(stored.requestFingerprint, fingerprint) === "conflict" ||
    !isStoredSignature(stored.contract?.signerName ?? null, signature)
  ) {
    return err(new DomainError("conflict", "order.idempotency_key_reused"));
  }
  return ok({
    orderId: stored.id,
    reference: stored.reference,
    publicToken: stored.publicToken,
    replayed: true,
  });
}

const LIVE_FOR_PASS: ReadonlySet<string> = new Set(["active", "frozen", "scheduled"]);

interface FactsContext {
  readonly input: CreateOrderInput;
  readonly cart: CatalogCart;
  readonly policy: CommercePolicy;
  readonly customerId: string;
}

/** محاولتا قفل: سباق ثالث على النسخ نفسها في المعاملة نفسها لا يُطارَد. */
const VERSION_LOCK_ATTEMPTS = 2;

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * الخطوة 5: قفل النسخ ثم إعادة قراءة السلة تحتها. القراءة الأولى سبقت القفل، فقد تكون نسخة أُغلقت أو
 * منتج أُخفي في معاملة كان القفل ينتظرها: المنتج الذي لم يعد يُباع ⇒ `cart.product_unavailable`،
 * والنسخة التي حلّت محلها تُقفل وتُسعَّر (فيرفض فحص الإجمالي المعروض بـ`cart.price_changed` وإجماليه
 * الجديد إن تغيّر السعر). لا يُختم طلب على نسخة لم تعد سارية.
 */
async function lockCurrentCart(tx: Tx, input: CreateOrderInput, cart: CatalogCart) {
  let current = cart;
  for (let attempt = 0; attempt < VERSION_LOCK_ATTEMPTS; attempt += 1) {
    const versionIds = cartVersionIds(current);
    await lockVersionsForShare(tx, versionIds);
    const fresh = await loadCartLines(tx, input);
    if (!fresh.ok) {
      abort(fresh.error);
    }
    if (sameIds(versionIds, cartVersionIds(fresh.value))) {
      return { cart: fresh.value, versionIds };
    }
    current = fresh.value;
  }
  abort(new DomainError("conflict", "cart.price_changed"));
}

/** الخطوات 5-8: النسخ ثم العروض تحت أقفالها، وإنهاء المستحق، ثم الاستخدام والمكانة والمعلّق. */
async function gatherFacts(tx: Tx, context: FactsContext): Promise<OrderFacts> {
  const { input, policy, customerId } = context;
  const { cart, versionIds } = await lockCurrentCart(tx, input, context.cart);
  const lines = withBenefits(cart, await loadBenefits(tx, versionIds));
  const productIds = [cart.primary, ...cart.addons].map((line) => line.productId);
  const ids = await loadCandidateIds(tx, cart.clubId, productIds, input.couponCode, input.now);
  const promotionIds = candidateIdList(ids);
  await lockPromotions(tx, promotionIds);
  const scope = { now: input.now, limit: EXPIRE_BATCH_SIZE, customerId, promotionIds };
  await expireAllDueOrders(tx, scope);
  const candidates = await loadPromotionCandidates(tx, promotionIds, customerId);
  return {
    ...lines,
    attachableAddonProductIds: cart.attachableAddonProductIds,
    policy,
    ...toPromotionFacts(ids, input.couponCode, candidates),
    customer: {
      standing: await loadStanding(tx, customerId),
      pendingOrders: await countPendingOrders(tx, customerId, input.now),
      // تحت قفل العميل، ولصاحب الجلسة وحده: الجوال المكتوب لا يثبت عضوية (القرار 181)
      activeMember:
        input.verifiedCustomerId === customerId &&
        (await hasActiveMembership(tx, customerId, input.now)),
    },
    maxPendingOrders: input.maxPendingOrders,
    buyer: input.buyer,
    locale: input.locale,
    now: input.now,
  };
}

/**
 * تذكرة اليوم أو الأسبوع لا تُباع لصاحب اشتراك حي (ساري أو مجمَّد أو مجدول): تحت قفل صف العميل، ولمن أثبت
 * جواله فقط. من تخطّى هذا (بلا جلسة، أو سبق دفعه) لا يخسر شيئًا: `decideMembershipStart` تُبقي تذكرته
 * مجدولة ولا تُغلق اشتراكه.
 */
async function refusePassForMember(
  tx: Tx,
  input: CreateOrderInput,
  cart: CatalogCart,
  customerId: string,
): Promise<void> {
  if (cart.primary.paidDays === null || input.verifiedCustomerId !== customerId) {
    return;
  }
  const standings = await loadMembershipStandings(tx, customerId, input.now);
  const live = standings.some(({ standing }) => LIVE_FOR_PASS.has(standing.status));
  if (live) {
    abort(new DomainError("conflict", "pass.live_membership"));
  }
}

/** الخطوات 3-4: الكتالوج وسياسة النادي، ثم صف العميل مقفلًا. */
async function loadCartAndCustomer(tx: Tx, input: CreateOrderInput): Promise<FactsContext> {
  const cart = await loadCartLines(tx, input);
  if (!cart.ok) {
    abort(cart.error);
  }
  if (input.membershipOnly && cart.value.primary.kind !== "membership") {
    abort(new DomainError("not_found", "cart.product_unavailable"));
  }
  const policy = await loadCommercePolicy(tx, cart.value.clubId);
  const blockers = checkoutBlockers(policy, cart.value.primary.kind);
  if (blockers.length > 0) {
    abort(blockerError(blockers));
  }
  const customerId = await ensureCustomerLocked(tx, cart.value.clubId, input.buyer.mobile);
  await refusePassForMember(tx, input, cart.value, customerId);
  return { input, cart: cart.value, policy, customerId };
}

async function createInTransaction(
  tx: Tx,
  input: CreateOrderInput,
  fingerprint: string,
): Promise<Result<CreatedOrder, DomainError>> {
  await lockIdempotencyKey(tx, input.idempotencyKey);
  const stored = await findByKey(tx, input.idempotencyKey);
  if (stored !== null) {
    return replayOrConflict(stored, fingerprint, input.contract?.signerName);
  }
  const context = await loadCartAndCustomer(tx, input);
  const draft = buildOrderDraft(await gatherFacts(tx, context));
  if (!draft.ok) {
    abort(draft.error);
  }
  const totalMinor = draft.value.total.amountMinor;
  if (totalMinor !== input.quotedTotalMinor) {
    abort(new DomainError("conflict", "cart.price_changed", { cause: { totalMinor } }));
  }
  const written = await insertOrderDraft(tx, draft.value, {
    clubId: context.cart.clubId,
    customerId: context.customerId,
    customerEmail: input.customerEmail ?? null,
    agreement: input.agreement ?? null,
    contract: input.contract ?? null,
    idempotencyKey: input.idempotencyKey,
    fingerprint,
    publicToken: input.publicToken,
  });
  await attachDigitalEnrollment(
    tx,
    written.orderId,
    draft.value.items[0],
    input.digital,
    input.now,
  );
  await attachServiceEntitlement(tx, {
    orderId: written.orderId,
    clubId: context.cart.clubId,
    customerId: context.customerId,
    item: draft.value.items[0],
    now: input.now,
  });
  return ok({ ...written, publicToken: input.publicToken, replayed: false });
}

/** القفل الاستشاري يمنع السباق على المفتاح؛ إن تخطّاه شيء فالقيد الفريد يرفض، فيُعاد مسار القراءة. */
async function rereadAfterKeyRace(
  db: Db,
  input: CreateOrderInput,
  fingerprint: string,
  cause: unknown,
): Promise<Result<CreatedOrder, DomainError>> {
  const stored = await findByKey(db, input.idempotencyKey);
  if (stored === null) {
    throw new DomainError("invariant", "order.idempotency_key_missing", { cause });
  }
  return replayOrConflict(stored, fingerprint, input.contract?.signerName);
}

/**
 * ينشئ طلبًا معلّقًا من سلة وكوبون ومشترٍ. خطأ العمل يتراجع عن كل شيء (ومنه صف العميل الجديد).
 * النتيجة `replayed` تعني أن المفتاح نفسه أنشأ الطلب من قبل بالبيانات نفسها.
 */
export async function createOrder(
  db: Db,
  input: CreateOrderInput,
): Promise<Result<CreatedOrder, DomainError>> {
  const fingerprint = orderFingerprint(input);
  try {
    return await inTransaction(db, (tx) => createInTransaction(tx, input, fingerprint));
  } catch (error) {
    const mapped = mapCommerceDbError(error);
    if (mapped?.reason === IDEMPOTENCY_RETRY) {
      return rereadAfterKeyRace(db, input, fingerprint, error);
    }
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}
