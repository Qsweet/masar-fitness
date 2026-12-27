import "server-only";
import {
  authoriseTamaraOrder,
  checkTabbyWebhook,
  verifyAndCaptureTabbyPayment,
  verifyTamaraNotificationJwt,
  type TamaraConfig,
} from "@masar/payments";
import { WEBHOOK_MAX_BODY_BYTES } from "@/config/payments";
import { clientIp } from "../http/client-ip";
import { logger } from "../logger";
import { readBnplConfig } from "./bnpl-engine";
import { syncBnplNotification } from "./bnpl-notification";
import {
  concludeBnplFailure,
  findBnplOrder,
  openBnplIncident,
  sendBnplReceiptSafely,
  settleVerifiedBnpl,
  toExpectedOrder,
  type BnplConclusion,
  type BnplEventRef,
  type BnplOrder,
  type BnplProvider,
} from "./bnpl-settlement";
import { readLimitedText } from "./read-limited-text";
import { allowWebhookFromIp } from "./throttle";

export type { BnplProvider } from "./bnpl-settlement";
export { startBnplPayment } from "./bnpl-start";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_LARGE = 413;
const HTTP_TOO_MANY = 429;
const HTTP_UNAVAILABLE = 503;

/** مرجع الطلب كما تولّده القاعدة (`orders.reference`). */
const OUR_REFERENCE = /^MSR-\d{7,}$/;

