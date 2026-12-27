import type { Db } from "../client";

/** اسم آخر طلب للعميل وبريده: يملأ نموذج الشكوى لصاحب الجلسة (القرار 185). null بلا طلب. */
export async function readBuyerContact(
  db: Db,
  buyer: { readonly clubId: string; readonly customerId: string },
): Promise<{ readonly name: string; readonly email: string | null } | null> {
  const order = await db.order.findFirst({
    where: { clubId: buyer.clubId, customerId: buyer.customerId },
    orderBy: { createdAt: "desc" },
    select: { customerName: true, customerEmail: true },
  });
  return order === null ? null : { name: order.customerName, email: order.customerEmail };
}
