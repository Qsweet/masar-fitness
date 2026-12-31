import type { OrderView } from "@masar/db";
import { allowsInstallments } from "@/config/installments";
import type { PaymentDisplayState } from "@masar/domain";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { orderReturnPath, type PayMethod, type PayNotice } from "@/config/payments";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyText } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";
import type { ReviewView } from "./review-view";

/** الحالات التي يعرض لها قسم الدفع شيئًا غير «الخطوة التالية» القائمة. */
export type PanelState = Extract<PaymentDisplayState, "pay" | "resume" | "verifying" | "review">;

const PANEL_STATES: readonly PaymentDisplayState[] = ["pay", "resume", "verifying", "review"];

export interface PaymentPanelInput {
  readonly state: PaymentDisplayState;
  readonly retrying: boolean;
  readonly demo: boolean;
  readonly notice: PayNotice | null;
  readonly liveMethod?: PayMethod | null;
}

export interface PaymentPanelView {
  readonly state: PanelState;
  readonly title: string;
  readonly lead: string;
  /** زر يبدأ الدفع أو يكمله (POST)، أو null حين لا دفع ممكن من عندنا. */
  readonly payLabel: string | null;
  /** الطريقة التي يرسلها الزر الأساسي: مزوّد الجلسة المفتوحة عند الإكمال، وإلا البطاقات. */
  readonly payMethod: PayMethod;
  /** رابط صفحة العودة التي تتحقق من الدفع ثم تعرض الحالة. */
  readonly refresh: { readonly href: string; readonly label: string } | null;
  /** في كل حالة: طلب لم يُدفع بلا زر محادثة عائم. */
  readonly whatsapp: { readonly href: string; readonly label: string };
  /** تنبيه بعد محاولة بدء لم تنجح، أو أن المحاولة السابقة لم تكتمل. */
  readonly notice: string | null;
  readonly demoNotice: string | null;
  /** هل يُعرض التقسيط لهذا الطلب (القرار 198). */
  readonly installments: boolean;
  readonly token: string;
  readonly locale: Locale;
}

function isPanelState(state: PaymentDisplayState): state is PanelState {
  return PANEL_STATES.includes(state);
}

interface StateTexts {
  readonly lead: string;
  readonly payLabel: string | null;
  readonly refreshable: boolean;
}

function stateTexts(state: PanelState, locale: Locale): StateTexts {
  const { panel } = defaultDictionary(locale).onlinePayment;
  const texts: Record<PanelState, StateTexts> = {
    pay: { lead: panel.payLead, payLabel: panel.pay, refreshable: false },
    resume: { lead: panel.resumeLead, payLabel: panel.resume, refreshable: true },
    verifying: { lead: panel.verifyingLead, payLabel: null, refreshable: true },
    review: { lead: panel.reviewLead, payLabel: null, refreshable: false },
  };
  return texts[state];
}

function noticeText(input: PaymentPanelInput, state: PanelState, locale: Locale): string | null {
  const { panel } = defaultDictionary(locale).onlinePayment;
  if (state === "resume" && input.notice === "session_open") {
    const provider = panel.providers[input.liveMethod ?? "moyasar"];
    return fill(panel.notices.session_open, { provider });
  }
  // الجلسة انتهت بين التوجيه والعرض: «جلسة مفتوحة» لم تعد صحيحة
  if (state !== "pay" || input.notice === "session_open") {
    return null;
  }
  if (input.notice !== null) {
    return panel.notices[input.notice];
  }
  return input.retrying ? panel.retryNotice : null;
}

/** جلسة تقسيط مفتوحة تُسمّى في زر الإكمال: الطريقة الأخرى مرفوضة ما دامت حيّة. */
function payLabelOf(label: string | null, method: PayMethod, locale: Locale): string | null {
  const { panel } = defaultDictionary(locale).onlinePayment;
  return label === null || method === "moyasar"
    ? label
    : fill(panel.resumeWith, { provider: panel.providers[method] });
}

/** الطلب المقسَّط يُدفع منه الآن دفعته الأولى وحدها، وبالبطاقة (القرار 220). */
function isPartPayment({ dueNow, total }: OrderView): boolean {
  return dueNow.amountMinor !== total.amountMinor;
}

function startLabel(order: OrderView, locale: Locale): string {
  const { installments, onlinePayment } = defaultDictionary(locale);
  return isPartPayment(order)
    ? fill(installments.order.pay, { amount: moneyText(order.dueNow, locale) })
    : onlinePayment.panel.pay;
}

/**
 * قسم الدفع في صفحة الطلب، أو null للحالات التي تبقى فيها «الخطوة التالية» كما هي (مدفوع، منتهٍ،
 * مغلق، أو دفع لا يمكن بدؤه الآن). كل نص من القاموس، ولا وعد عن استرداد.
 */
export function toPaymentPanelView(
  order: OrderView,
  input: PaymentPanelInput,
  locale: Locale,
  token: string,
  contact: ClubContact,
): PaymentPanelView | null {
  const { state } = input;
  if (!isPanelState(state)) {
    return null;
  }
  const { panel } = defaultDictionary(locale).onlinePayment;
  const texts = stateTexts(state, locale);
  const payMethod = state === "resume" ? (input.liveMethod ?? "moyasar") : "moyasar";
  const refreshHref = localizedPath(locale, orderReturnPath(token));
  const whatsappHref = whatsappUrl(
    contact,
    fill(panel.whatsappMessage, { reference: order.reference }),
  );
  return {
    state,
    title: panel.title,
    lead: texts.lead,
    payLabel:
      state === "pay" ? startLabel(order, locale) : payLabelOf(texts.payLabel, payMethod, locale),
    payMethod,
    refresh: texts.refreshable ? { href: refreshHref, label: panel.refresh } : null,
    whatsapp: { href: whatsappHref, label: panel.whatsapp },
    notice: noticeText(input, state, locale),
    demoNotice: input.demo ? panel.demoNotice : null,
    installments: !isPartPayment(order) && allowsInstallments(order.items),
    token,
    locale,
  };
}

/**
 * عنوان الصفحة وحالتها حين يكون للدفع كلمة: الطلب المعلّق الفائتة مهلته وله محاولة حيّة «نتحقق من
 * دفعتك» لا «انتهت المهلة»، والحادثة المفتوحة «قيد المراجعة». غير ذلك تبقى نصوص المراجعة كما هي.
 */
export function withPaymentHeadline(
  review: ReviewView,
  state: PaymentDisplayState,
  locale: Locale,
): ReviewView {
  const { headline, statuses } = defaultDictionary(locale).onlinePayment;
  if (state === "pay" || state === "resume") {
    return { ...review, lead: headline.payLead };
  }
  if (state === "verifying") {
    return {
      ...review,
      title: headline.verifyingTitle,
      lead: headline.verifyingLead,
      statusText: statuses.verifying,
      deadline: undefined,
    };
  }
  if (state === "review") {
    return {
      ...review,
      title: headline.reviewTitle,
      lead: headline.reviewLead,
      statusText: statuses.review,
      deadline: undefined,
    };
  }
  return review;
}
