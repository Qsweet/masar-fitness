/**
 * إنشاء الطلب في معاملة واحدة بالترتيب الحرفي لقسم «createOrder» في التصميم.
 * الطبقة تجمع الحقائق تحت الأقفال وتستدعي `buildOrderDraft` وتكتب ناتجها؛ لا قرار عمل هنا.
 */
import {
  DomainError,
  blockerError,
  buildOrderDraft,
  checkoutBlockers,
  err,
  ok,
  type CommercePolicy,
  type OrderDraft,
  type OrderFacts,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { attachServiceEntitlement } from "../services/entitlement-write";
import { agreedOffer, insertInstallmentPlan } from "../installments/write-plan";
import type { CreateOrderInput } from "./create-order-input";
import { attachDigitalEnrollment } from "./digital";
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
import { earnsMemberPrice } from "./club-member";
import { loadMembershipStandings } from "./membership-read";
import { orderFingerprint } from "./order-fingerprint";
import { loadCommercePolicy } from "./policy";
import { keptInsteadOfCorrection, replayStored } from "./replay-order";
import { IDEMPOTENCY_RETRY, mapCommerceDbError } from "./sql-errors";
import { abort, inTransaction, type Tx } from "./transaction";
import { insertOrderDraft, type WrittenOrder } from "./write-order";

export type { CreateOrderInput };

export interface CreatedOrder {
  readonly orderId: string;
  readonly reference: string;
  readonly publicToken: string;
  readonly replayed: boolean;
  /** أُعيد الطلب القائم بدل طلب جديد بتوقيع آخر: مدفوع أو له محاولة دفع حيّة. لا يُبدأ له دفع من هنا. */
  readonly firstSignatureKept?: true;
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
        (await earnsMemberPrice(tx, customerId, input.now)),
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

/** الطلب ومعه خطة تقسيطه إن اختارها (القرار 220). */
async function writeDraft(
  tx: Tx,
  { input, cart, customerId }: FactsContext,
  draft: OrderDraft,
  fingerprint: string,
): Promise<WrittenOrder> {
  const owner = { clubId: cart.clubId, customerId };
  const request = input.installments;
  const { verifiedCustomerId, now } = input;
  const offer =
    request === undefined
      ? null
      : await agreedOffer(tx, request, draft, { ...owner, verifiedCustomerId });
  const written = await insertOrderDraft(tx, draft, {
    ...owner,
    customerEmail: input.customerEmail ?? null,
    agreement: input.agreement ?? null,
    contract: input.contract ?? null,
    idempotencyKey: input.idempotencyKey,
    fingerprint,
    publicToken: input.publicToken,
    firstPaymentMinor: offer?.firstPaymentMinor ?? null,
  });
  if (request !== undefined && offer !== null) {
    const { orderId } = written;
    await insertInstallmentPlan(tx, { orderId, ...owner, offer, request, now });
  }
  return written;
}

async function createInTransaction(
  tx: Tx,
  input: CreateOrderInput,
  fingerprint: string,
): Promise<Result<CreatedOrder, DomainError>> {
  await lockIdempotencyKey(tx, input.idempotencyKey);
  const replay = { fingerprint, signature: input.contract?.signerName };
  const earlier =
    (await replayStored(tx, input.idempotencyKey, replay)) ??
    (await keptInsteadOfCorrection(tx, input.correctsKey, replay));
  if (earlier !== null) {
    return earlier;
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
  const written = await writeDraft(tx, context, draft.value, fingerprint);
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
  const request = { fingerprint, signature: input.contract?.signerName };
  return inTransaction(db, async (tx) => {
    const stored = await replayStored(tx, input.idempotencyKey, request);
    if (stored === null) {
      throw new DomainError("invariant", "order.idempotency_key_missing", { cause });
    }
    return stored;
  });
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
