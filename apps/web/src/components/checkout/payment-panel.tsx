import { bnplAvailability, type BnplAvailability } from "@masar/payments";
import { ButtonLink, buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import { defaultDictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { payOrder } from "@/server/payments/actions";
import { MethodChoice } from "./method-choice";
import { toPayView } from "./pay-view";
import type { PaymentPanelView } from "./payment-view";
import { PendingSubmit } from "./pending-submit";
import reviewStyles from "./order-review.module.css";
import styles from "./payment-panel.module.css";

interface PaymentPanelProps {
  readonly view: PaymentPanelView;
}

function panelBnpl({ installments }: PaymentPanelView): BnplAvailability {
  return installments ? bnplAvailability(process.env) : { tabby: false, tamara: false };
}

/** البدء: الطريقة المختارة داخل النموذج نفسه، فالزر يفتحها هي. */
function StartPaymentForm({ view }: PaymentPanelProps) {
  const { paymentSelector, onlinePayment, checkout } = defaultDictionary(view.locale);
  const pay = toPayView(panelBnpl(view), { paymentSelector, onlinePayment });
  return (
    <form action={payOrder} className={cx(styles.actions, styles.start)}>
      <input type="hidden" name="token" value={view.token} />
      <input type="hidden" name="locale" value={view.locale} />
      <MethodChoice view={pay} selected="moyasar" />
      <PendingSubmit
        className={buttonClass("primary", true)}
        pendingLabel={checkout.form.pay.pending}
        testId="pay-now"
      >
        <Icon name="lock" />
        <span>{view.payLabel}</span>
        <Icon name="arrow" />
      </PendingSubmit>
    </form>
  );
}

/** الإكمال: زر مزوّد الجلسة المفتوحة أولًا، ثم بقية الطرق لمن انتهت جلسته. */
function ResumePaymentForm({ view }: PaymentPanelProps) {
  const bnpl = panelBnpl(view);
  const isAr = view.locale === "ar";
  const { onlinePayment, checkout } = defaultDictionary(view.locale);
  const pendingLabel = checkout.form.pay.pending;
  const other = { className: buttonClass("outline", true), pendingLabel };
  return (
    <form action={payOrder} className={styles.actions}>
      <input type="hidden" name="token" value={view.token} />
      <input type="hidden" name="locale" value={view.locale} />
      <PendingSubmit
        method={view.payMethod}
        className={buttonClass("primary", true)}
        pendingLabel={pendingLabel}
        testId="pay-now"
      >
        <Icon name="lock" />
        <span>{view.payLabel}</span>
        <Icon name="arrow" />
      </PendingSubmit>
      {view.payMethod !== "moyasar" && (
        <PendingSubmit method="moyasar" {...other}>
          <span>{onlinePayment.panel.payByCard}</span>
        </PendingSubmit>
      )}
      {bnpl.tabby && view.payMethod !== "tabby" && (
        <PendingSubmit method="tabby" {...other}>
          <span>{isAr ? "قسّطها على 4 دفعات عبر تابي (Tabby)" : "Split in 4 with Tabby"}</span>
        </PendingSubmit>
      )}
      {bnpl.tamara && view.payMethod !== "tamara" && (
        <PendingSubmit method="tamara" {...other}>
          <span>{isAr ? "قسّطها على 4 دفعات عبر تمارا (Tamara)" : "Split in 4 with Tamara"}</span>
        </PendingSubmit>
      )}
      <PaymentBrandLogos showTabby={bnpl.tabby} showTamara={bnpl.tamara} />
    </form>
  );
}

/**
 * قسم الدفع في صفحة الطلب (يُعرض فقط حين يُضبط مزوّد والشراء مفتوح). نموذج POST عادي يعمل بلا
 * JavaScript: الخادم ينشئ المحاولة ويوجّه إلى صفحة المزوّد المستضافة. لا حقل بطاقة في صفحاتنا.
 */
export function PaymentPanel({ view }: PaymentPanelProps) {
  const starting = view.state === "pay";
  return (
    <section aria-label={view.title} className={reviewStyles.panel}>
      {starting ? null : <h2 className={reviewStyles.panelTitle}>{view.title}</h2>}
      {view.demoNotice !== null && <p className={styles.demo}>{view.demoNotice}</p>}
      {view.notice !== null && (
        <p role="status" className={styles.notice}>
          {view.notice}
        </p>
      )}
      {starting ? <StartPaymentForm view={view} /> : <p>{view.lead}</p>}
      <div className={styles.actions}>
        {!starting && view.payLabel !== null && <ResumePaymentForm view={view} />}
        {view.refresh !== null && (
          <ButtonLink href={view.refresh.href} variant="outline" external block>
            {view.refresh.label}
          </ButtonLink>
        )}
        <ButtonLink
          href={view.whatsapp.href}
          variant={view.state === "review" ? "primary" : "outline"}
          external
          block
        >
          {view.whatsapp.label}
        </ButtonLink>
      </div>
    </section>
  );
}
