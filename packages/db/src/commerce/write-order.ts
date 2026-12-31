/** كتابة مسودة الطلب حرفيًا: الرأس، ثم السطور، ثم الخصومات، ثم التدقيق. لا حساب هنا. */
import type {
  AppliedDiscount,
  OrderDraft,
  OrderItemDraft,
  PurchaseAgreement,
  SignedContract,
} from "@masar/domain";
import type { Prisma } from "../generated/prisma/client";
import { writeAudit } from "./audit";
import { insertOrderContract } from "./contract";
import type { Tx } from "./transaction";

export interface OrderIds {
  readonly clubId: string;
  readonly customerId: string;
  readonly customerEmail: string | null;
  /** null حين لم تكن الموافقة مطلوبة: لا تُختلق موافقة. */
  readonly agreement: PurchaseAgreement | null;
  /** null حين لم يكن العقد منشورًا: لا يُختلق توقيع. */
  readonly contract: SignedContract | null;
  readonly idempotencyKey: string;
  readonly fingerprint: string;
  readonly publicToken: string;
  /** ما يُدفع الآن من طلب مقسَّط (القرار 220)، وnull لطلب يُدفع كاملًا. */
  readonly firstPaymentMinor: number | null;
}

export interface WrittenOrder {
  readonly orderId: string;
  readonly reference: string;
}

function itemRow(
  orderId: string,
  vatRate: number,
  item: OrderItemDraft,
): Prisma.OrderItemCreateManyInput {
  return {
    orderId,
    position: item.position,
    kind: item.kind,
    productId: item.productId,
    productVersionId: item.versionId,
    productSlug: item.slug,
    nameAr: item.name.ar,
    nameEn: item.name.en,
    summaryAr: item.summary.ar,
    summaryEn: item.summary.en,
    benefits: item.benefits.map((benefit) => ({ ar: benefit.ar, en: benefit.en })),
    durationMonths: item.paidMonths,
    durationDays: item.paidDays,
    bonusMonths: item.bonusMonths,
    membershipStartRule: item.membershipStartRule,
    currency: item.listPrice.currency,
    vatRateBps: vatRate,
    listPriceMinor: item.listPrice.amountMinor,
    discountMinor: item.discount.amountMinor,
    totalMinor: item.total.amountMinor,
    vatMinor: item.vat.amountMinor,
  };
}

function discountRow(
  orderId: string,
  customerId: string,
  createdAt: Date,
  discount: AppliedDiscount,
): Prisma.OrderDiscountCreateManyInput {
  const rule = discount.discountRule;
  return {
    orderId,
    customerId,
    promotionId: discount.promotionId,
    source: discount.source,
    code: discount.code,
    nameAr: discount.name.ar,
    nameEn: discount.name.en,
    discountKind: rule.kind,
    percentBps: rule.kind === "percentage" ? rule.rate : null,
    fixedAmountMinor: rule.kind === "fixed_amount" ? rule.amount.amountMinor : null,
    sequence: discount.sequence,
    amountMinor: discount.amount.amountMinor,
    createdAt,
  };
}

/** أعمدة الموافقة الثلاثة معًا: وقتها وقت إنشاء الطلب بساعة الخادم، أو كلها NULL. */
function agreementColumns(agreement: PurchaseAgreement | null, acceptedAt: Date) {
  if (agreement === null) {
    return { termsAcceptedAt: null, termsVersion: null, returnsVersion: null };
  }
  return {
    termsAcceptedAt: acceptedAt,
    termsVersion: agreement.termsVersion,
    returnsVersion: agreement.returnsVersion,
  };
}

function headRow(draft: OrderDraft, ids: OrderIds): Prisma.OrderUncheckedCreateInput {
  return {
    clubId: ids.clubId,
    publicToken: ids.publicToken,
    idempotencyKey: ids.idempotencyKey,
    requestFingerprint: ids.fingerprint,
    customerId: ids.customerId,
    customerName: draft.buyer.name,
    customerPhoneE164: draft.buyer.mobile,
    customerEmail: ids.customerEmail,
    locale: draft.locale,
    currency: draft.currency,
    vatRateBps: draft.vatRate,
    subtotalMinor: draft.subtotal.amountMinor,
    discountMinor: draft.discount.amountMinor,
    totalMinor: draft.total.amountMinor,
    firstPaymentMinor: ids.firstPaymentMinor,
    vatMinor: draft.vat.amountMinor,
    createdAt: draft.createdAt,
    expiresAt: draft.expiresAt,
    ...agreementColumns(ids.agreement, draft.createdAt),
  };
}

/** يكتب الطلب كما قررته `buildOrderDraft`. T3 يتحقق من المجاميع عند COMMIT. */
export async function insertOrderDraft(
  tx: Tx,
  draft: OrderDraft,
  ids: OrderIds,
): Promise<WrittenOrder> {
  const order = await tx.order.create({
    data: headRow(draft, ids),
    select: { id: true, reference: true },
  });
  await tx.orderItem.createMany({
    data: draft.items.map((item) => itemRow(order.id, draft.vatRate, item)),
  });
  if (draft.discounts.length > 0) {
    await tx.orderDiscount.createMany({
      data: draft.discounts.map((discount) =>
        discountRow(order.id, ids.customerId, draft.createdAt, discount),
      ),
    });
  }
  if (ids.contract !== null) {
    await insertOrderContract(tx, order.id, ids.contract, draft.createdAt);
  }
  await writeAudit(tx, {
    clubId: ids.clubId,
    entityType: "order",
    entityId: order.id,
    action: "order_created",
    fromState: null,
    toState: "pending_payment",
    actor: "customer",
    data: {
      reference: order.reference,
      totalMinor: draft.total.amountMinor,
      currency: draft.currency,
      couponOutcome: draft.couponOutcome.kind,
    },
    at: draft.createdAt,
  });
  return { orderId: order.id, reference: order.reference };
}
