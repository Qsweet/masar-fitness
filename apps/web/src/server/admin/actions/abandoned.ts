"use server";

import { boughtSince } from "@masar/db";
import { revalidatePath } from "next/cache";
import { ADMIN_ROUTES } from "@/config/admin";
import { REMINDER_COOLDOWN_HOURS } from "@/config/admin-abandoned";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";
import { recoveryMessageText, type RecoveryOrder } from "@/server/messaging/recovery-text";
import { sendCustomerMessage } from "@/server/messaging/transport";

/** نتيجة المتابعة بسبب ثابت؛ نصه من القاموس (`sales.abandoned.outcomes`). */
export type AbandonedOutcome =
  | "reminded"
  | "reminded_recently"
  | "whatsapp_opened"
  | "not_found"
  | "bought_since"
  | "gateway_unavailable";

const MS_PER_HOUR = 3_600_000;
const REMINDER_ACTION = "order.recovery_reminded";

/** أقصى انتظار للقفل، ومدة المعاملة: تشمل مهلة البوابة (5 ثوانٍ) وهامشًا. */
const LOCK_WAIT_MS = 10_000;
const REMINDER_TX_MS = 15_000;

interface ReminderOrder extends RecoveryOrder {
  readonly id: string;
  readonly clubId: string;
  readonly customerPhoneE164: string;
}

/** الطلب غير المدفوع، أو سبب ألا يُراسَل صاحبه: دُفع أو أُلغي، أو اشترى بطلب آخر بعده. */
async function findOpenOrder(
  orderId: string,
  clubId: string,
): Promise<ReminderOrder | "not_found" | "bought_since"> {
  const db = getDb();
  const order = await db.order.findFirst({
    where: { id: orderId, clubId, status: { in: ["pending_payment", "expired"] } },
    select: {
      id: true,
      clubId: true,
      customerId: true,
      reference: true,
      publicToken: true,
      customerName: true,
      customerPhoneE164: true,
      totalMinor: true,
      locale: true,
      createdAt: true,
      expiresAt: true,
    },
  });
  if (order === null) {
    return "not_found";
  }
  return (await boughtSince(db, clubId, [order])).size > 0 ? "bought_since" : order;
}

/**
 * الفحص والإرسال وسطر التدقيق تحت قفل واحد للطلب (`abandoned_reminder:` بادئة هذا القفل وحده)، يتحرر
 * بنهاية المعاملة: نقرتان متزامنتان تتسلسلان، والثانية تجد سطر الأولى فلا ترسل.
 *
 * الاتصال بالبوابة يجري والمعاملة مفتوحة، فكل نداء جارٍ يمسك اتصالًا واحدًا من مجمّع القاعدة حتى
 * `REMINDER_TX_MS` (البوابة نفسها تنقطع عند 5 ثوانٍ). الحد: اتصال لكل نقرة موظف جارية، والزر معطَّل
 * أثناء النداء، فالعدد بعدد الموظفين الذين يذكّرون في اللحظة نفسها. لم يُنقل الإرسال خارج المعاملة
 * بصف حجز: سجل التدقيق لا يُعدَّل، فالحجز الفاشل يحتاج صف إلغاء ومعنى جديدًا لفحص التهدئة.
 */
async function remindUnderLock(order: ReminderOrder, staffId: string): Promise<AbandonedOutcome> {
  const key = `abandoned_reminder:${order.id}`;
  return getDb().$transaction(
    async (tx) => {
      // ‏`::text` لأن pg_advisory_xact_lock ترجع void، ومحوّل Prisma لا يقرأ عمود void
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}::text, 0))::text AS locked`;
      const now = new Date();
      const audit = { clubId: order.clubId, entityType: "order", entityId: order.id };
      const since = new Date(now.getTime() - REMINDER_COOLDOWN_HOURS * MS_PER_HOUR);
      const recent = await tx.auditLog.count({
        where: { ...audit, action: REMINDER_ACTION, createdAt: { gt: since } },
      });
      if (recent > 0) {
        return "reminded_recently";
      }
      const delivery = await sendCustomerMessage({
        phoneE164: order.customerPhoneE164,
        text: recoveryMessageText(order, now),
        kind: "abandoned_recovery",
      });
      if (!delivery.delivered) {
        return "gateway_unavailable";
      }
      await tx.auditLog.create({
        data: {
          ...audit,
          action: REMINDER_ACTION,
          actor: `staff:${staffId}`,
          data: { channel: delivery.channel, reference: order.reference },
          createdAt: now,
        },
      });
      return "reminded";
    },
    { maxWait: LOCK_WAIT_MS, timeout: REMINDER_TX_MS },
  );
}

export interface AbandonedReminderResult {
  readonly ok: boolean;
  readonly outcome: AbandonedOutcome;
}

export interface AbandonedWhatsAppResult {
  readonly ok: boolean;
  readonly whatsappUrl: string | null;
  readonly outcome: AbandonedOutcome;
}

/**
 * يرسل تذكير استرداد آلي عبر بوابة الرسائل المهيّأة ويسجّل العملية في `audit_logs`. الطلب الذي ذُكّر
 * صاحبه داخل مدة التهدئة لا يُرسل له ثانٍ، أيًّا كان الموظف، ولو تزامنت النقرتان.
 */
export async function sendAbandonedReminderAction(
  orderId: string,
): Promise<AbandonedReminderResult> {
  const { staff } = await requireStaff("orders.read");
  // وسيط الإجراء يصل من العميل كما هو: ما ليس معرّفًا لا يبلغ الاستعلام
  if (!isUuid(orderId)) {
    return { ok: false, outcome: "not_found" };
  }
  const order = await findOpenOrder(orderId, staff.clubId);
  if (typeof order === "string") {
    return { ok: false, outcome: order };
  }
  const outcome = await remindUnderLock(order, staff.id);
  if (outcome !== "reminded") {
    return { ok: false, outcome };
  }
  revalidatePath(ADMIN_ROUTES.abandoned);
  return { ok: true, outcome: "reminded" };
}

/**
 * ينشئ رابط واتساب مباشر (`wa.me`) برسالة استرداد جاهزة للطلب المتروك،
 * مع توثيق كشف الرقم في `audit_logs` التزامًا بـ PDPL.
 */
export async function revealAbandonedWhatsAppAction(
  orderId: string,
): Promise<AbandonedWhatsAppResult> {
  // الرقم كامل في رابط واتساب: الصلاحية نفسها التي يطلبها كشف الجوال في صفحة العميل
  const { staff } = await requireStaff("customers.reveal_phone");
  if (!isUuid(orderId)) {
    return { ok: false, whatsappUrl: null, outcome: "not_found" };
  }
  const db = getDb();
  const order = await findOpenOrder(orderId, staff.clubId);
  if (typeof order === "string") {
    return { ok: false, whatsappUrl: null, outcome: order };
  }
  const digits = order.customerPhoneE164.replace(/[^\d]/g, "");
  const text = encodeURIComponent(recoveryMessageText(order, new Date()));
  await db.auditLog.create({
    data: {
      clubId: order.clubId,
      entityType: "order",
      entityId: order.id,
      action: "order.recovery_phone_revealed",
      actor: `staff:${staff.id}`,
      data: { reference: order.reference },
      createdAt: new Date(),
    },
  });
  revalidatePath(ADMIN_ROUTES.abandoned);
  return {
    ok: true,
    whatsappUrl: `https://wa.me/${digits}?text=${text}`,
    outcome: "whatsapp_opened",
  };
}
