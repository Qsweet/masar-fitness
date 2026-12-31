/** خطة تقسيط الطلب: قرارها وكتابتها مع الطلب، وبدؤها مع تأكيد دفعته الأولى، وإغلاقها مع استرداده (القرار 220). */
import {
  addDays,
  DomainError,
  formatPlainDate,
  installmentOffer,
  installmentOfferKey,
  installmentTerm,
  plainDateInZone,
  type ContractDocument,
  type BuyerName,
  type InstallmentFrequency,
  type InstallmentOffer,
  type OrderDraft,
} from "@masar/domain";
import { writeAudit } from "../commerce/audit";
import { abort, type Tx } from "../commerce/transaction";
import { BLOCKING_PLANS, hasBlockingPlan } from "./plan-guard";
import { getInstallmentSettings } from "./settings";

/** ما يصل من نموذج الشراء حين يختار العميل التقسيط. */
export interface InstallmentRequest {
  readonly frequency: InstallmentFrequency;
  /** `installmentOfferKey` للعرض الذي رآه؛ أي فرق ⇒ `installments.terms_changed` بلا كتابة. */
  readonly offerKey: string;
  /** نص شروط التقسيط كما عُرض، واسم من وافق عليه. */
  readonly terms: ContractDocument;
  readonly signerName: BuyerName;
}

export interface PlanContext {
  readonly clubId: string;
  readonly customerId: string;
  /** صاحب الجلسة: روابط الأقساط تصل جواله، فلا خطة لجوال مكتوب لم يثبت. */
  readonly verifiedCustomerId: string | undefined;
}

function refuse(reason: string): never {
  return abort(new DomainError("conflict", reason));
}

/** باقة النادي 6 أشهر أو سنة وحدها، بلا إضافة ولا كوبون. العروض التلقائية داخلة في السعر. */
function planTerm(draft: OrderDraft) {
  const [item, ...rest] = draft.items;
  const plain =
    item?.kind === "membership" &&
    rest.length === 0 &&
    draft.discounts.every((discount) => discount.code === null);
  return plain ? installmentTerm(item.paidMonths) : null;
}

/** العرض الذي يُختم مع الطلب، أو تراجع بسببه. العميل مقفول منذ `loadCartAndCustomer`. */
export async function agreedOffer(
  tx: Tx,
  request: InstallmentRequest,
  draft: OrderDraft,
  context: PlanContext,
): Promise<InstallmentOffer> {
  const { enabled, settings } = await getInstallmentSettings(tx, context.clubId);
  if (!enabled) {
    return refuse("installments.closed");
  }
  if (context.verifiedCustomerId !== context.customerId) {
    return refuse("installments.sign_in_required");
  }
  const term = planTerm(draft);
  const offer =
    term === null
      ? null
      : installmentOffer(settings, {
          totalMinor: draft.total.amountMinor,
          term,
          frequency: request.frequency,
        });
  if (offer === null) {
    return refuse("installments.not_available");
  }
  if (installmentOfferKey(offer) !== request.offerKey) {
    return refuse("installments.terms_changed");
  }
  if (await hasBlockingPlan(tx, context.customerId)) {
    return refuse("installments.open_plan");
  }
  return offer;
}

export interface NewPlan {
  readonly orderId: string;
  readonly clubId: string;
  readonly customerId: string;
  readonly offer: InstallmentOffer;
  readonly request: InstallmentRequest;
  readonly now: Date;
}

export async function insertInstallmentPlan(tx: Tx, plan: NewPlan): Promise<void> {
  const { orderId, clubId, customerId, offer, request, now } = plan;
  const { version, content } = request.terms;
  await tx.contractText.createMany({
    data: [{ version, content, createdAt: now }],
    skipDuplicates: true,
  });
  await tx.installmentPlan.create({
    data: {
      orderId,
      clubId,
      customerId,
      frequency: offer.frequency,
      graceDays: offer.graceDays,
      freezeDays: offer.freezeDays,
      termsVersion: version,
      signerName: request.signerName,
      agreedAt: now,
    },
  });
  await tx.installment.createMany({
    data: offer.installments.map(({ sequence, amountMinor, dueAfterDays }) => ({
      orderId,
      sequence,
      amountMinor,
      dueAfterDays,
    })),
  });
}

interface PaidOrderRef {
  readonly id: string;
  readonly club_id: string;
  readonly customer_id: string;
}

/** دفعة متأخرة فعّلت خطة ثانية لعميل له خطة: المال وصل فيُسجَّل، ويبقى أثر يراجعه المدير. */
async function flagSecondPlan(tx: Tx, order: PaidOrderRef, now: Date): Promise<void> {
  const other = await tx.installmentPlan.findFirst({
    where: {
      customerId: order.customer_id,
      status: { in: [...BLOCKING_PLANS] },
      orderId: { not: order.id },
    },
    select: { orderId: true },
  });
  if (other === null) {
    return;
  }
  await writeAudit(tx, {
    clubId: order.club_id,
    entityType: "order",
    entityId: order.id,
    action: "installment_second_plan",
    fromState: null,
    toState: null,
    actor: "system",
    data: { otherOrderId: other.orderId },
    at: now,
  });
}

/** تأكدت الدفعة الأولى: تبدأ الخطة وتُكتب المواعيد من يوم الدفع بتوقيت النادي. لا أثر لطلب بلا خطة. */
export async function activateInstallmentPlan(
  tx: Tx,
  order: PaidOrderRef,
  now: Date,
): Promise<void> {
  const { count } = await tx.installmentPlan.updateMany({
    where: { orderId: order.id, status: "pending" },
    data: { status: "active", activatedAt: now },
  });
  if (count === 0) {
    return;
  }
  await flagSecondPlan(tx, order, now);
  const club = await tx.club.findUniqueOrThrow({
    where: { id: order.club_id },
    select: { timezone: true },
  });
  const paidOn = plainDateInZone(now, club.timezone);
  const rows = await tx.installment.findMany({
    where: { orderId: order.id },
    orderBy: { sequence: "asc" },
    select: { sequence: true, dueAfterDays: true },
  });
  for (const { sequence, dueAfterDays } of rows) {
    const dueOn = formatPlainDate(addDays(paidOn, dueAfterDays));
    await tx.$executeRaw`
      UPDATE installments SET due_on = ${dueOn}::date
      WHERE order_id = ${order.id}::uuid AND sequence = ${sequence}`;
  }
  await writeAudit(tx, {
    clubId: order.club_id,
    entityType: "order",
    entityId: order.id,
    action: "installment_plan_activated",
    fromState: "pending",
    toState: "active",
    actor: "system",
    data: { installments: rows.length },
    at: now,
  });
}

/** استُرد الطلب كاملًا: لا يُطالَب العميل بقسط بعده. */
export async function cancelRefundedPlan(tx: Tx, orderId: string, now: Date): Promise<void> {
  const open = await tx.installmentPlan.updateManyAndReturn({
    where: { orderId, status: { in: ["active", "suspended"] } },
    data: { status: "cancelled", endedAt: now },
    select: { clubId: true },
  });
  for (const { clubId } of open) {
    await writeAudit(tx, {
      ...{ clubId, entityType: "order", entityId: orderId, action: "installment_plan_refunded" },
      ...{ fromState: null, toState: null, actor: "system", data: {}, at: now },
    });
  }
}
