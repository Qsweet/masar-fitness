import "server-only";
import {
  recordFullRefund,
  staffActor,
  type OrderDetail,
  type RecordedOrderRefund,
} from "@masar/db";
import {
  DomainError,
  err,
  isRefundableKind,
  isRefundableStatus,
  parseRecordedRefund,
  type Result,
} from "@masar/domain";
import { getDb } from "../../db";
import type { StaffContext } from "../session";

export interface RefundRequest {
  readonly orderId: string;
  readonly reference: string;
  readonly reason: string;
  readonly confirmed: boolean;
}

/** طلب مدفوع لم يُسجَّل استرداده الكلي، وسطره الأساسي مما يُسحب حقه. الخدمة تعيد الفحص تحت القفل. */
export function canRecordRefund({ order }: Pick<OrderDetail, "order">): boolean {
  const main = order.items.find(({ position }) => position === 0);
  return isRefundableKind(main?.kind ?? null) && isRefundableStatus(order.status);
}

/** يسجّل باسم الموظف استردادًا كليًا أُعيد ماله سلفًا. لا يحرّك مالًا ولا يتصل بالمزوّد. */
export async function recordRefund(
  { staff }: StaffContext,
  { orderId, confirmed, ...raw }: RefundRequest,
  now: Date,
): Promise<Result<RecordedOrderRefund, DomainError>> {
  if (!confirmed) {
    return err(new DomainError("validation", "refund.confirmation_required"));
  }
  const refund = parseRecordedRefund(raw);
  if (!refund.ok) return refund;
  return recordFullRefund(getDb(), {
    orderId,
    clubId: staff.clubId,
    refund: refund.value,
    actor: staffActor(staff.id),
    now,
  });
}
