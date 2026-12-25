"use server";

import { revalidatePath } from "next/cache";
import { ADMIN_ROUTES } from "@/config/admin";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";
import { recoveryMessageText } from "@/server/messaging/recovery-text";
import { sendCustomerMessage } from "@/server/messaging/transport";

/** نتيجة المتابعة بسبب ثابت؛ نصه من القاموس (`sales.abandoned.outcomes`). */
export type AbandonedOutcome = "reminded" | "whatsapp_opened" | "not_found" | "gateway_unavailable";

export interface AbandonedReminderResult {
  readonly ok: boolean;
  readonly outcome: AbandonedOutcome;
}

export interface AbandonedWhatsAppResult {
  readonly ok: boolean;
  readonly whatsappUrl: string | null;
  readonly outcome: AbandonedOutcome;
}

/** يرسل تذكير استرداد آلي عبر بوابة الرسائل المهيّأة ويسجّل العملية في `audit_logs`. */
export async function sendAbandonedReminderAction(
  orderId: string,
): Promise<AbandonedReminderResult> {
  const { staff } = await requireStaff("orders.read");
  // وسيط الإجراء يصل من العميل كما هو: ما ليس معرّفًا لا يبلغ الاستعلام
  if (!isUuid(orderId)) {
    return { ok: false, outcome: "not_found" };
  }
  const db = getDb();
  const order = await db.order.findFirst({
    where: { id: orderId, clubId: staff.clubId, status: { in: ["pending_payment", "expired"] } },
    select: {
      id: true,
      clubId: true,
      reference: true,
      publicToken: true,
      customerName: true,
      customerPhoneE164: true,
      totalMinor: true,
      locale: true,
    },
  });
  if (order === null) {
    return { ok: false, outcome: "not_found" };
  }
  const delivery = await sendCustomerMessage({
    phoneE164: order.customerPhoneE164,
    text: recoveryMessageText(order),
    kind: "abandoned_recovery",
  });
  if (!delivery.delivered) {
    return { ok: false, outcome: "gateway_unavailable" };
  }
  await db.auditLog.create({
    data: {
      clubId: order.clubId,
      entityType: "order",
      entityId: order.id,
      action: "order.recovery_reminded",
      actor: `staff:${staff.id}`,
      data: { channel: delivery.channel, reference: order.reference },
      createdAt: new Date(),
    },
  });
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
  const order = await db.order.findFirst({
    where: { id: orderId, clubId: staff.clubId, status: { in: ["pending_payment", "expired"] } },
    select: {
      id: true,
      clubId: true,
      reference: true,
      publicToken: true,
      customerName: true,
      customerPhoneE164: true,
      totalMinor: true,
      locale: true,
    },
  });
  if (order === null) {
    return { ok: false, whatsappUrl: null, outcome: "not_found" };
  }
  const digits = order.customerPhoneE164.replace(/[^\d]/g, "");
  const text = encodeURIComponent(recoveryMessageText(order));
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
