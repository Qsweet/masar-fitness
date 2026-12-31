import "server-only";
import { getOrderPaymentSummary } from "@masar/db";
import {
  readMinPaymentMinutes,
  startPayment,
  type BnplBuyerDetails,
  type BnplPaidHistory,
  type BnplServiceAddress,
} from "@masar/payments";
import { allowsInstallments } from "@/config/installments";
import { getDb } from "../db";
import { getSiteContent } from "../content/site-content";
import { getEnv } from "../env";
import { logger } from "../logger";
import { bnplDeps, bnplProvider, readBnplConfig, refreshBeforeStart } from "./bnpl-engine";
import type { BnplProvider } from "./bnpl-settlement";

export interface StartBnplInput {
  readonly orderId: string;
  readonly provider: BnplProvider;
  readonly locale: "ar" | "en";
  readonly returnUrl: string;
  readonly cancelUrl: string;
  /** من طلب المتصفح (`requestIsMobile`). undefined: لم يُعرف. */
  readonly isMobile: boolean | undefined;
}

export type StartBnplResult =
  | { readonly ok: true; readonly url: string }
  /** `blocked`: لا عطل، بل جلسة أخرى مفتوحة، أو طلب لم يعد قابلًا للدفع فتُعرض حالته الفعلية. */
  | { readonly ok: false; readonly blocked?: "session_open" | "order_changed" };

function failed(provider: BnplProvider, reason: string): StartBnplResult {
  logger.warn("payment.bnpl_start_failed", { provider, reason });
  return { ok: false };
}

/** ما دفعه العميل عندنا من قبل (تطلبه تمارا). الطلب الحالي لم يُدفع بعد، فلا يُحسب. */
async function paidHistory(customerId: string): Promise<BnplPaidHistory> {
  const paid = await getDb().order.aggregate({
    where: { customerId, paidAt: { not: null }, refundedAt: null },
    _count: true,
    _min: { paidAt: true },
    _max: { paidAt: true },
  });
  return { count: paid._count, firstPaidAt: paid._min.paidAt, lastPaidAt: paid._max.paidAt };
}

/** عنوان النادي المنشور: الخدمة تُستلم فيه، وتابي يطلب عنوانًا (القرار 197). */
async function serviceAddress(
  { provider, locale }: StartBnplInput,
  isOnline: boolean,
): Promise<BnplServiceAddress | undefined> {
  if (provider !== "tabby" || isOnline) return undefined;
  const contact = (await getSiteContent(locale)).settings["club.contact"];
  return {
    city: contact.locality[locale],
    address: contact.street[locale],
    zip: contact.postalCode,
  };
}

interface OrderTerms {
  readonly firstPaymentMinor: number | null;
  readonly items: readonly { readonly durationMonths: number | null }[];
  readonly digitalEnrollment: { readonly offer: { readonly accessDays: number } } | null;
}

/**
 * القاعدة نفسها التي تعرض الأزرار (القرار 198)، فنموذج معدَّل لا يقسّط مدة أخرى. جلسة فُتحت عند المزوّد
 * نفسه قبل القاعدة تُكمَل: هي تحجب البطاقة ما دامت حيّة.
 */
async function mayPayInInstallments(
  { orderId, provider }: StartBnplInput,
  { items, digitalEnrollment, firstPaymentMinor }: OrderTerms,
): Promise<boolean> {
  // الدفعة الأولى من تقسيط النادي لا تُقسَّط عند غيره (القرار 220)
  if (firstPaymentMinor !== null) return false;
  const months = items.map((item) => ({ paidMonths: item.durationMonths }));
  if (allowsInstallments([...months, { accessDays: digitalEnrollment?.offer.accessDays }])) {
    return true;
  }
  const { liveAttempt } = await getOrderPaymentSummary(getDb(), orderId);
  if (liveAttempt?.provider === provider) return true;
  logger.warn("payment.bnpl_term_refused", { provider });
  return false;
}

