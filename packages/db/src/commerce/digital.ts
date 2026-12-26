import { DomainError, type OrderItemDraft } from "@masar/domain";
import { linkPaidRenewal, lockRenewalAccount } from "./digital-renewal";
import { abort, type Tx } from "./transaction";

export interface DigitalCheckout {
  readonly versionId: string;
  readonly termsVersion: string;
  readonly email: string;
  /** حساب المشترك الذي اشترى بجلسة أثبتت بريده: تُضاف المدة إليه عند الدفع (القرار 180). */
  readonly accountOrderId?: string | null;
}

export async function attachDigitalEnrollment(
  tx: Tx,
  orderId: string,
  item: OrderItemDraft | undefined,
  checkout: DigitalCheckout | undefined,
  now: Date,
): Promise<void> {
  if (item?.kind !== "digital_program") {
    if (checkout !== undefined) abort(new DomainError("not_found", "cart.product_unavailable"));
    return;
  }
  const offer = await tx.digitalOffer.findUnique({
    where: { versionId: item.versionId },
    select: { approvedAt: true, termsVersion: true },
  });
  if (
    checkout === undefined ||
    offer === null ||
    offer.approvedAt > now ||
    checkout.versionId !== item.versionId ||
    checkout.termsVersion !== offer.termsVersion
  ) {
    abort(new DomainError("conflict", "cart.digital_offer_changed"));
  }
  await tx.digitalEnrollment.create({
    data: { orderId, versionId: item.versionId, email: checkout.email, termsAcceptedAt: now },
  });
  await tx.digitalRenewal.create({
    data: { orderId, accountOrderId: checkout.accountOrderId ?? null },
  });
}

export async function grantDigitalEnrollment(tx: Tx, orderId: string, now: Date): Promise<boolean> {
  const accountId = await lockRenewalAccount(tx, orderId);
  const affected = await tx.$executeRaw`
    UPDATE digital_enrollments e SET granted_at = ${now},
      expires_at = ${now}::timestamptz + o.access_days * interval '24 hours'
    FROM digital_offers o
    WHERE e.order_id = ${orderId}::uuid AND o.version_id = e.version_id
      AND e.granted_at IS NULL`;
  if (affected === 0) return false;
  await tx.digitalDelivery.createMany({
    data: [
      { orderId, target: "nadaro" },
      { orderId, target: "daftra" },
      { orderId, target: "activation" },
    ],
  });
  if (accountId !== null) await linkPaidRenewal(tx, { orderId, accountId, now });
  return true;
}
