import "server-only";
import { findOrderContract, type OrderContractView } from "@masar/db";
import type { OrderStatus } from "@masar/domain";
import { guardCheckout } from "../checkout/failure";
import { getDb } from "../db";

const NEVER_PAID: ReadonlySet<OrderStatus> = new Set(["pending_payment", "expired", "cancelled"]);

/** نسخة موقّعة لطلب لم يُدفع: تُقال على الورقة فلا تُقرأ إثبات دفع. */
export function isUnpaid(status: OrderStatus): boolean {
  return NEVER_PAID.has(status);
}

/** العقد الموقّع مع الطلب. المستدعي أثبت حقه في الطلب نفسه أولًا (رمزه العام). */
export function getOrderContract(orderId: string): Promise<OrderContractView | null> {
  return guardCheckout("contract.read_failed", () => findOrderContract(getDb(), orderId));
}
