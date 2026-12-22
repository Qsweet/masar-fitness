import "server-only";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { sendCustomerMessage } from "./transport";

const HALALA_PER_SAR = 100;

function formatSar(minor: number, isArabic: boolean): string {
  const major = (minor / HALALA_PER_SAR).toFixed(2).replace(/\.00$/, "");
  return isArabic ? `${major} ر.س` : `${major} SAR`;
}

function receiptMessageText(input: {
  readonly reference: string;
  readonly customerName: string;
  readonly totalMinor: number;
  readonly publicToken: string;
  readonly locale: string;
}): string {
  const isArabic = input.locale === "ar";
  const baseUrl = getEnv().SITE_URL;
  const link = `${baseUrl}/${isArabic ? "ar" : "en"}/checkout/orders/${input.publicToken}`;
  const total = formatSar(input.totalMinor, isArabic);
  if (isArabic) {
    return `أهلًا ${input.customerName}، تم تأكيد دفعتك في مسار الأبطال بنجاح ✅\nالمرجع: ${input.reference}\nالإجمالي: ${total}\nبطاقة الدخول (QR) والإيصال:\n${link}`;
  }
  return `Hi ${input.customerName}, your Masar Al-Abtal payment is confirmed ✅\nRef: ${input.reference}\nTotal: ${total}\nQR Gate Pass & Receipt:\n${link}`;
}

/**
 * يرسل إيصال الدفع ورابط بطاقة الدخول (QR) للعميل مرة واحدة فقط بعد التسوية (Idempotent عبر audit_logs).
 * قيد معروف: الفحص ثم الإرسال ثم التسجيل ليس ذرّيًا، فنداءان متزامنان للطلب نفسه قد يرسلان مرتين.
 * منعه يحتاج قيد تفرّد في المخطط (ترحيل مستقل)، وهو خارج هذه الدفعة.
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
    },
  });
  if (order === null || (order.status !== "paid" && order.status !== "fulfilled")) {
    return;
  }
  const alreadySent = await db.auditLog.findFirst({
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
    return;
  }
  await db.auditLog.create({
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
