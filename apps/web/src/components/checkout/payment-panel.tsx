import { bnplAvailability, type BnplAvailability } from "@masar/payments";
import { ButtonLink, buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import { defaultDictionary } from "@/i18n/dictionaries";
import { payOrder } from "@/server/payments/actions";
import { PaymentMethodPicker } from "./payment-method-picker";
import type { PaymentPanelView } from "./payment-view";
import { pickerLabels } from "./picker-labels";
import reviewStyles from "./order-review.module.css";
import styles from "./payment-panel.module.css";

interface PaymentPanelProps {
  readonly view: PaymentPanelView;
}

function panelBnpl({ installments }: PaymentPanelView): BnplAvailability {
  return installments ? bnplAvailability(process.env) : { tabby: false, tamara: false };
}

function PayOrderForm({ view }: PaymentPanelProps) {
  const bnpl = panelBnpl(view);
  const isAr = view.locale === "ar";
  return (
    <form action={payOrder} className={styles.actions}>
      <input type="hidden" name="token" value={view.token} />
      <input type="hidden" name="locale" value={view.locale} />
      <button
        type="submit"
        name="method"
        value={view.payMethod}
        className={buttonClass("primary", true)}
        data-testid="pay-now"
      >
        <Icon name="lock" />
        <span>{view.payLabel}</span>
        <Icon name="arrow" />
      </button>
      {view.payMethod !== "moyasar" && (
        <button
          type="submit"
          name="method"
          value="moyasar"
          className={buttonClass("outline", true)}
        >
          <span>{defaultDictionary(view.locale).onlinePayment.panel.payByCard}</span>
        </button>
      )}
      {bnpl.tabby && view.payMethod !== "tabby" && (
        <button type="submit" name="method" value="tabby" className={buttonClass("outline", true)}>
          <span>{isAr ? "قسّطها على 4 دفعات عبر تابي (Tabby)" : "Split in 4 with Tabby"}</span>
        </button>
      )}
      {bnpl.tamara && view.payMethod !== "tamara" && (
        <button type="submit" name="method" value="tamara" className={buttonClass("outline", true)}>
          <span>{isAr ? "قسّطها على 4 دفعات عبر تمارا (Tamara)" : "Split in 4 with Tamara"}</span>
        </button>
      )}
      <PaymentBrandLogos showTabby={bnpl.tabby} showTamara={bnpl.tamara} />
    </form>
  );
}

/**
 * قسم الدفع في صفحة الطلب (يُعرض فقط حين يُضبط مزوّد والشراء مفتوح). الزر نموذج POST عادي يعمل بلا
 * JavaScript: الخادم ينشئ المحاولة ويوجّه إلى صفحة المزوّد المستضافة. لا حقل بطاقة في صفحاتنا.
 */
export function PaymentPanel({ view }: PaymentPanelProps) {
  const selectorLabels = pickerLabels(defaultDictionary(view.locale).paymentSelector);
  return (
    <section aria-labelledby="payment-title" className={reviewStyles.panel}>
      <h2 id="payment-title" className={reviewStyles.panelTitle}>
        {view.title}
      </h2>
      {view.demoNotice !== null && <p className={styles.demo}>{view.demoNotice}</p>}
      {view.notice !== null && (
        <p role="status" className={styles.notice}>
          {view.notice}
        </p>
      )}
      <p>{view.lead}</p>
      {view.payLabel !== null && (
        <PaymentMethodPicker labels={selectorLabels} bnpl={panelBnpl(view)} />
      )}
      <div className={styles.actions}>
        {view.payLabel !== null && <PayOrderForm view={view} />}
        {view.refresh !== null && (
          <ButtonLink href={view.refresh.href} variant="outline" external block>
            {view.refresh.label}
          </ButtonLink>
        )}
        {view.whatsapp !== null && (
          <ButtonLink href={view.whatsapp.href} external block>
            {view.whatsapp.label}
          </ButtonLink>
        )}
      </div>
    </section>
  );
}
