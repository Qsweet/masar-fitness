/**
 * محوّلا تابي وتمارا على منفذ المزوّد نفسه الذي يستعمله Moyasar: المحاولة والتسوية والمطابقة والحوادث
 * كلها في المحرك. مرجع الجلسة المحفوظ هو المعرّف الذي تُقرأ به الحالة: `payment.id` عند تابي،
 * و`order_id` عند تمارا، وهو نفسه معرّف الدفعة المكتوب على الطلب.
 */
import { err, ok, type ProviderMode, type Result } from "@masar/domain";
import {
  ProviderError,
  type BoundSession,
  type HostedPayment,
  type HostedPaymentRequest,
  type PaymentProvider,
  type SessionView,
} from "../port";
import {
  createTabbyCheckout,
  createTamaraCheckout,
  type BnplCheckoutRequest,
  type BnplSessionResult,
} from "./clients";
import type { TabbyConfig, TamaraConfig } from "./config";
import type { BnplVerifyResult } from "./result";
import {
  afterCompletion,
  blockedCompletion,
  readFailure,
  toSessionView,
  type BnplReading,
} from "./session-view";
import { TABBY_PROVIDER_ID, tabbyReading } from "./tabby-reading";
import { TAMARA_PROVIDER_ID, tamaraReading } from "./tamara-reading";
import { authoriseTamaraOrder, fetchTamaraOrder } from "./tamara-verify";
import { fetchTabbyPayment, verifyAndCaptureTabbyPayment } from "./verify";

/** ما يلزم التقسيط لبدء جلسة زيادةً على طلب المحرك: بيانات المشتري لا تمر بالمحاولة ولا بسجلها. */
export type BnplBuyerDetails = Pick<
  BnplCheckoutRequest,
  | "locale"
  | "buyerName"
  | "buyerPhoneE164"
  | "buyerEmail"
  | "registeredSince"
  | "paidHistory"
  | "isMobile"
  | "itemTitle"
  | "webhookUrl"
  | "serviceAddress"
>;

export interface BnplAdapterOptions {
  readonly fetch: typeof fetch;
  /** يلزم للبدء وحده. المزامنة والمطابقة بلا بيانات مشترٍ. */
  readonly buyer?: BnplBuyerDetails;
}

interface BnplOperations {
  readonly id: string;
  readonly mode: ProviderMode;
  readonly open: (request: BnplCheckoutRequest) => Promise<BnplSessionResult>;
  /** المعرّف الذي تُقرأ به الحالة من رد الإنشاء، أو undefined إن غاب. */
  readonly reference: (session: Extract<BnplSessionResult, { ok: true }>) => string | undefined;
  readonly read: (reference: string) => Promise<Result<BnplReading, ProviderError>>;
  readonly complete: (session: BoundSession) => Promise<BnplVerifyResult>;
}

const SERVER_ERROR_REASON = /_http_5\d\d$/u;
const TABBY_TEST_KEY_PREFIX = "sk_test_";

function openFailure(reason: string): ProviderError {
  const unknownOutcome = reason.endsWith("_network_error") || SERVER_ERROR_REASON.test(reason);
  return new ProviderError(unknownOutcome ? "unreachable" : "rejected", { code: reason });
}

function isHttps(url: string): boolean {
  return URL.canParse(url) && new URL(url).protocol === "https:";
}

async function openSession(
  operations: BnplOperations,
  buyer: BnplBuyerDetails | undefined,
  request: HostedPaymentRequest,
): Promise<Result<HostedPayment, ProviderError>> {
  if (buyer === undefined || request.currency !== "SAR") {
    return err(new ProviderError("rejected", { code: "bnpl_checkout_details_missing" }));
  }
  const session = await operations.open({
    ...buyer,
    orderReference: request.orderReference,
    amountMinor: request.amountMinor,
    currency: "SAR",
    successUrl: request.successUrl,
    cancelUrl: request.backUrl,
    failureUrl: request.backUrl,
  });
  if (!session.ok) {
    return err(openFailure(session.reason));
  }
  const sessionId = operations.reference(session);
  if (sessionId === undefined || !isHttps(session.checkoutUrl)) {
    // بلا مرجع تُقرأ به الحالة لا يمكن تتبّع الدفع: لا يُرسل العميل إلى صفحة لا نراها
    return err(new ProviderError("malformed_response", { code: "bnpl_session_untrackable" }));
  }
  const redirectUrl = session.checkoutUrl;
  return ok({ sessionId, redirectUrl, resumeUrl: redirectUrl, rawStatus: "created" });
}

