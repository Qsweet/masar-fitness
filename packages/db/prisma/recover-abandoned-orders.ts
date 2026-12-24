/**
 * مهمة مجدولة (Cron) لاسترداد الطلبات المعلّقة (`pending_payment`) بعد مرور 15 دقيقة من إنشائها
 * وقبل انتهاء مهلتها. ترسل رسالة استرداد عبر `MESSAGING_WEBHOOK_URL` وتوثّق في `audit_logs` لمنع التكرار.
 */
import { createDb, type Db } from "../src/client";

const DELAY_MINUTES = 15;
const MS_PER_MINUTE = 60_000;
const HALALA_PER_SAR = 100;
const WEBHOOK_TIMEOUT_MS = 5_000;
const BATCH_LIMIT = 50;

interface PendingOrder {
  readonly id: string;
  readonly clubId: string;
  readonly reference: string;
  readonly publicToken: string;
  readonly customerName: string;
  readonly customerPhoneE164: string;
  readonly totalMinor: number;
  readonly locale: string;
}

interface Webhook {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

function log(message: string): void {
  process.stdout.write(`[recover-abandoned] ${message}\n`);
}

function readWebhook(): Webhook | null {
  const url = process.env.MESSAGING_WEBHOOK_URL?.trim();
  if (url === undefined || url.length === 0) {
    return null;
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = process.env.MESSAGING_WEBHOOK_TOKEN?.trim();
  if (token !== undefined && token.length > 0) {
    headers.Authorization = `Bearer ${token}`;
  }
  return { url, headers };
}

/**
 * أصل الموقع من `SITE_URL` (المتغير الذي يتحقق منه التطبيق عند الإقلاع). بلا قيمة افتراضية: الرابط
 * يحمل رمز الطلب السري، فلا يُبنى على نطاق مخمَّن. يرجع null إن غاب أو لم يكن رابطًا صالحًا.
 */
function siteBase(): string | null {
  const raw = process.env.SITE_URL?.trim();
  if (raw === undefined || raw === "" || !URL.canParse(raw)) {
    return null;
  }
  return raw.replace(/\/$/, "");
}

function findCandidates(db: Db, now: Date): Promise<PendingOrder[]> {
  const cutoff = new Date(now.getTime() - DELAY_MINUTES * MS_PER_MINUTE);
  return db.order.findMany({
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
}

async function findRemindedIds(db: Db, orders: readonly PendingOrder[]): Promise<Set<string>> {
  const already = await db.auditLog.findMany({
    where: {
      entityType: "order",
      entityId: { in: orders.map((o) => o.id) },
      action: "order.recovery_reminded",
    },
    select: { entityId: true },
  });
  return new Set(already.map((a) => a.entityId));
}

function reminderText(order: PendingOrder, base: string): string {
  const isArabic = order.locale === "ar";
  const sar = (order.totalMinor / HALALA_PER_SAR).toFixed(2).replace(/\.00$/, "");
  const resumeUrl = `${base}/${isArabic ? "ar" : "en"}/checkout/orders/${order.publicToken}`;
  return isArabic
    ? `أهلًا ${order.customerName}، طلبك في مسار الأبطال (${order.reference}) بقيمة ${sar} ر.س ما زال بانتظار إتمام الدفع.\nأكمل اشتراكك من هنا قبل انتهاء المهلة:\n${resumeUrl}`
    : `Hi ${order.customerName}, your Masar Al-Abtal order (${order.reference}) for ${sar} SAR is waiting.\nComplete checkout here:\n${resumeUrl}`;
}

/** يرسل تذكيرًا واحدًا، ويوثّقه في `audit_logs` عند قبول المستقبِل فقط. يرجع هل أُرسل. */
async function remind(db: Db, webhook: Webhook, order: PendingOrder, base: string) {
  const res = await fetch(webhook.url, {
    method: "POST",
    headers: webhook.headers,
    body: JSON.stringify({
      phone: order.customerPhoneE164,
      text: reminderText(order, base),
      kind: "abandoned_recovery",
    }),
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  });
  if (!res.ok) {
    return false;
  }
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
  return true;
}

async function recover(db: Db, webhook: Webhook, base: string): Promise<void> {
  const candidates = await findCandidates(db, new Date());
  if (candidates.length === 0) {
    log("0 eligible pending orders.");
    return;
  }
  const remindedIds = await findRemindedIds(db, candidates);
  let sent = 0;
  for (const order of candidates) {
    if (remindedIds.has(order.id)) continue;
    if (await remind(db, webhook, order, base)) {
      sent += 1;
    }
  }
  log(`Sent ${String(sent)} recovery reminders.`);
}

async function main() {
  const webhook = readWebhook();
  if (webhook === null) {
    log("MESSAGING_WEBHOOK_URL is not configured; skipping.");
    return;
  }
  const base = siteBase();
  if (base === null) {
    log("SITE_URL is missing or not a valid URL; skipping (no reminder links are built).");
    return;
  }
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    await recover(db, webhook, base);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
