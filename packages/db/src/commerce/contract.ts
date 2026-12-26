/** العقد الموقّع مع الطلب (القرار 183): يُكتب مرة في معاملة الإنشاء ولا يتغير بعدها. */
import { isContractBrand, type ContractBrand, type SignedContract } from "@masar/domain";
import type { Db } from "../client";
import type { Tx } from "./transaction";

export interface OrderContractView {
  readonly orderId: string;
  readonly brand: ContractBrand;
  readonly version: string;
  /** النص الموقّع بحرفه، يقرؤه `readLegalText`. */
  readonly content: string;
  readonly signerName: string;
  readonly signedAt: Date;
}

/** النص مرة لكل نسخة: التوقيع الثاني على النص نفسه يشير إليه. */
export async function insertOrderContract(
  tx: Tx,
  orderId: string,
  contract: SignedContract,
  signedAt: Date,
): Promise<void> {
  const { brand, version, content, signerName } = contract;
  await tx.contractText.createMany({
    data: [{ version, content, createdAt: signedAt }],
    skipDuplicates: true,
  });
  await tx.orderContract.create({
    data: { orderId, brand, contractVersion: version, signerName, signedAt },
  });
}

/** عقود هذه الطلبات، الأحدث أولًا. المستدعي هو من يثبت أن الطلبات لصاحبها. */
export async function listOrderContracts(
  db: Db,
  orderIds: readonly string[],
): Promise<OrderContractView[]> {
  const rows = await db.orderContract.findMany({
    where: { orderId: { in: [...orderIds] } },
    orderBy: [{ signedAt: "desc" }, { orderId: "desc" }],
    include: { text: { select: { content: true } } },
  });
  return rows.map(({ orderId, brand, contractVersion, signerName, signedAt, text }) => {
    if (!isContractBrand(brand)) {
      throw new Error("order_contracts_brand_known violated");
    }
    return {
      orderId,
      brand,
      version: contractVersion,
      content: text.content,
      signerName,
      signedAt,
    };
  });
}

/** عقد الطلب، أو null: طلب أُنشئ والعقد غير منشور. */
export async function findOrderContract(
  db: Db,
  orderId: string,
): Promise<OrderContractView | null> {
  return (await listOrderContracts(db, [orderId]))[0] ?? null;
}
