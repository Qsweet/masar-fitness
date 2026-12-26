import type { BnplAvailability } from "@masar/payments";
import Link from "next/link";
import { ApplePayLogo, BnplLogos, MadaLogo } from "@/components/checkout/payment-logos";
import { QuoteSummary } from "@/components/checkout/quote-summary";
import type { QuoteView } from "@/components/checkout/quote-view";
import type { PassView } from "@/components/plans/pass-view";
import type { PlanView } from "@/components/plans/plan-view";
import { OfferExpiry } from "@/components/plans/offer-expiry";
import {
  BasePrice,
  derivedClass,
  NowLabel,
  offerScope,
  WasPrice,
} from "@/components/plans/was-price";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import { ROUTES } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { removeFromCart } from "@/server/cart/actions";
import { CartHelp } from "./cart-help";
import styles from "./cart.module.css";

const MAX_CART_BENEFITS = 4;

/** ما ترسمه بطاقة السلة: باقة أشهر، أو تذكرة يوم أو أسبوع بلا تجميد ولا سطر شهري (القرار 174). */
type CartPlan =
  | Pick<
      PlanView,
      | "slug"
      | "name"
      | "tier"
      | "href"
      | "durationText"
      | "price"
      | "offer"
      | "monthlyText"
      | "freezeText"
      | "savingsText"
      | "benefits"
    >
  | PassView;

interface CartContentsProps {
  readonly plan: CartPlan;
  readonly quote: QuoteView;
  readonly locale: Locale;
  /** خطوة البيانات للاشتراك الذي في السلة */
  readonly checkoutHref: string;
  readonly dictionary: Dictionary;
  /** رابط واتساب النادي برسالة المساعدة. */
  readonly helpHref: string;
  /** مزوّدو التقسيط المفعَّلون بمفاتيحهم: شعار كل منهم في شريط وسائل الدفع يتبع تفعيله. */
  readonly bnpl: BnplAvailability;
}

function PlanBenefits({ plan }: { readonly plan: CartPlan }) {
  const items = plan.benefits.slice(0, MAX_CART_BENEFITS);
  if (items.length === 0 && plan.savingsText === undefined) return null;
  return (
    <div className={styles.detailsBox}>
      {plan.savingsText === undefined ? null : (
        <p className={styles.savings}>
          <Icon name="spark" />
          <span>{plan.savingsText}</span>
        </p>
      )}
      {items.length > 0 && (
        <ul className={styles.benefits}>
          {items.map((benefit) => (
            <li key={benefit}>
              <Icon name="check" />
              <span>{benefit}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** بطاقة الاشتراك الاحترافية في السلة: الهوية، المدة، التجميد، المزايا، وتغيير أو حذف الباقة. */
function CartLine({ plan, locale, dictionary }: Omit<CartContentsProps, "quote" | "checkoutHref">) {
  const { cart } = dictionary;
  return (
    <article aria-labelledby="cart-line-name" className={styles.line}>
      <div className={styles.lineTop}>
        <div className={styles.lineIdentity}>
          <span className={styles.planEmblem} aria-hidden="true">
            <Icon name="award" />
          </span>
          <div className={styles.lineTitles}>
            <div className={styles.tagRow}>
              {plan.tier === undefined ? null : <span className={styles.tier}>{plan.tier}</span>}
              {plan.freezeText === undefined ? null : (
                <span className={styles.metaPill}>{plan.freezeText}</span>
              )}
            </div>
            <h2 id="cart-line-name" className={styles.lineName}>
              <Link href={plan.href}>{plan.name}</Link>
            </h2>
            <p className={styles.muted}>{plan.durationText}</p>
          </div>
        </div>
        <div className={cx(styles.priceCol, plan.offer !== undefined && offerScope)}>
          {plan.offer === undefined ? null : <WasPrice offer={plan.offer} />}
          <p className={cx(styles.linePrice, derivedClass(plan.offer))}>
            <NowLabel offer={plan.offer} />
            <Price parts={plan.price} />
          </p>
          {plan.offer === undefined ? null : (
            <BasePrice offer={plan.offer} className={styles.linePrice} />
          )}
          {plan.monthlyText === undefined ? null : (
            <p className={cx(styles.monthlyHint, derivedClass(plan.offer))}>{plan.monthlyText}</p>
          )}
          {plan.offer?.timer === undefined ? null : <OfferExpiry view={plan.offer.timer} />}
        </div>
      </div>

      <PlanBenefits plan={plan} />

      <div className={styles.lineFooter}>
        <div className={styles.lineActions}>
          <Link href={localizedPath(locale, ROUTES.memberships)} className={styles.changeLink}>
            {dictionary.nav.memberships}
          </Link>
          <form action={removeFromCart} className={styles.remove}>
            <input type="hidden" name="slug" value={plan.slug} />
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className={styles.textButton}>
              {cart.remove}
            </button>
          </form>
        </div>
        <p className={styles.hint}>{cart.oneMembership}</p>
      </div>
    </article>
  );
}

/** شريط وسائل الدفع المعتمدة في الخطوة التالية لتعزيز الثقة الفورية داخل السلة. */
function PaymentPreviewStrip({
  title,
  bnpl,
}: {
  readonly title: string;
  readonly bnpl: BnplAvailability;
}) {
  return (
    <section className={styles.paymentsCard} aria-label={title}>
      <p className={styles.paymentsTitle}>
        <Icon name="lock" />
        <span>{title}</span>
      </p>
      <div className={styles.paymentsLogos}>
        <MadaLogo />
        <ApplePayLogo />
        <BnplLogos bnpl={bnpl} />
      </div>
    </section>
  );
}

/** شريط الإجمالي والمتابعة الثابت على الهاتف (صفحة السلة بلا شريط تبويب، فهو أسفل الشاشة). */
function CartBar({ quote, checkoutHref, dictionary }: Omit<CartContentsProps, "plan" | "locale">) {
  const { cart } = dictionary;
  return (
    <aside aria-label={cart.barLabel} className={styles.bar}>
      <p className={styles.barTotal}>
        <span className={styles.barLabel}>{cart.total}</span>
        <Price parts={quote.totals.total} />
      </p>
      <Link href={checkoutHref} className={styles.barAction}>
        <span>{cart.continue}</span>
        <Icon name="arrow" />
      </Link>
    </aside>
  );
}

/**
 * السلة الاحترافية 2027: بطاقة الباقة الكاملة + ملخص الطلب + زر المتابعة وشريط بوابات الدفع المعتمدة مباشرة عند نقطة الضغط.
 */
export function CartContents(props: CartContentsProps) {
  const { quote, checkoutHref, dictionary } = props;
  const { cart } = dictionary;
  return (
    <div className={cx("container", styles.layout)}>
      <div className={styles.mainCol}>
        <CartLine {...props} />
      </div>
      <div className={styles.aside}>
        <QuoteSummary view={quote} labels={dictionary.checkout.summary} />
        <Link href={checkoutHref} className={buttonClass("primary", true)}>
          {cart.continue}
          <Icon name="arrow" />
        </Link>
        <p className={styles.hint}>{cart.nextStep}</p>
        <PaymentPreviewStrip title={dictionary.paymentSelector.title} bnpl={props.bnpl} />
        <CartHelp labels={cart} href={props.helpHref} />
      </div>
      <CartBar {...props} />
    </div>
  );
}
