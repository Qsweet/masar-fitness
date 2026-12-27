import "server-only";
import { listOrderContracts, type OrderContractView } from "@masar/db";
import type { OrderStatus } from "@masar/domain";
import { guardCheckout } from "../checkout/failure";
import { getDb } from "../db";
import { currentEnrollment, readPurchase } from "./auth";
import { EMAIL_PROOF } from "./email-proof";

/** عقد موقّع لصاحبه، ومعه رقم طلبه وحالته. */
export interface OwnContract extends OrderContractView {
  readonly reference: string;
  readonly status: OrderStatus;
}

interface ContractMember {
  readonly orderId: string;
  readonly sessionByEmail: boolean;
}

/** ربط لم يجرِ لحظة الدفع: أضافه صاحب البريد لاحقًا، وقد يكون من كتب البريد غيره. */
function linkedLater(row: {
  readonly linkedAt: Date | null;
  readonly enrollment: { readonly grantedAt: Date | null };
}): boolean {
  return row.linkedAt?.getTime() !== row.enrollment.grantedAt?.getTime();
}

/**
 * طلبات الحساب التي يُعرض عقدها في جلسته. في العقد اسم كامل كُتب قبل إثبات البريد، فما رُبط بعد دفعه (برابط
 * تفعيله، أو «أضف المدة»، أو صفحة «اجمع المدد») لا يُعرض إلا إن كان لعميل طلب الحساب نفسه (القراران 180 و183).
 * وإن أُضيف شراء عميل آخر لحظة أول إثبات للبريد (صفحة الجمع) فلا يُعرف أيهما لصاحب البريد، فلا يُعرض إلا ما جُدّد بجلسته.
 * جلسة لم تثبت البريد ترى طلبها وحده.
 */
export async function memberContractOrderIds(member: ContractMember): Promise<string[]> {
  const { orderId } = member;
  if (!member.sessionByEmail) return [orderId];
  const account = await getDb().digitalEnrollment.findUnique({
    where: { orderId },
    select: {
      order: { select: { customerId: true } },
      proofs: {
        where: EMAIL_PROOF,
        orderBy: { consumedAt: "asc" },
        take: 1,
        select: { consumedAt: true },
      },
      renewals: {
        where: { linkedAt: { not: null } },
        select: {
          orderId: true,
          linkedAt: true,
          enrollment: { select: { grantedAt: true, order: { select: { customerId: true } } } },
        },
      },
    },
  });
  if (account === null) return [];
  const { customerId } = account.order;
  const provenAt = account.proofs[0]?.consumedAt?.getTime();
  const others = account.renewals.filter(
    (row) => linkedLater(row) && row.enrollment.order.customerId !== customerId,
  );
  const joinedUnproven = others.some(({ linkedAt }) => linkedAt?.getTime() === provenAt);
  if (joinedUnproven) {
    return account.renewals.filter((row) => !linkedLater(row)).map((row) => row.orderId);
  }
  const shown = account.renewals.filter((row) => !others.includes(row));
  return [orderId, ...shown.map((row) => row.orderId)];
}

/** طلبات صاحب هذا المتصفح: طلب كوكي الشراء (محمي كصفحة حالته)، وطلبات الحساب المفتوح. null: لا كوكي ولا جلسة. */
async function ownOrderIds(): Promise<string[] | null> {
  const [purchase, member] = await Promise.all([readPurchase(), currentEnrollment()]);
  if (purchase === null && member === null) {
    return null;
  }
  const account = member === null ? [] : await memberContractOrderIds(member);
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
