import "server-only";
import { listOrderContracts, type OrderContractView } from "@masar/db";
import type { OrderStatus } from "@masar/domain";
import { guardCheckout } from "../checkout/failure";
import { getDb } from "../db";
import { currentEnrollment, readPurchase } from "./auth";

/** عقد موقّع لصاحبه، ومعه رقم طلبه وحالته. */
export interface OwnContract extends OrderContractView {
  readonly reference: string;
  readonly status: OrderStatus;
}

/**
 * طلبات صاحب هذا المتصفح: طلب كوكي الشراء (محمي كصفحة حالته)، وطلبات الحساب المفتوح. جلسة لم تثبت البريد ترى
 * طلبها وحده: مدد الحساب الأخرى قد تكون لغير من يحمل كوكي الشراء. null: لا كوكي ولا جلسة.
 */
async function ownOrderIds(): Promise<string[] | null> {
  const [purchase, member] = await Promise.all([readPurchase(), currentEnrollment()]);
  if (purchase === null && member === null) {
    return null;
  }
  const account =
    member === null ? [] : member.sessionByEmail ? member.accountOrderIds : [member.orderId];
  return [...new Set([...(purchase === null ? [] : [purchase.orderId]), ...account])];
}

/** عقود صاحب المتصفح الموقّعة، الأحدث أولًا؛ أو null لمن لا إثبات معه. */
export function readOwnContracts(): Promise<OwnContract[] | null> {
  return guardCheckout("contract.read_failed", async () => {
    const orderIds = await ownOrderIds();
    if (orderIds === null) {
      return null;
    }
    const contracts = await listOrderContracts(getDb(), orderIds);
    const orders = await getDb().order.findMany({
      where: { id: { in: contracts.map(({ orderId }) => orderId) } },
      select: { id: true, reference: true, status: true },
    });
    const byId = new Map(orders.map((order) => [order.id, order]));
    return contracts.flatMap((contract) => {
      const order = byId.get(contract.orderId);
      return order === undefined
        ? []
        : [{ ...contract, reference: order.reference, status: order.status }];
    });
  });
}

/** هل لهذا الطلب عقد موقّع؟ لإظهار الرابط وحده. */
export async function hasSignedContract(orderIds: readonly string[]): Promise<boolean> {
  return guardCheckout(
    "contract.read_failed",
    async () =>
      (await getDb().orderContract.count({ where: { orderId: { in: [...orderIds] } } })) > 0,
  );
}
