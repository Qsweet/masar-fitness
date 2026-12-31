import { formatPlainDate } from "@masar/domain";
import type { InstallmentView } from "@masar/db";
import { PendingSubmit } from "@/components/checkout/pending-submit";
import { buttonClass, ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import reviewStyles from "@/components/checkout/order-review.module.css";
import { orderPath, orderReturnPath } from "@/config/payments";
import { countText } from "@/i18n/count";
import { formatDate } from "@/i18n/dates";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyText } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";
import type { CustomerPlan, OrderPlan } from "@/server/installments-order";
import { payInstallment } from "@/server/payments/actions";
import styles from "./order-plan.module.css";

interface OrderPlanProps {
  readonly view: OrderPlan;
  readonly token: string;
  readonly locale: Locale;
  /** تنبيه بعد محاولة بدء لم تنجح. */
  readonly notice: string | null;
}

/** الموعد بتاريخه، أو «بعد 30 يومًا» قبل تأكيد الدفعة الأولى. */
function dueText({ dueOn, dueAfterDays }: InstallmentView, locale: Locale): string {
  const { installments, days } = defaultDictionary(locale);
  return dueOn === null
    ? fill(installments.after, { days: countText(dueAfterDays, days) })
    : formatDate(formatPlainDate(dueOn), locale);
}

function Rows({ view, locale }: Pick<OrderPlanProps, "view" | "locale">) {
  const { installments: text } = defaultDictionary(locale);
  const { plan, next } = view;
  const firstPaid = plan.status !== "pending" && plan.status !== "cancelled";
  const first = {
    key: 0,
    amount: plan.firstPayment,
    when: firstPaid ? text.order.first : text.today,
    paid: firstPaid,
  };
  const rows = plan.installments.map((item) => ({
    key: item.sequence,
    amount: item.amount,
    when: dueText(item, locale),
    paid: item.paid,
  }));
  return (
    <ol className={styles.rows}>
      {[...(plan.status !== "cancelled" ? [first] : []), ...rows].map(
        ({ key, amount, when, paid }) => (
          <li
            key={key}
            data-paid={paid || undefined}
            data-next={key === next?.sequence || undefined}
          >
            <strong>{moneyText(amount, locale)}</strong>
            <span>{when}</span>
            {paid ? <span className={styles.paid}>{text.order.paid}</span> : null}
          </li>
        ),
      )}
    </ol>
  );
}

function PayNext({ view, token, locale }: Omit<OrderPlanProps, "notice">) {
  const { installments, checkout } = defaultDictionary(locale);
  const { next, live, payable } = view;
  if (next === null || !payable) {
    return null;
  }
  const amount = moneyText(next.amount, locale);
  return (
    <form action={payInstallment} className={styles.pay}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="sequence" value={String(next.sequence)} />
      <PendingSubmit
        className={buttonClass("primary", true)}
        pendingLabel={checkout.form.pay.pending}
        testId="pay-installment"
      >
        <Icon name="lock" />
        <span>{fill(installments.order.pay, { amount })}</span>
      </PendingSubmit>
      {live ? (
        <>
          <p role="status">{installments.order.verifying}</p>
          <ButtonLink
            href={localizedPath(locale, orderReturnPath(token))}
            variant="outline"
            external
            block
          >
            {installments.order.refresh}
          </ButtonLink>
        </>
      ) : null}
    </form>
  );
}

function statusText({ plan }: OrderPlan, locale: Locale): string | null {
  const { order } = defaultDictionary(locale).installments;
  const texts: Partial<Record<typeof plan.status, string>> = {
    suspended: order.suspended,
    completed: order.completed,
    defaulted: order.ended,
    cancelled: order.ended,
  };
  return texts[plan.status] ?? null;
}

/** دفعات الطلب المقسَّط في صفحته: ما سُدد وما بقي ومواعيده، وزر الدفعة القادمة بمبلغها (القرار 220). */
export function OrderPlanPanel({ view, token, locale, notice }: OrderPlanProps) {
  const { order } = defaultDictionary(locale).installments;
  const status = statusText(view, locale);
  return (
    <section aria-labelledby="order-plan-title" className={reviewStyles.panel}>
      <h2 id="order-plan-title" className={reviewStyles.panelTitle}>
        {order.title}
      </h2>
      {status === null ? null : <p>{status}</p>}
      {notice === null ? null : <p role="status">{notice}</p>}
      <Rows view={view} locale={locale} />
      <PayNext view={view} token={token} locale={locale} />
    </section>
  );
}

/** الدفعة القادمة في حساب المشترك، ورابط صفحة طلبها حيث تُدفع. */
export function AccountPlanCard({
  plan,
  locale,
}: {
  readonly plan: CustomerPlan;
  readonly locale: Locale;
}) {
  const { order } = defaultDictionary(locale).installments;
  const { next } = plan;
  if (next === null) {
    return null;
  }
  return (
    <section aria-labelledby="account-plan-title" className={reviewStyles.panel}>
      <h2 id="account-plan-title" className={reviewStyles.panelTitle}>
        {order.next}: {moneyText(next.amount, locale)}
      </h2>
      <p>{statusText(plan, locale) ?? fill(order.due, { date: dueText(next, locale) })}</p>
      <ButtonLink href={localizedPath(locale, orderPath(plan.token))}>{order.account}</ButtonLink>
    </section>
  );
}