/** يقرأ، ثم يكمل الدفعة الموافَق عليها إن جازت (الدوال نفسها التي تطابق المرجع والمبلغ قبل التحصيل). */
async function syncBound(
  operations: BnplOperations,
  bound: BoundSession,
): Promise<Result<SessionView, ProviderError>> {
  const read = await operations.read(bound.sessionId);
  if (!read.ok) {
    return read;
  }
  const reading = read.value;
  const { payment } = reading;
  const bindable =
    reading.orderReference === bound.orderReference && reading.mode === operations.mode;
  if (payment?.state !== "authorized" || !bindable) {
    return ok(toSessionView(reading, bound));
  }
  if (!bound.mayComplete) {
    return ok(toSessionView(blockedCompletion(reading), bound));
  }
  const result = await operations.complete(bound);
  const completed = afterCompletion(reading, result);
  return completed === null && !result.ok
    ? err(readFailure(result))
    : ok(toSessionView(completed ?? reading, bound));
}

function unsupported(code: string): Promise<Result<never, ProviderError>> {
  return Promise.resolve(err(new ProviderError("needs_sandbox_verification", { code })));
}

function createAdapter(operations: BnplOperations, options: BnplAdapterOptions): PaymentProvider {
  return {
    id: operations.id,
    mode: operations.mode,
    createHostedPayment: (request) => openSession(operations, options.buyer, request),
    async fetchSession(sessionId) {
      const read = await operations.read(sessionId);
      return read.ok ? ok(toSessionView(read.value, null)) : read;
    },
    syncSession: (session) => syncBound(operations, session),
    fetchPaymentSession: (paymentId) => Promise.resolve(ok(paymentId)),
    // لا إلغاء موثقًا لجلسة شراء إلكترونية لم تكتمل: تنتهي عند المزوّد بمهلتها، والمحاولة حيّة حتى ذلك
    cancelSession: () => unsupported("bnpl_cancel_session"),
    findSessionsForAttempt: () => unsupported("bnpl_find_sessions"),
    // توثيق إشعار التقسيط بالترويسة أو JWT لا بالجسم، وهو في طبقة الويب قبل المحرك
    parseNotification: () => err("unauthenticated"),
  };
}

export function createTabbyProvider(
  config: TabbyConfig,
  options: BnplAdapterOptions,
): PaymentProvider {
  const mode: ProviderMode = config.secretKey.startsWith(TABBY_TEST_KEY_PREFIX) ? "test" : "live";
  const operations: BnplOperations = {
    id: TABBY_PROVIDER_ID,
    mode,
    open: (request) => createTabbyCheckout(config, request, options.fetch),
    reference: (session) => session.paymentId,
    async read(reference) {
      const read = await fetchTabbyPayment(config, reference, options.fetch);
      return read.ok
        ? ok(tabbyReading(read.snapshot, reference, mode))
        : err(readFailure(read.failure));
    },
    complete: (bound) =>
      verifyAndCaptureTabbyPayment(
        config,
        bound.sessionId,
        (reference) =>
          Promise.resolve(
            reference === bound.orderReference
              ? {
                  reference,
                  amountMinor: bound.amountMinor,
                  currency: bound.currency,
                  payable: bound.mayComplete,
                }
              : null,
          ),
        options.fetch,
      ),
  };
  return createAdapter(operations, options);
}

export function createTamaraProvider(
  config: TamaraConfig,
  options: BnplAdapterOptions,
): PaymentProvider {
  const mode: ProviderMode = config.sandbox ? "test" : "live";
  const operations: BnplOperations = {
    id: TAMARA_PROVIDER_ID,
    mode,
    open: (request) => createTamaraCheckout(config, request, options.fetch),
    reference: (session) => session.sessionId,
    async read(reference) {
      const read = await fetchTamaraOrder(config, reference, options.fetch);
      if (!read.ok) return err(readFailure(read.failure));
      const reading = tamaraReading(read.data, reference, mode);
      return reading === null
        ? err(new ProviderError("malformed_response", { code: "tamara_order_id_mismatch" }))
        : ok(reading);
    },
    complete: (bound) =>
      authoriseTamaraOrder(
        config,
        bound.sessionId,
        bound.orderReference,
        bound.amountMinor,
        options.fetch,
      ),
  };
  return createAdapter(operations, options);
}
