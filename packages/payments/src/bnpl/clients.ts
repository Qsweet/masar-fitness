import type { TabbyConfig, TamaraConfig } from "./config";

const HALALA_PER_SAR = 100;
const REQUEST_TIMEOUT_MS = 8_000;
const INSTALMENTS_COUNT = 4;
/** حد `consumer.email` في وثيقة تمارا. الحقل اختياري عندها، فالأطول لا يُرسل ولا يُقص. */
const TAMARA_EMAIL_MAX = 128;
/** `platform` نص حر في وثيقة تمارا، و«web» من أمثلتها. */
const TAMARA_PLATFORM = "web";

export interface BnplPaidHistory {
  readonly count: number;
  readonly firstPaidAt: Date | null;
  readonly lastPaidAt: Date | null;
}

/** المكان الذي تُستلم فيه الخدمة. */
export interface BnplServiceAddress {
  readonly city: string;
  readonly address: string;
  readonly zip: string;
}

export interface BnplCheckoutRequest {
  readonly orderReference: string;
  readonly amountMinor: number;
  readonly currency: "SAR";
  readonly locale: "ar" | "en";
  readonly buyerName: string;
  readonly buyerPhoneE164: string;
  readonly buyerEmail?: string | undefined;
  /** تاريخ إنشاء سجل العميل عندنا. */
  readonly registeredSince: Date;
  /** طلبات العميل المدفوعة عندنا قبل هذا الطلب. */
  readonly paidHistory: BnplPaidHistory;
  /** نوع الجهاز من طلب المتصفح. undefined: لم يُعرف، فلا يُرسل تخمين. */
  readonly isMobile?: boolean | undefined;
  readonly itemTitle: string;
  readonly successUrl: string;
  readonly cancelUrl: string;
  readonly failureUrl: string;
  readonly webhookUrl: string;
  /** لتابي. undefined: خدمة بلا مكان (يلا ستارت)، فلا يُرسل عنوان. */
  readonly serviceAddress?: BnplServiceAddress | undefined;
}

export type BnplSessionResult =
  | {
      readonly ok: true;
      readonly sessionId: string;
      readonly checkoutUrl: string;
      /** معرّف دفعة Tabby (`payment.id`) الذي تُقرأ به حالتها. تمارا لا تفرّق: معرّفها `sessionId`. */
      readonly paymentId?: string | undefined;
    }
  | { readonly ok: false; readonly reason: string };

function sarAmountString(minor: number): string {
  return (minor / HALALA_PER_SAR).toFixed(2);
}

function tabbyPayload(config: TabbyConfig, req: BnplCheckoutRequest) {
  const amountStr = sarAmountString(req.amountMinor);
  return {
    payment: {
      amount: amountStr,
      currency: req.currency,
      description: req.itemTitle,
      buyer: {
        name: req.buyerName,
        phone: req.buyerPhoneE164,
        ...(req.buyerEmail ? { email: req.buyerEmail } : {}),
      },
      buyer_history: {
        registered_since: req.registeredSince.toISOString(),
        loyalty_level: req.paidHistory.count,
      },
      ...(req.serviceAddress === undefined ? {} : { shipping_address: req.serviceAddress }),
      order: {
        reference_id: req.orderReference,
        items: [
          {
            title: req.itemTitle,
            quantity: 1,
            unit_price: amountStr,
            category: "Fitness & Coaching",
          },
        ],
      },
    },
    lang: req.locale,
    merchant_code: config.merchantCode,
    merchant_urls: {
      success: req.successUrl,
      cancel: req.cancelUrl,
      failure: req.failureUrl,
    },
  };
}

interface TabbyCheckoutResponse {
  readonly id?: string;
  readonly payment?: { readonly id?: string };
  readonly configuration?: {
    readonly available_products?: { readonly installments?: { readonly web_url?: string }[] };
  };
}

/** الجلسة من رد Tabby: المعرّف ورابط أول منتج تقسيط، وبغياب أحدهما التقسيط غير متاح لهذا الطلب. */
function tabbySession(json: TabbyCheckoutResponse): BnplSessionResult {
  const url = json.configuration?.available_products?.installments?.[0]?.web_url;
  if (!json.id || !url) return { ok: false, reason: "tabby_unavailable" };
  return { ok: true, sessionId: json.id, checkoutUrl: url, paymentId: json.payment?.id };
}

