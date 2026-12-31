import "server-only";
import { readWalletSummary } from "@masar/db";
import { readAuthenticatedCustomer } from "../account/session";
import { getDb } from "../db";

/**
 * رصيد محفظة صاحب الطلب إن كان هو الداخل بجلسته، وإلا صفر: الجوال وحده لا يثبت صاحبه. يُعرض به صندوق
 * الدفع بالمحفظة في صفحة الطلب، وبه يذهب زر «ادفع» في صفحة الشراء إلى صفحة الطلب بدل صفحة المزوّد.
 * الطلب المقسَّط يُدفع بالبطاقة وحدها (القرار 220)، فلا صندوق له.
 */
export async function walletBalanceForOrder(orderId: string): Promise<number> {
  const auth = await readAuthenticatedCustomer();
  if (auth === null) return 0;
  const db = getDb();
  const row = await db.order.findUnique({
    where: { id: orderId },
    select: { customerId: true, firstPaymentMinor: true },
  });
  if (row?.customerId !== auth.customerId || row.firstPaymentMinor !== null) return 0;
  const summary = await readWalletSummary(db, auth.customerId);
  return summary === null ? 0 : summary.balanceMinor + summary.bonusBalanceMinor;
}
