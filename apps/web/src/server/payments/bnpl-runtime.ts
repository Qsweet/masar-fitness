import "server-only";
import {
  authoriseTamaraOrder,
  createTabbyCheckout,
  createTamaraCheckout,
  parseBnplConfig,
  verifyAndCaptureTabbyPayment,
  verifyTamaraNotificationJwt,
  type BnplCheckoutRequest,
  type BnplConfig,
  type BnplSessionResult,
  type TamaraConfig,
} from "@masar/payments";
import { WEBHOOK_MAX_BODY_BYTES } from "@/config/payments";
import { getDb } from "../db";
import { getEnv } from "../env";
import { logger } from "../logger";
import { dispatchOrderReceiptIfNeeded } from "../messaging/order-receipt";
import {
  concludeBnplFailure,
  findBnplOrder,
  openBnplIncident,
  settleVerifiedBnpl,
  toExpectedOrder,
  type BnplConclusion,
  type BnplEventRef,
  type BnplOrder,
  type BnplProvider,
} from "./bnpl-settlement";
import { allowWebhookFromIp } from "./throttle";

export type { BnplProvider } from "./bnpl-settlement";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_LARGE = 413;
const HTTP_TOO_MANY = 429;
const HTTP_UNAVAILABLE = 503;

function reply(status: number, body: Readonly<Record<string, unknown>> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** إعدادات التقسيط، مع سطر خطأ لكل خلل ضبط (اسم المتغير فقط، بلا قيمته). */
function readBnplConfig(): BnplConfig {
  const cfg = parseBnplConfig(process.env);
  for (const problem of cfg.problems) {
    logger.error("payment.bnpl_config_invalid", { variable: problem.variable });
  }
  return cfg;
}

async function dispatchBnplSession(
  cfg: BnplConfig,
  provider: BnplProvider,
  req: BnplCheckoutRequest,
): Promise<BnplSessionResult> {
  if (provider === "tabby") {
    return cfg.tabby
      ? createTabbyCheckout(cfg.tabby, req)
      : { ok: false, reason: "tabby_disabled" };
  }
  return cfg.tamara
    ? createTamaraCheckout(cfg.tamara, req)
    : { ok: false, reason: "tamara_disabled" };
}

export async function startBnplPayment(input: {
  readonly orderId: string;
  readonly provider: BnplProvider;
  readonly locale: "ar" | "en";
  readonly returnUrl: string;
  readonly cancelUrl: string;
}): Promise<{ readonly ok: true; readonly url: string } | { readonly ok: false }> {
  const cfg = readBnplConfig();
  const order = await getDb().order.findUnique({
    where: { id: input.orderId },
    include: { items: { take: 1 }, digitalEnrollment: true },
  });
  if (order?.status !== "pending_payment" || order.currency !== "SAR") {
    return { ok: false };
  }
  const siteUrl = getEnv().SITE_URL;
  const req: BnplCheckoutRequest = {
    orderReference: order.reference,
    amountMinor: order.totalMinor,
    currency: "SAR",
    locale: input.locale,
    buyerName: order.customerName,
    buyerPhoneE164: order.customerPhoneE164,
    buyerEmail: order.digitalEnrollment?.email,
    itemTitle: order.items[0]?.nameAr ?? order.reference,
    successUrl: input.returnUrl,
    cancelUrl: input.cancelUrl,
    failureUrl: input.cancelUrl,
    webhookUrl: `${siteUrl}/api/payments/webhooks/${input.provider}`,
  };
  const session = await dispatchBnplSession(cfg, input.provider, req);
  if (!session.ok) {
    logger.warn("payment.bnpl_start_failed", { provider: input.provider, reason: session.reason });
    return { ok: false };
  }
  return { ok: true, url: session.checkoutUrl };
}

function extractTamaraJwt(request: Request): string {
  const fromQuery = new URL(request.url).searchParams.get("tamaraToken")?.trim();
  if (fromQuery) return fromQuery;
  const auth = request.headers.get("authorization") ?? "";
  return auth.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
}

async function readBodyLimited(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > WEBHOOK_MAX_BODY_BYTES) return null;
  const text = await request.text();
  return Buffer.byteLength(text, "utf8") <= WEBHOOK_MAX_BODY_BYTES ? text : null;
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

/**
 * جسم إشعار Tabby منبّه فقط: يؤخذ منه معرّف الدفعة، والقرار كله من رد المزوّد ومن طلبنا (الذي يُجلب
 * بالمرجع الوارد في رد المزوّد) قبل أي تحصيل.
 */
async function processTabbyWebhook(raw: string): Promise<Response> {
  const cfg = readBnplConfig().tabby;
  if (!cfg) return reply(HTTP_NOT_FOUND);
  const body = parseJsonRecord(raw);
  const paymentId = typeof body?.id === "string" ? body.id.trim() : "";
  if (!paymentId) return reply(HTTP_BAD_REQUEST);
  const found: { order: BnplOrder | null } = { order: null };
  const verified = await verifyAndCaptureTabbyPayment(cfg, paymentId, async (reference) => {
    found.order = await findBnplOrder(reference);
    return found.order === null ? null : toExpectedOrder(found.order);
  });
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
    await dispatchOrderReceiptIfNeeded(order.id);
    return "ignored";
  }
  if (order.paidProvider !== null) {
    await openBnplIncident(ref, order, "order_already_paid", "tamara_order_already_paid");
    return "incident";
  }
  if (order.status !== "pending_payment") {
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
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!allowWebhookFromIp(ip)) return reply(HTTP_TOO_MANY);
  const raw = await readBodyLimited(request);
  if (raw === null) return reply(HTTP_TOO_LARGE);
  try {
    return await (provider === "tabby"
      ? processTabbyWebhook(raw)
      : processTamaraWebhook(request, raw));
  } catch (error) {
    logger.error("payment.bnpl_webhook_failed", { provider, error });
    return reply(HTTP_UNAVAILABLE);
  }
}
