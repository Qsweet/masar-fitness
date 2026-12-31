/** خطة الطلب كما خُتمت، بمواعيدها بعد تأكيد الدفعة الأولى. */
import { DomainError, money, type Money, type PlainDate } from "@masar/domain";
import type { Db } from "../client";
import { plainDateFromColumn } from "../commerce/load-customer";
import type { Tx } from "../commerce/transaction";
import type { InstallmentPlanStatus } from "../generated/prisma/client";

export type { InstallmentPlanStatus };

export interface InstallmentView {
  readonly sequence: number;
  readonly amount: Money;
  readonly dueAfterDays: number;
  /** null قبل تأكيد الدفعة الأولى. */
  readonly dueOn: PlainDate | null;
  readonly paid: boolean;
}

export interface InstallmentPlanView {
  readonly orderId: string;
  readonly status: InstallmentPlanStatus;
  readonly frequency: string;
  readonly firstPayment: Money;
  readonly installments: readonly InstallmentView[];
  readonly graceDays: number;
  readonly freezeDays: number;
  readonly termsVersion: string;
  readonly signerName: string;
  readonly agreedAt: Date;
}

/** null: الطلب غير مقسَّط. */
export async function findInstallmentPlan(
  db: Db | Tx,
  orderId: string,
): Promise<InstallmentPlanView | null> {
  const row = await db.installmentPlan.findUnique({
    where: { orderId },
    include: {
      installments: { orderBy: { sequence: "asc" } },
      order: { select: { firstPaymentMinor: true, currency: true } },
    },
  });
  if (row === null) {
    return null;
  }
  const { currency, firstPaymentMinor } = row.order;
  if (firstPaymentMinor === null) {
    throw new DomainError("invariant", "installments.first_payment_missing");
  }
  return {
    orderId,
    status: row.status,
    frequency: row.frequency,
    firstPayment: money(firstPaymentMinor, currency),
    installments: row.installments.map((item) => ({
      sequence: item.sequence,
      amount: money(item.amountMinor, currency),
      dueAfterDays: item.dueAfterDays,
      dueOn: item.dueOn === null ? null : plainDateFromColumn(item.dueOn),
      paid: item.paidAt !== null,
    })),
    graceDays: row.graceDays,
    freezeDays: row.freezeDays,
    termsVersion: row.termsVersion,
    signerName: row.signerName,
    agreedAt: row.agreedAt,
  };
}
