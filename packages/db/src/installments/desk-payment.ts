/** قسط استلمه الموظف بحوالة أو في النادي (القرار 220، الدفعة 4): سجله، ثم السداد بالمسار الوحيد نفسه. */
import { randomUUID } from "node:crypto";
import {
  DomainError,
  err,
  formatPlainDate,
  MANUAL_PAYMENT_PROVIDER,
  manualReferenceKey,
  type ManualPaymentDetails,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { mapOrdersAdminDbError } from "../orders-admin/sql-errors";
import { findManualReferenceUse, lockManualReference } from "../orders-admin/manual-payment";
import { staffActor } from "../staff/audit";
import { openPlan } from "./desk-actions";
import { payInstallmentInTransaction, type PaidInstallment } from "./pay-installment";
import { nextUnpaidInstallment } from "./plan-guard";

export interface RecordInstallmentPaymentInput {
  readonly orderId: string;
  readonly clubId: string;
  /** القسط الذي راجعه الموظف: إن سُدد قبل التأكيد فلا يُسجَّل المال على الذي بعده. */
  readonly sequence: number;
  readonly details: Pick<ManualPaymentDetails, "method" | "externalReference" | "receivedOn">;
  readonly staffId: string;
  readonly now: Date;
}

async function record(
  tx: Tx,
  input: RecordInstallmentPaymentInput,
): Promise<Result<PaidInstallment, DomainError>> {
  const { orderId, clubId, sequence, details, staffId, now } = input;
  await lockManualReference(tx, clubId, details.externalReference);
  const plan = await openPlan(tx, input);
  if (!plan.ok) return plan;
  const next = await nextUnpaidInstallment(tx, orderId);
  if (next?.sequence !== sequence) {
    return err(new DomainError("conflict", "installments.not_next"));
  }
  const { method, externalReference } = details;
  if ((await findManualReferenceUse(tx, clubId, externalReference)) !== undefined) {
    const field = "externalReference";
    return err(new DomainError("conflict", "manual_payment.reference_used", { field }));
  }
  const id = randomUUID();
  await tx.installmentManualPayment.create({
    data: {
      ...{ id, clubId, orderId, sequence, method, externalReference },
      referenceKey: manualReferenceKey(externalReference),
      receivedOn: new Date(`${formatPlainDate(details.receivedOn)}T00:00:00.000Z`),
      recordedBy: staffId,
      createdAt: now,
    },
  });
  const paid = await payInstallmentInTransaction(tx, {
    ...{ orderId, sequence, now, actor: staffActor(staffId) },
    payment: {
      provider: MANUAL_PAYMENT_PROVIDER,
      providerPaymentId: id,
      amountMinor: next.amountMinor,
      currency: plan.value.currency,
    },
  });
  // السداد رُفض: لا سجل بلا سداد
  return paid.ok ? paid : abort(paid.error);
}

/** يسجّل أقدم قسط غير مسدد مدفوعًا بيد الموظف. المبلغ قيمة القسط كما وافق عليها العميل. */
export async function recordInstallmentPayment(
  db: Db,
  input: RecordInstallmentPaymentInput,
): Promise<Result<PaidInstallment, DomainError>> {
  try {
    return await inTransaction(db, (tx) => record(tx, input));
  } catch (error) {
    const mapped = mapOrdersAdminDbError(error);
    if (mapped !== undefined) return err(mapped);
    throw error;
  }
}
