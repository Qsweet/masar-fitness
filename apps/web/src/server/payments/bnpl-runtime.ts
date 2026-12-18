import "server-only";
import { markOrderPaid } from "@masar/db";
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
} from "@masar/payments";
import { WEBHOOK_MAX_BODY_BYTES } from "@/config/payments";
import { getDb } from "../db";
import { getEnv } from "../env";
import { logger } from "../logger";
import { dispatchOrderReceiptIfNeeded } from "../messaging/order-receipt";
import { allowWebhookFromIp } from "./throttle";

export type BnplProvider = "tabby" | "tamara";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_LARGE = 413;
const HTTP_TOO_MANY = 429;

function reply(status: number, body: Readonly<Record<string, unknown>> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function dispatchBnplSession(
  cfg: BnplConfig,
  provider: BnplProvider,
  req: BnplCheckoutRequest,
): Promise<BnplSessionResult> {
  if (provider === "tabby") {
    return cfg.tabby ? createTabbyCheckout(cfg.tabby, req) : { ok: false, reason: "tabby_disabled" };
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
  const cfg = parseBnplConfig(process.env);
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

async function settleVerifiedBnpl(
  provider: BnplProvider,
  orderReference: string,
  providerPaymentId: string,
  amountMinor: number,
  currency: "SAR",
): Promise<boolean> {
  const db = getDb();
  const order = await db.order.findUnique({ where: { reference: orderReference } });
  if (!order) return false;
  if (order.status === "paid") return true;
  if (order.totalMinor !== amountMinor || order.currency !== currency) {
    logger.warn("payment.bnpl_amount_mismatch", { provider, orderReference });
    return false;
  }
  const settled = await markOrderPaid(db, {
    orderId: order.id,
    now: new Date(),
    actor: "provider",
    payment: { provider, providerPaymentId, amountMinor, currency },
  });
  if (settled.ok) {
    await dispatchOrderReceiptIfNeeded(order.id);
  }
  return settled.ok;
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
    return parsed !== null && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function parseTamaraPayload(raw: string) {
  const body = parseJsonRecord(raw);
  const eventType = typeof body?.event_type === "string" ? body.event_type : "";
  const tamaraOrderId = typeof body?.order_id === "string" ? body.order_id.trim() : "";
  const orderRef = typeof body?.order_reference_id === "string" ? body.order_reference_id.trim() : "";
  return { eventType, tamaraOrderId, orderRef };
}

async function processTabbyWebhook(raw: string): Promise<Response> {
  const cfg = parseBnplConfig(process.env).tabby;
  if (!cfg) return reply(HTTP_NOT_FOUND);
  const body = parseJsonRecord(raw);
  const paymentId = typeof body?.id === "string" ? body.id.trim() : "";
  if (!paymentId) return reply(HTTP_BAD_REQUEST);
  const verified = await verifyAndCaptureTabbyPayment(cfg, paymentId);
  if (!verified.ok) {
    logger.warn("payment.tabby_webhook_unverified", { reason: verified.reason });
    return reply(HTTP_OK, { received: true, verified: false });
  }
  await settleVerifiedBnpl(
    "tabby",
    verified.orderReference,
    verified.providerPaymentId,
    verified.amountMinor,
    verified.currency,
  );
  return reply(HTTP_OK, { received: true, verified: true });
}

async function processTamaraWebhook(request: Request, raw: string): Promise<Response> {
  const cfg = parseBnplConfig(process.env).tamara;
  if (!cfg) return reply(HTTP_NOT_FOUND);
  const jwt = extractTamaraJwt(request);
  if (!jwt || !verifyTamaraNotificationJwt(jwt, cfg.notificationToken)) {
    logger.warn("payment.tamara_webhook_auth_failed", {});
    return reply(HTTP_UNAUTHORIZED);
  }
  const { eventType, tamaraOrderId, orderRef } = parseTamaraPayload(raw);
  if (!tamaraOrderId || !orderRef) return reply(HTTP_BAD_REQUEST);
  if (eventType !== "order_approved") return reply(HTTP_OK, { received: true, ignored: true });
  const order = await getDb().order.findUnique({ where: { reference: orderRef } });
  if (!order) return reply(HTTP_OK, { received: true, ignored: true });
  const auth = await authoriseTamaraOrder(cfg, tamaraOrderId, order.reference, order.totalMinor);
  if (!auth.ok) {
    logger.warn("payment.tamara_authorise_failed", { reason: auth.reason });
    return reply(HTTP_OK, { received: true, authorised: false });
  }
  await settleVerifiedBnpl("tamara", auth.orderReference, auth.providerPaymentId, auth.amountMinor, auth.currency);
  return reply(HTTP_OK, { received: true, authorised: true });
}

export async function handleBnplWebhook(request: Request, provider: BnplProvider): Promise<Response> {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!allowWebhookFromIp(ip)) return reply(HTTP_TOO_MANY);
  const raw = await readBodyLimited(request);
  if (raw === null) return reply(HTTP_TOO_LARGE);
  return provider === "tabby" ? processTabbyWebhook(raw) : processTamaraWebhook(request, raw);
}
