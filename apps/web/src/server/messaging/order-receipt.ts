import "server-only";
import type { Db } from "@masar/db";
import { getDb } from "@/server/db";
import { logger } from "@/server/logger";
import { receiptMessageText, type ReceiptOrder } from "./order-receipt-text";
import { sendCustomerMessage } from "./transport";

/**
 * الإرسال الخارجي داخل المعاملة، فيمسك اتصالًا من المجمّع حتى يرد المزوّد أو تنتهي مهلته (5 ث): بوابة
 * معلّقة مع طلبات كثيرة تؤخر الاستعلامات الأخرى. قُبل ذلك بدل قفل على مستوى الجلسة (لا يُؤمَن مع مجمّع
 * الاتصالات). `maxWait` كمهلة معاملات البيع، و`timeout` أطول من مهلة الإرسال فلا تنتهي المعاملة وهي ترسل.
 */
const CLAIM_TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 } as const;

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
type PaidOrder = ReceiptOrder & {
  readonly id: string;
  readonly clubId: string;
  readonly customerPhoneE164: string;
};

/**
 * حجز ذرّي للإيصال (EA-106): قفل استشاري على الطلب يسقط مع نهاية المعاملة. من لا ينله يخرج فورًا لأن
 * غيره يرسل الآن. لا صف حجز يبقى معلّقًا إن تعطلت العملية، و`audit_logs` إلحاقي فلا يصلح للحجز ثم الفك.
 */
async function claimReceipt(tx: Tx, orderId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ claimed: boolean }[]>`
    SELECT pg_try_advisory_xact_lock(hashtextextended(${`order-receipt:${orderId}`}::text, 0)) AS claimed`;
  return rows[0]?.claimed === true;
}

/** يُنفَّذ والحجز بيدنا: يرسل ما لم يُسجَّل إرساله. الفشل لا يُسجَّل، فيرسله نداء لاحق إن حدث. */
async function sendUnlessSent(tx: Tx, order: PaidOrder): Promise<void> {
  const alreadySent = await tx.auditLog.findFirst({
    where: { entityType: "order", entityId: order.id, action: "order.receipt_sent" },
    select: { id: true },
  });
  if (alreadySent !== null) {
    return;
  }
  const delivery = await sendCustomerMessage({
    phoneE164: order.customerPhoneE164,
    text: receiptMessageText(order),
    kind: "order_receipt",
  });
  if (!delivery.delivered) {
    logger.error("order.receipt_not_delivered", {
      orderId: order.id,
      reference: order.reference,
      channel: delivery.channel,
    });
    return;
  }
  await tx.auditLog.create({
    data: {
      clubId: order.clubId,
      entityType: "order",
      entityId: order.id,
      action: "order.receipt_sent",
      // الفاعل `system` والمصدر في البيانات: يقبله قيد `audit_logs_actor_known` قبل ترحيل 20261224100000
      // وبعده، فلا يتعطل الإيصال في صورة تعمل على قاعدة لم يُطبَّق عليها الترحيل (مطابق لإيداع الإنتاج 79f2c9e).
      actor: "system",
      data: { source: "messaging", channel: delivery.channel, reference: order.reference },
      createdAt: new Date(),
    },
  });
}

/**
 * يرسل إيصال الدفع ورابطه بعد التسوية. يناديه: `payments/verify.ts` و`payments/webhook.ts`
 * و`payments/bnpl-engine.ts` و`payments/bnpl-settlement.ts` و`wallet/actions.ts`؛ لا المطابقة ولا
 * التسوية اليدوية. القفل يمنع الإرسال المتزامن وحده، وتبقى نافذتا تكرار (EA-106 جزئي):
 * - المزوّد يقبل الرسالة ويرد بعد مهلة 5 ث: تُحسب غير مرسلة فيرسلها النداء التالي ثانية.
 * - تُرسل ثم تفشل كتابة السجل (تعطل العملية أو القاعدة بينهما).
 * وإعادة المحاولة غير مضمونة: من لم ينل القفل يخرج فورًا ولو فشل حامله بعده، والمحفظة تنادي مرة، وصفحة
 * يلا ستارت لا تعيد التحقق بعد خروج الطلب من `pending_payment`. الإيصال الضائع أثره سطر في سجل الخادم.
 */
export async function dispatchOrderReceiptIfNeeded(orderId: string): Promise<void> {
  const db = getDb();
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      clubId: true,
      status: true,
      reference: true,
      publicToken: true,
      customerName: true,
      customerPhoneE164: true,
      totalMinor: true,
      locale: true,
      items: { select: { kind: true } },
    },
  });
  if (order === null || (order.status !== "paid" && order.status !== "fulfilled")) {
    return;
  }
  await db.$transaction(async (tx) => {
    if (await claimReceipt(tx, order.id)) {
      await sendUnlessSent(tx, order);
    }
  }, CLAIM_TX_OPTIONS);
}
