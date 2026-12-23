import { readWalletSummary } from "@masar/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckoutSteps } from "@/components/checkout/checkout-steps";
import { OrderReview } from "@/components/checkout/order-review";
import { PaymentPanel } from "@/components/checkout/payment-panel";
import { toPaymentPanelView, withPaymentHeadline } from "@/components/checkout/payment-view";
import { toReviewView } from "@/components/checkout/review-view";
import { WalletPayBox } from "@/components/checkout/wallet-pay-box";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { PageEvent } from "@/components/tracking/page-event";
import { PAY_NOTICE_PARAM, orderPath, parsePayNotice } from "@/config/payments";
import { defaultDictionary } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/locales";
import { readAuthenticatedCustomer } from "@/server/account/session";
import { annualPerksNotice } from "@/server/checkout/annual-notice";
import { isCheckoutPreview, requireCheckout } from "@/server/checkout/flag";
import { checkoutMetadata } from "@/server/checkout/metadata";
import { getOrderView } from "@/server/checkout/order-view";
import { getDb } from "@/server/db";
import { getPaymentPanelState } from "@/server/payments/panel";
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

/**
 * مراجعة الطلب برمزه العام (خلف العلم): من اللقطة المختومة فقط، والجوال مقنَّع. رمز غير معروف ⇒ 404.
 * بلا مزوّد دفع مضبوط: لا زر دفع، والخطوة التالية واتساب برقم الطلب كما كانت.
 * مع مزوّد مضبوط: قسم الدفع بحالته المحفوظة. الصفحة لا تفعّل شيئًا ولا تقرأ من المزوّد: التحقق في
 * صفحة العودة والإشعار والمطابقة.
 */
async function resolveWalletBalanceForOrder(orderId: string, isPending: boolean): Promise<number> {
  if (!isPending) return 0;
  const auth = await readAuthenticatedCustomer();
  if (auth === null) return 0;
  const db = getDb();
  const row = await db.order.findUnique({ where: { id: orderId }, select: { customerId: true } });
  if (row?.customerId !== auth.customerId) return 0;
  const summary = await readWalletSummary(db, auth.customerId);
  return summary === null ? 0 : summary.balanceMinor + summary.bonusBalanceMinor;
}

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
  const [{ dictionary, settings }, payment, purchase, walletBalanceMinor, annualNotice] =
    await Promise.all([
      getSiteContent(locale),
      getPaymentPanelState(order),
      purchasePayload(order, locale),
      resolveWalletBalanceForOrder(order.id, order.effectiveStatus === "pending_payment"),
      annualPerksNotice(order),
    ]);
  const contact = settings["club.contact"];
  const review = toReviewView(order, locale, contact);
  const notice = parsePayNotice((await searchParams)[PAY_NOTICE_PARAM]);
  const view = payment === null ? review : withPaymentHeadline(review, payment.state, locale);
  const panel =
    payment === null
      ? null
      : toPaymentPanelView(order, { ...payment, notice }, locale, token, contact);
  const walletBox =
    walletBalanceMinor > 0 ? (
      <WalletPayBox
        token={token}
        locale={locale}
        balanceMinor={walletBalanceMinor}
        orderTotalMinor={order.total.amountMinor}
      />
    ) : null;
  const paymentNode =
    panel === null && walletBox === null ? null : (
      <>
        {walletBox}
        {panel === null ? null : <PaymentPanel view={panel} />}
      </>
    );
  return (
    <PageShell locale={locale} path={orderPath(token)} mobileAction={null}>
      <PageIntro title={view.title} lead={view.lead}>
        <CheckoutSteps current="payment" labels={dictionary.steps} />
      </PageIntro>
      <OrderReview
        view={view}
        labels={dictionary.checkout}
        payment={paymentNode}
        preview={isCheckoutPreview()}
        annualNotice={annualNotice}
      />
      {purchase === null ? null : (
        <PageEvent event="purchase" payload={purchase} onceKey={purchase.eventId} />
      )}
    </PageShell>
  );
}
