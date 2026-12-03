import { createDb } from "../src/client";

const DELAY_MINUTES = 15;
const MS_PER_MINUTE = 60_000;
const HALALA_PER_SAR = 100;
const WEBHOOK_TIMEOUT_MS = 5_000;
const BATCH_LIMIT = 50;

/**
 * مهمة مجدولة (Cron) لاسترداد الطلبات المعلّقة (`pending_payment`) بعد مرور 15 دقيقة من إنشائها
 * وقبل انتهاء مهلتها. ترسل رسالة استرداد عبر `MESSAGING_WEBHOOK_URL` وتوثّق في `audit_logs` لمنع التكرار.
 */
async function main() {
  const webhookUrl = process.env.MESSAGING_WEBHOOK_URL?.trim();
  if (webhookUrl === undefined || webhookUrl.length === 0) {
    console.log("[recover-abandoned] MESSAGING_WEBHOOK_URL is not configured; skipping.");
    return;
  }
  const db = createDb();
  const now = new Date();
  const cutoff = new Date(now.getTime() - DELAY_MINUTES * MS_PER_MINUTE);
  const candidates = await db.order.findMany({
    where: {
      status: "pending_payment",
      createdAt: { lte: cutoff },
      expiresAt: { gt: now },
    },
    take: BATCH_LIMIT,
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
  if (candidates.length === 0) {
    console.log("[recover-abandoned] 0 eligible pending orders.");
    await db.$disconnect();
    return;
  }
  const already = await db.auditLog.findMany({
    where: {
      entityType: "order",
      entityId: { in: candidates.map((o) => o.id) },
      action: "order.recovery_reminded",
    },
    select: { entityId: true },
  });
  const remindedIds = new Set(already.map((a) => a.entityId));
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://masaralabtal.com").replace(/\/$/, "");
  const token = process.env.MESSAGING_WEBHOOK_TOKEN?.trim();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token !== undefined && token.length > 0) {
    headers.Authorization = `Bearer ${token}`;
  }
  let sent = 0;
  for (const order of candidates) {
    if (remindedIds.has(order.id)) continue;
    const isArabic = order.locale === "ar";
    const sar = (order.totalMinor / HALALA_PER_SAR).toFixed(2).replace(/\.00$/, "");
    const resumeUrl = `${base}/${isArabic ? "ar" : "en"}/checkout/orders/${order.publicToken}`;
    const text = isArabic
      ? `أهلًا ${order.customerName}، طلبك في مسار الأبطال (${order.reference}) بقيمة ${sar} ر.س ما زال بانتظار إتمام الدفع.\nأكمل اشتراكك من هنا قبل انتهاء المهلة:\n${resumeUrl}`
      : `Hi ${order.customerName}, your Masar Al-Abtal order (${order.reference}) for ${sar} SAR is waiting.\nComplete checkout here:\n${resumeUrl}`;
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ phone: order.customerPhoneE164, text, kind: "abandoned_recovery" }),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    if (res.ok) {
      await db.auditLog.create({
        data: {
          clubId: order.clubId,
          entityType: "order",
          entityId: order.id,
          action: "order.recovery_reminded",
          actor: "cron:abandoned-recovery",
          data: { reference: order.reference },
          createdAt: new Date(),
        },
      });
      sent += 1;
    }
  }
  console.log(`[recover-abandoned] Sent ${String(sent)} recovery reminders.`);
  await db.$disconnect();
}

void main();