async function loadBuyer(input: StartBnplInput): Promise<BnplBuyerDetails | null> {
  const order = await getDb().order.findUnique({
    where: { id: input.orderId },
    include: {
      items: { orderBy: { position: "asc" } },
      customer: true,
      digitalEnrollment: { include: { offer: { select: { accessDays: true } } } },
      serviceEntitlements: { select: { private: true } },
    },
  });
  if (order?.status !== "pending_payment" || order.currency !== "SAR") {
    return null;
  }
  if (!(await mayPayInInstallments(input, order))) {
    return null;
  }
  const isPrivate = order.serviceEntitlements.some((entitlement) => entitlement.private);
  return {
    locale: input.locale,
    buyerName: order.customerName,
    buyerPhoneE164: order.customerPhoneE164,
    // بريد يلا ستارت على اشتراكه الرقمي. طلب نادٍ سابق للقرار 141 بلا بريد يبقى يُدفع بلا حقل
    buyerEmail: order.customerEmail ?? order.digitalEnrollment?.email,
    registeredSince: order.customer.createdAt,
    paidHistory: await paidHistory(order.customerId),
    isMobile: input.isMobile,
    // خدمة خاصة (القرار 173): مرجع الطلب بدل الاسم، فلا يصل مزوّد التقسيط اسم يدل على حالة صحية
    itemTitle: isPrivate ? order.reference : (order.items[0]?.nameAr ?? order.reference),
    serviceAddress: await serviceAddress(input, order.digitalEnrollment !== null),
    webhookUrl: `${getEnv().SITE_URL}/api/payments/webhooks/${input.provider}`,
  };
}

/**
 * يبدأ دفعًا بالتقسيط عبر المحرك نفسه (`startPayment`): صف محاولة تحت قفل الطلب بمبلغه بالهللة، ثم
 * جلسة المزوّد، ثم `pending`. المحاولة الحيّة تحجب المحفظة والبطاقة والدفع اليدوي وإنهاء الطلب.
 */
export async function startBnplPayment(input: StartBnplInput): Promise<StartBnplResult> {
  const cfg = readBnplConfig();
  const buyer = await loadBuyer(input);
  if (buyer === null) {
    return { ok: false };
  }
  const provider = bnplProvider(cfg, input.provider, buyer);
  if (provider === null) {
    return failed(input.provider, `${input.provider}_disabled`);
  }
  const minPaymentMinutes = readMinPaymentMinutes(process.env);
  if (minPaymentMinutes === null) {
    logger.error("payment.bnpl_config_invalid", { variable: "PAYMENTS_MIN_PAYMENT_MINUTES" });
    return failed(input.provider, "min_payment_minutes_missing");
  }
  await refreshBeforeStart(input.orderId, input.provider);
  // التحديث قد يجد الطلب مدفوعًا، أو جلسة قديمة انتهت فلا تُفتح بدلها جلسة لمدة لا تُقسَّط
  if ((await loadBuyer(input)) === null) {
    return { ok: false, blocked: "order_changed" };
  }
  const started = await startPayment(
    { ...bnplDeps(provider), minPaymentMinutes },
    {
      orderId: input.orderId,
      describe: (reference) => reference,
      successUrl: input.returnUrl,
      backUrl: input.cancelUrl,
    },
  );
  if (started.ok) {
    // لا صفحة تُعرض الآن: صفحة العودة تقرأ الحالة من المزوّد ثم تعرض الطلب
    const { value } = started;
    return { ok: true, url: value.kind === "redirect" ? value.url : input.returnUrl };
  }
  const { reason } = started.error;
  if (reason === "payment.attempt_in_progress") {
    return { ok: false, blocked: "session_open" };
  }
  return reason === "order.not_payable"
    ? { ok: false, blocked: "order_changed" }
    : failed(input.provider, reason);
}
