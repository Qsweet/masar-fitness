"use server";

import { revalidatePath } from "next/cache";
import { ADMIN_ROUTES } from "@/config/admin";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { sendCustomerMessage } from "@/server/messaging/transport";

const HALALA_PER_SAR = 100;

export interface AbandonedReminderResult {
  readonly ok: boolean;
  readonly message: string;
}

export interface AbandonedWhatsAppResult {
  readonly ok: boolean;
  readonly whatsappUrl: string | null;
  readonly message: string;
}

function buildRecoveryMessage(input: {
  readonly customerName: string;
  readonly reference: string;
  readonly totalMinor: number;
  readonly publicToken: string;
  readonly locale: string;
}): string {
  // مصدر واحد لعنوان الموقع: SITE_URL المتحقَّق منه عند الإقلاع. لا عنوان احتياطي مكتوب في الكود.
  const base = getEnv().SITE_URL.replace(/\/$/, "");
  const isArabic = input.locale === "ar";
  const sar = (input.totalMinor / HALALA_PER_SAR).toFixed(2).replace(/\.00$/, "");
  const resumeUrl = `${base}/${isArabic ? "ar" : "en"}/checkout/orders/${input.publicToken}`;
  if (isArabic) {
    return `أهلًا ${input.customerName}، لاحظنا أن طلبك في مسار الأبطال (${input.reference}) بقيمة ${sar} ر.س لم يكتمل بعد.\nيمكنك إتمام الاشتراك مباشرة من هنا قبل انتهاء المهلة:\n${resumeUrl}`;
  }
  return `Hi ${input.customerName}, your Masar Al-Abtal order (${input.reference}) for ${sar} SAR is still awaiting payment.\nComplete your membership here:\n${resumeUrl}`;
}

/** يرسل تذكير استرداد آلي عبر بوابة الرسائل المهيّأة ويسجّل العملية في `audit_logs`. */
export async function sendAbandonedReminderAction(
  orderId: string,
): Promise<AbandonedReminderResult> {
  const { staff } = await requireStaff("orders.read");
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
    return { ok: false, message: "تعذّر العثور على الطلب المعلّق." };
  }
  const delivery = await sendCustomerMessage({
    phoneE164: order.customerPhoneE164,
    text: buildRecoveryMessage(order),
    kind: "abandoned_recovery",
  });
  if (!delivery.delivered) {
    return {
      ok: false,
      message: "بوابة الرسائل الآلية غير مهيّأة بعد — استخدم زر متابعة واتساب المباشر.",
    };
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
  return { ok: true, message: `تم إرسال تذكير الاسترداد للطلب ${order.reference}.` };
}

/**
 * ينشئ رابط واتساب مباشر (`wa.me`) برسالة استرداد جاهزة للطلب المتروك،
 * مع توثيق كشف الرقم في `audit_logs` التزامًا بـ PDPL.
 */
export async function revealAbandonedWhatsAppAction(
  orderId: string,
): Promise<AbandonedWhatsAppResult> {
  const { staff } = await requireStaff("orders.read");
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
    return { ok: false, whatsappUrl: null, message: "تعذّر العثور على الطلب." };
  }
  const digits = order.customerPhoneE164.replace(/[^\d]/g, "");
  const text = encodeURIComponent(buildRecoveryMessage(order));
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
    message: "تم فتح محادثة واتساب وتوثيق العملية في سجل التدقيق.",
  };
}
