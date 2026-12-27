/**
 * حق الخدمة داخل معاملات البيع (القرار 173): يُنشأ مع الطلب معلّقًا، ويُفعَّل مرة واحدة في `settleInTransaction`،
 * ويُغلق مع إنهاء الطلب المعلّق أو إلغائه. لا يكتب في `memberships` ولا يقرؤها: الخدمة لا تنشئ اشتراكًا ولا
 * تمدّده ولا تجدّده، والقاعدة ترفض العكس (`memberships_item_kind_membership`).
 */
import {
  DomainError,
  serviceValidUntil,
  type EntitlementCloseReason,
  type OrderItemDraft,
} from "@masar/domain";
import { writeAudit } from "../commerce/audit";
import { abort, type Tx } from "../commerce/transaction";

export interface AttachEntitlementInput {
  readonly orderId: string;
  readonly clubId: string;
  readonly customerId: string;
  /** السطر الأساسي للطلب. */
  readonly item: OrderItemDraft | undefined;
  readonly now: Date;
}

/**
 * يختم لقطة الباقة على الطلب. طلب غير الخدمة لا يُكتب له شيء. الباقة تُقرأ بعد قفل النسخة في `createOrder`،
 * والباقة نفسها للإدراج فقط، فما يُختم هو ما عُرض.
 */
export async function attachServiceEntitlement(
  tx: Tx,
  input: AttachEntitlementInput,
): Promise<void> {
  const { item } = input;
  if (item?.kind !== "service") {
    return;
  }
  const offer = await tx.serviceOffer.findUnique({ where: { versionId: item.versionId } });
  const line = await tx.orderItem.findFirst({
    where: { orderId: input.orderId, position: 0, productVersionId: item.versionId },
    select: { id: true },
  });
  if (offer === null || line === null) {
    abort(new DomainError("not_found", "cart.product_unavailable"));
  }
  await tx.serviceEntitlement.create({
    data: {
      clubId: input.clubId,
      customerId: input.customerId,
      orderId: input.orderId,
      orderItemId: line.id,
      versionId: offer.versionId,
      category: offer.category,
      sessionsTotal: offer.sessions,
      sessionsFree: offer.freeSessions,
      daysPerWeek: offer.daysPerWeek,
      validityDays: offer.validityDays,
      sessionMinutes: offer.sessionMinutes,
      private: offer.private,
      createdAt: input.now,
      updatedAt: input.now,
    },
  });
}

interface PaidOrderRef {
  readonly id: string;
  readonly club_id: string;
}

/**
 * التفعيل عند الدفع المتحقق منه: الصلاحية من وقت الدفع. مشروط بـ`pending`، فالنداء الثاني لا يمسّ صفًا؛
 * والمحفّز يرفض أي تفعيل ثانٍ أو صلاحية لا تطابق وقت الدفع. يرجع هل فُعّل الآن.
 */
export async function activateServiceEntitlement(
  tx: Tx,
  order: PaidOrderRef,
  paidAt: Date,
): Promise<boolean> {
  const pending = await tx.serviceEntitlement.findUnique({
    where: { orderId: order.id },
    select: { id: true, status: true, validityDays: true, category: true },
  });
  if (pending?.status !== "pending") {
    return false;
  }
  const validUntil = serviceValidUntil(paidAt, pending.validityDays);
  const { count } = await tx.serviceEntitlement.updateMany({
    where: { id: pending.id, status: "pending" },
    data: { status: "active", orderPaidAt: paidAt, validUntil, updatedAt: paidAt },
  });
  if (count !== 1) {
    throw new DomainError("invariant", "service_entitlement.not_activated");
  }
  await writeAudit(tx, {
    clubId: order.club_id,
    entityType: "order",
    entityId: order.id,
    action: "service_entitlement_activated",
    fromState: "pending",
    toState: "active",
    actor: "system",
    data: { entitlementId: pending.id, validUntil: validUntil.toISOString() },
    at: paidAt,
  });
  return true;
}

/**
 * يغلق الحقوق المعلّقة لطلبات أُنهيت أو أُلغيت في هذه المعاملة. الحق المعلّق لا حجز عليه (المحفّز)، فلا
 * موعد يُحرَّر. يُشترط أن الطلب صار فعلًا منتهيًا أو ملغى: ما تخطّاه الإنهاء لا يُغلق حقه.
 */
export async function closePendingEntitlements(
  tx: Tx,
  orderIds: readonly string[],
  reason: Extract<EntitlementCloseReason, "order_expired" | "order_cancelled">,
  now: Date,
): Promise<number> {
  return tx.$executeRaw`
    UPDATE service_entitlements e
    SET status = 'closed', closed_at = ${now}, closed_reason = ${reason}, updated_at = ${now}
    FROM orders o
    WHERE e.order_id = ANY(${[...orderIds]}::uuid[]) AND e.status = 'pending'
      AND o.id = e.order_id AND o.status::text IN ('expired', 'cancelled')`;
}