/** ينشئ جلسة دفع مقسّط عبر Tabby API v2 (4 دفعات بدون فوائد بالريال السعودي). */
export async function createTabbyCheckout(
  config: TabbyConfig,
  req: BnplCheckoutRequest,
  fetcher: typeof fetch = fetch,
): Promise<BnplSessionResult> {
  try {
    const res = await fetcher(`${config.apiBase}/api/v2/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(tabbyPayload(config, req)),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, reason: `tabby_http_${String(res.status)}` };
    return tabbySession((await res.json()) as TabbyCheckoutResponse);
  } catch {
    return { ok: false, reason: "tabby_network_error" };
  }
}

function sarMoney(minor: number) {
  return { amount: Number(sarAmountString(minor)), currency: "SAR" as const };
}

function isTamaraEmail(email: string): boolean {
  return email !== "" && email.length <= TAMARA_EMAIL_MAX;
}

const TAMARA_DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Riyadh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** تواريخ تمارا نص `dd-mm-yyyy`، و`null` لمن لم يدفع عندنا من قبل. */
function tamaraDate(date: Date | null): string | null {
  return date === null ? null : TAMARA_DATE.format(date).replaceAll("/", "-");
}

/** `risk_assessment` إلزامي في وثيقتها. لا تصنيف «عميل مميز» عندنا، فيُرسل false دائمًا. */
function tamaraRisk({ registeredSince, paidHistory }: BnplCheckoutRequest) {
  return {
    is_premium_customer: false,
    account_creation_date: tamaraDate(registeredSince),
    total_order_count: paidHistory.count,
    date_first_paid: tamaraDate(paidHistory.firstPaidAt),
    date_last_paid: tamaraDate(paidHistory.lastPaidAt),
  };
}

/** `tax_amount` صفر: وثيقتها تعرّفه ضريبة تُضاف فوق الأصناف، وضريبتنا مشمولة في السعر (القرار 196). */
function tamaraPayload(req: BnplCheckoutRequest) {
  const total = sarMoney(req.amountMinor);
  const sendEmail = req.buyerEmail !== undefined && isTamaraEmail(req.buyerEmail);
  return {
    order_reference_id: req.orderReference,
    total_amount: total,
    shipping_amount: sarMoney(0),
    tax_amount: sarMoney(0),
    description: req.itemTitle,
    country_code: "SA",
    payment_type: "PAY_BY_INSTALMENTS",
    instalments: INSTALMENTS_COUNT,
    platform: TAMARA_PLATFORM,
    ...(req.isMobile === undefined ? {} : { is_mobile: req.isMobile }),
    locale: req.locale === "ar" ? "ar_SA" : "en_US",
    consumer: {
      first_name: req.buyerName,
      last_name: ".",
      phone_number: req.buyerPhoneE164,
      ...(sendEmail ? { email: req.buyerEmail } : {}),
    },
    risk_assessment: tamaraRisk(req),
    items: [
      {
        reference_id: req.orderReference,
        type: "Digital",
        name: req.itemTitle,
        sku: req.orderReference,
        quantity: 1,
        total_amount: total,
      },
    ],
    merchant_url: {
      success: req.successUrl,
      cancel: req.cancelUrl,
      failure: req.failureUrl,
      notification: req.webhookUrl,
    },
  };
}

/** ينشئ جلسة دفع مقسّط عبر Tamara Checkout API (4 دفعات بالريال السعودي). */
export async function createTamaraCheckout(
  config: TamaraConfig,
  req: BnplCheckoutRequest,
  fetcher: typeof fetch = fetch,
): Promise<BnplSessionResult> {
  const base = config.sandbox ? "https://api-sandbox.tamara.co" : "https://api.tamara.co";
  try {
    const res = await fetcher(`${base}/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(tamaraPayload(req)),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, reason: `tamara_http_${String(res.status)}` };
    const json = (await res.json()) as { order_id?: string; checkout_url?: string };
    if (!json.order_id || !json.checkout_url) return { ok: false, reason: "tamara_unavailable" };
    return { ok: true, sessionId: json.order_id, checkoutUrl: json.checkout_url };
  } catch {
    return { ok: false, reason: "tamara_network_error" };
  }
}
