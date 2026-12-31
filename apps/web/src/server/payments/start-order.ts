import "server-only";
import type { OrderView } from "@masar/db";
import { FAKE_PROVIDER_ID, startPayment } from "@masar/payments";
import {
  PAY_NOTICE_PARAM,
  orderPath,
  orderReturnPath,
  type PayMethod,
  type PayNotice,
} from "@/config/payments";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import { guardCheckout } from "../checkout/failure";
import { requestIp } from "../checkout/throttle";
import { getEnv } from "../env";
import { refreshBeforeStart } from "./bnpl-engine";
import type { BnplProvider } from "./bnpl-settlement";
import { startBnplPayment } from "./bnpl-start";
import { requestIsMobile } from "./request-device";
import type { PaymentRuntime } from "./runtime";
import { allowPaymentStart, allowPaymentStartGlobally } from "./throttle";

export interface OrderPaymentStart {
  readonly payments: PaymentRuntime;
  readonly order: OrderView;
  readonly locale: Locale;
  readonly token: string;
  readonly method: PayMethod;
  /** ترتيب القسط المدفوع من خطة الطلب (القرار 220)، بالبطاقة وحدها. */
  readonly installment?: number;
}

function noticePath(locale: Locale, token: string, notice: PayNotice): string {
  return `${localizedPath(locale, orderPath(token))}?${PAY_NOTICE_PARAM}=${notice}`;
}

/** الطلب لم يعد قابلًا للدفع، أو لم يبقَ وقت: صفحة الطلب تعرض حالته الفعلية بلا تنبيه. */
function startFailurePath(locale: Locale, token: string, reason: string): string {
  if (reason === "payment.provider_unavailable") return noticePath(locale, token, "failed");
  if (reason === "payment.attempt_in_progress") return noticePath(locale, token, "session_open");
  if (reason === "installments.open_plan") return noticePath(locale, token, "open_plan");
  return localizedPath(locale, orderPath(token));
}

async function bnplTarget(
  start: OrderPaymentStart,
  provider: BnplProvider,
  returnUrl: string,
): Promise<string> {
  const { order, locale, token } = start;
  const cancelUrl = `${getEnv().SITE_URL}${localizedPath(locale, orderPath(token))}`;
  const isMobile = await requestIsMobile();
  const target = { orderId: order.id, locale, returnUrl, cancelUrl, isMobile };
  const bnpl = await startBnplPayment({ ...target, provider });
  if (bnpl.ok) return bnpl.url;
  if (bnpl.blocked === "session_open") return noticePath(locale, token, "session_open");
  if (bnpl.blocked === "order_changed") return localizedPath(locale, orderPath(token));
  return noticePath(locale, token, "failed");
}

async function cardTarget(start: OrderPaymentStart, returnUrl: string): Promise<string> {
  const { payments, order, locale, token, installment } = start;
  await refreshBeforeStart(order.id, payments.deps.provider.id);
  const template = defaultDictionary(order.locale).onlinePayment.providerDescription;
  const started = await guardCheckout("payment.start_failed", () =>
    startPayment(payments.deps, {
      orderId: order.id,
      installment,
      describe: (reference) => fill(template, { reference }),
      successUrl: returnUrl,
      backUrl: returnUrl,
    }),
  );
  if (!started.ok) {
    return startFailurePath(locale, token, started.error.reason);
  }
  return started.value.kind === "redirect"
    ? started.value.url
    : localizedPath(locale, orderReturnPath(token));
}

/** حد العنوان لبدء الدفع، والسقف العام مع مزوّد حقيقي: كل بدء قد يستدعي المزوّد. */
export async function allowOrderPaymentStart(payments: PaymentRuntime): Promise<boolean> {
  const real = payments.deps.provider.id !== FAKE_PROVIDER_ID;
  return allowPaymentStart(await requestIp()) && (!real || allowPaymentStartGlobally());
}

/** صفحة الطلب بتنبيه «محاولات كثيرة»: الطلب قائم ويُدفع منها بعد انقضاء النافذة. */
export function throttledOrderPath(locale: Locale, token: string): string {
  return noticePath(locale, token, "throttled");
}

/**
 * وجهة العميل بعد بدء الدفع لطلب قائم: صفحة المزوّد المستضافة، أو صفحة الطلب بتنبيهها حين لا يبدأ الدفع.
 * التقسيط إن اختير، وإلا محاولة البطاقة. مصدر واحد لزر صفحة الطلب ولزر «ادفع» في صفحة الشراء
 * (القرار 176). لا تحويل هنا: الوجهة نص، والحد يفحصه المنادي قبلها (`allowOrderPaymentStart`).
 */
export async function orderPaymentTarget(start: OrderPaymentStart): Promise<string> {
  const { locale, token, method } = start;
  const returnUrl = `${getEnv().SITE_URL}${localizedPath(locale, orderReturnPath(token))}`;
  return method === "moyasar" || start.installment !== undefined
    ? cardTarget(start, returnUrl)
    : bnplTarget(start, method, returnUrl);
}