function reply(status: number, body: Readonly<Record<string, unknown>> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function extractTamaraJwt(request: Request): string {
  const fromQuery = new URL(request.url).searchParams.get("tamaraToken")?.trim();
  if (fromQuery) return fromQuery;
  const auth = request.headers.get("authorization") ?? "";
  return auth.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
}

function parseJsonRecord(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function parseTamaraPayload(raw: string) {
  const body = parseJsonRecord(raw);
  const eventType = typeof body?.event_type === "string" ? body.event_type : "";
  const tamaraOrderId = typeof body?.order_id === "string" ? body.order_id.trim() : "";
  const orderRef =
    typeof body?.order_reference_id === "string" ? body.order_reference_id.trim() : "";
  return { eventType, tamaraOrderId, orderRef };
}

/**
 * سياسة رموز الرد: 200 لما عولج أو أُهمل عمدًا أو رُفض رفضًا دائمًا (بعد فتح حادثة)؛ ورمز غير 200 لما
 * يجب أن يعيده المزوّد: 503 للعطل العابر، ولطلب غير موجود بعد 404 عند Tabby (نص وثيقته) و503 عند تمارا.
 */
function conclusionReply(provider: BnplProvider, conclusion: BnplConclusion): Response {
  if (conclusion === "retry") return reply(HTTP_UNAVAILABLE);
  if (conclusion === "unknown_order") {
    return reply(provider === "tabby" ? HTTP_NOT_FOUND : HTTP_UNAVAILABLE);
  }
  return reply(HTTP_OK, { received: true, outcome: conclusion });
}

function tabbyPaymentId(raw: string): string {
  const body = parseJsonRecord(raw);
  return typeof body?.id === "string" ? body.id.trim() : "";
}

/**
 * جسم إشعار Tabby منبّه فقط: يؤخذ منه معرّف الدفعة، والقرار كله من رد المزوّد ومن طلبنا (الذي يُجلب
 * بالمرجع الوارد في رد المزوّد) قبل أي تحصيل.
 */
async function processTabbyWebhook(request: Request, raw: string): Promise<Response> {
  const cfg = readBnplConfig().tabby;
  if (!cfg) return reply(HTTP_NOT_FOUND);
  if (checkTabbyWebhook(cfg, request.headers) === "rejected") {
    logger.warn("payment.tabby_webhook_auth_failed", {});
    return reply(HTTP_UNAUTHORIZED);
  }
  const paymentId = tabbyPaymentId(raw);
  if (!paymentId) return reply(HTTP_BAD_REQUEST);
  const synced = await syncBnplNotification("tabby", paymentId);
  if (synced !== undefined) return conclusionReply("tabby", synced);
  // لا محاولة بهذا المرجع: جلسة فُتحت قبل دخول تابي المحرك، تُحسم بمسارها القائم
  const found: { order: BnplOrder | null; foreign: boolean } = { order: null, foreign: false };
  const verified = await verifyAndCaptureTabbyPayment(cfg, paymentId, async (reference) => {
    found.foreign = !OUR_REFERENCE.test(reference);
    found.order = found.foreign ? null : await findBnplOrder(reference);
    return found.order === null ? null : toExpectedOrder(found.order);
  });
  // دفعة بدأت من نادارو على رمز المتجر نفسه: لا تُطلب إعادتها
  if (found.foreign) return reply(HTTP_OK, { received: true, outcome: "ignored" });
  if (verified.ok) return conclusionReply("tabby", await settleVerifiedBnpl("tabby", verified));
  const ref: BnplEventRef = {
    provider: "tabby",
    providerPaymentId: paymentId,
    orderReference: found.order?.reference ?? null,
  };
  return conclusionReply("tabby", await concludeBnplFailure(ref, found.order, verified));
}

/**
 * طلبنا قبل نداء authorise: المدفوع بالدفعة نفسها إعادة إرسال (200 بلا نداء)، وغير القابل للدفع أو
 * غير الريال رفض دائم (حادثة بلا تفويض). null: الطلب قابل للدفع فيُفوَّض.
 */
async function tamaraPrecheck(ref: BnplEventRef, order: BnplOrder): Promise<BnplConclusion | null> {
  if (order.paidProvider === "tamara" && order.paidProviderPaymentId === ref.providerPaymentId) {
    await sendBnplReceiptSafely(ref, order.id);
    return "ignored";
  }
  if (order.paidProvider !== null) {
    await openBnplIncident(ref, order, "order_already_paid", "tamara_order_already_paid");
    return "incident";
  }
  if (!order.payable) {
    await openBnplIncident(ref, order, "late_payment_not_payable", "tamara_order_not_payable");
    return "incident";
  }
  if (order.currency !== "SAR") {
    await openBnplIncident(ref, order, "currency_mismatch", "tamara_currency_mismatch");
    return "incident";
  }
  return null;
}

async function processTamaraApproval(
  cfg: TamaraConfig,
  tamaraOrderId: string,
  orderRef: string,
): Promise<BnplConclusion> {
  const order = await findBnplOrder(orderRef);
  const ref: BnplEventRef = {
    provider: "tamara",
    providerPaymentId: tamaraOrderId,
    orderReference: order?.reference ?? null,
  };
  if (order === null) {
    logger.error("payment.bnpl_unknown_order", { ...ref, reason: "order_not_found" });
    return "unknown_order";
  }
  const early = await tamaraPrecheck(ref, order);
  if (early !== null) return early;
  const auth = await authoriseTamaraOrder(cfg, tamaraOrderId, order.reference, order.totalMinor);
  return auth.ok ? settleVerifiedBnpl("tamara", auth) : concludeBnplFailure(ref, order, auth);
}

async function processTamaraWebhook(request: Request, raw: string): Promise<Response> {
  const cfg = readBnplConfig().tamara;
  if (!cfg) return reply(HTTP_NOT_FOUND);
  const jwt = extractTamaraJwt(request);
  if (!jwt || !verifyTamaraNotificationJwt(jwt, cfg.notificationToken)) {
    logger.warn("payment.tamara_webhook_auth_failed", {});
    return reply(HTTP_UNAUTHORIZED);
  }
  const { eventType, tamaraOrderId, orderRef } = parseTamaraPayload(raw);
  if (!tamaraOrderId || !orderRef) return reply(HTTP_BAD_REQUEST);
  // كل حدث لمحاولة عندنا منبّه للقراءة (الرفض والانتهاء يحرّران الطلب فورًا)
  const synced = await syncBnplNotification("tamara", tamaraOrderId);
  if (synced !== undefined) return conclusionReply("tamara", synced);
  // حساب تمارا واحد لنظامين: إشعار طلب بدأ من نادارو يصل هنا أيضًا، فلا يُطلب من تمارا إعادته
  if (!OUR_REFERENCE.test(orderRef)) return reply(HTTP_OK, { received: true, outcome: "ignored" });
  if (eventType !== "order_approved") return reply(HTTP_OK, { received: true, outcome: "ignored" });
  return conclusionReply("tamara", await processTamaraApproval(cfg, tamaraOrderId, orderRef));
}

/**
 * نقطة إشعار التقسيط. أي عطل غير محسوم (قاعدتنا، أو استثناء غير متوقع) يُسجَّل ويرد 503 كي يعيد المزوّد
 * الإرسال؛ الإعادة آمنة لأن التسوية مرة واحدة لكل طلب.
 */
export async function handleBnplWebhook(
  request: Request,
  provider: BnplProvider,
): Promise<Response> {
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!allowWebhookFromIp(ip)) return reply(HTTP_TOO_MANY);
  const raw = await readLimitedText(request, WEBHOOK_MAX_BODY_BYTES);
  if (raw === null) return reply(HTTP_TOO_LARGE);
  try {
    return await (provider === "tabby"
      ? processTabbyWebhook(request, raw)
      : processTamaraWebhook(request, raw));
  } catch (error) {
    logger.error("payment.bnpl_webhook_failed", { provider, error });
    return reply(HTTP_UNAVAILABLE);
  }
}
