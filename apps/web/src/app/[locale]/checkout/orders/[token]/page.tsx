import type { OrderView } from "@masar/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckoutSteps } from "@/components/checkout/checkout-steps";
import { OrderPlanPanel } from "@/components/installments/order-plan";
import { OrderReview } from "@/components/checkout/order-review";
import { PaymentPanel } from "@/components/checkout/payment-panel";
import { toPaymentPanelView, withPaymentHeadline } from "@/components/checkout/payment-view";
import { toReviewView } from "@/components/checkout/review-view";
import { WalletPayBox } from "@/components/checkout/wallet-pay-box";
import { orderServiceView } from "@/components/services/order-service";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { PageEvent } from "@/components/tracking/page-event";
import {
  PAY_NOTICE_PARAM,
  orderContractPath,
  orderPath,
  hasSignedNotice,
  parsePayNotice,
  type PayNotice,
} from "@/config/payments";
import { parseBookingQuery, type BookingQuery } from "@/config/service-booking";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { annualPerksNotice } from "@/server/checkout/annual-notice";
import { isCheckoutPreview, requireCheckout } from "@/server/checkout/flag";
import { checkoutMetadata } from "@/server/checkout/metadata";
import { getOrderView } from "@/server/checkout/order-view";
import { walletBalanceForOrder } from "@/server/checkout/wallet-balance";
import { getOrderContract } from "@/server/contract/signed";
import { orderPlan, type OrderPlan } from "@/server/installments-order";
import { getPaymentPanelState } from "@/server/payments/panel";
import { getMyServices, getOrderService, serviceAccess } from "@/server/services/my-services";
import { getSiteContent } from "@/server/content/site-content";
import { purchasePayload } from "@/server/tracking/purchase-event";

type Props = PageProps<"/[locale]/checkout/orders/[token]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  requireCheckout();
  const { locale } = await params;
  return isLocale(locale)
    ? checkoutMetadata(defaultDictionary(locale).checkout.meta.orderTitle)
    : {};
}

/** جلسات الطلب المدفوع برمزه؛ null قبل الدفع أو والعلم مغلق. */
async function orderSessions(token: string, query: BookingQuery) {
  return getMyServices(await serviceAccess(token), query.service);
}

/** رصيد المحفظة يُعرض لطلب ما زال بانتظار الدفع وحده. */
function pendingWalletBalance(order: OrderView): Promise<number> {
  return order.effectiveStatus === "pending_payment"
    ? walletBalanceForOrder(order.id)
    : Promise.resolve(0);
}

/** رابط نسخة العقد لطلب وُقّع معه عقد، وإلا null. `notice`: عاد نموذجه بتوقيع آخر، فيُقال إنه قائم وباسم من وُقّع. */
async function contractPart(orderId: string, token: string, locale: Locale, returned: boolean) {
  const signed = await getOrderContract(orderId);
  if (signed === null) {
    return null;
  }
  const { copy, existing } = defaultDictionary(locale).contract;
  return {
    href: localizedPath(locale, orderContractPath(token)),
    label: copy.open,
    notice: returned
      ? { text: fill(existing.notice, { name: signed.signerName }), contact: existing.contact }
      : null,
  };
}

interface PaymentSection {
  readonly order: OrderView;
  readonly panel: ReturnType<typeof toPaymentPanelView> | null;
  readonly token: string;
  readonly locale: Locale;
  readonly walletBalanceMinor: number;
  readonly plan: OrderPlan | null;
  readonly notice: PayNotice | null;
}

/** الدفع من المحفظة ثم قسم المزوّد ثم دفعات الطلب المقسَّط (القرار 220)؛ null حين لا شيء منها. */
function paymentSection(section: PaymentSection) {
  const { order, panel, token, locale, walletBalanceMinor, plan, notice } = section;
  if (panel === null && walletBalanceMinor <= 0 && plan === null) {
    return null;
  }
  const { notices, providers } = defaultDictionary(locale).onlinePayment.panel;
  const planNotice =
    panel !== null || notice === null
      ? null
      : fill(notices[notice], { provider: providers.moyasar });
  return (
    <>
      {walletBalanceMinor > 0 ? (
        <WalletPayBox
          token={token}
          locale={locale}
          balanceMinor={walletBalanceMinor}
          orderTotalMinor={order.total.amountMinor}
        />
      ) : null}
      {panel === null ? null : <PaymentPanel view={panel} />}
      {plan === null ? null : (
        <OrderPlanPanel view={plan} token={token} locale={locale} notice={planNotice} />
      )}
    </>
  );
}

/**
 * مراجعة الطلب برمزه العام (خلف العلم): من اللقطة المختومة فقط، والجوال مقنَّع. رمز غير معروف ⇒ 404.
 * بلا مزوّد دفع مضبوط: لا زر دفع، والخطوة التالية واتساب برقم الطلب كما كانت.
 * مع مزوّد مضبوط: قسم الدفع بحالته المحفوظة. الصفحة لا تفعّل شيئًا ولا تقرأ من المزوّد: التحقق في
 * صفحة العودة والإشعار والمطابقة.
 */
export default async function OrderPage({ params, searchParams }: Props) {
  requireCheckout();
  const { locale, token } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const order = await getOrderView(token);
  if (order === undefined) {
    notFound();
  }
  const [service, plan] = await Promise.all([getOrderService(order.id), orderPlan(order.id)]);
  const search = await searchParams;
  const query = parseBookingQuery(search);
  const [{ dictionary, settings }, sessions, payment, purchase, walletBalanceMinor, annualNotice] =
    await Promise.all([
      getSiteContent(locale),
      service === null ? null : orderSessions(token, query),
      getPaymentPanelState(order),
      purchasePayload(order, { locale, privateOrder: service?.private === true }),
      pendingWalletBalance(order),
      annualPerksNotice(order),
    ]);
  const contact = settings["club.contact"];
  const review = toReviewView(order, locale, contact);
  const notice = parsePayNotice(search[PAY_NOTICE_PARAM]);
  const view = payment === null ? review : withPaymentHeadline(review, payment.state, locale);
  const panel =
    payment === null
      ? null
      : toPaymentPanelView(order, { ...payment, notice }, locale, token, contact);
  return (
    <PageShell
      locale={locale}
      path={orderPath(token)}
      mobileAction={null}
      // العائم يغطي حالة الطلب ومهلته وزر الدفع؛ وواتساب برقم الطلب داخل قسم الدفع
      floatingChat={panel === null}
    >
      <PageIntro title={view.title} lead={view.lead}>
        <CheckoutSteps current="payment" labels={dictionary.steps} />
      </PageIntro>
      <OrderReview
        view={view}
        labels={dictionary.checkout}
        payment={paymentSection({
          ...{ order, panel, token, locale, walletBalanceMinor, plan, notice },
        })}
        preview={isCheckoutPreview()}
        annualNotice={annualNotice}
        contract={await contractPart(order.id, token, locale, hasSignedNotice(search))}
        service={orderServiceView({ order, service, sessions, locale, token, query, contact })}
      />
      {purchase === null ? null : (
        <PageEvent event="purchase" payload={purchase} onceKey={purchase.eventId} />
      )}
    </PageShell>
  );
}
