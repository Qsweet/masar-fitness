import Link from "next/link";
import { ApplePayLogo, MadaLogo, TabbyLogo, TamaraLogo } from "@/components/checkout/payment-logos";
import { QuoteSummary } from "@/components/checkout/quote-summary";
import type { QuoteView } from "@/components/checkout/quote-view";
import type { PlanView } from "@/components/plans/plan-view";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import { ONLINE_PATH, ROUTES } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { removeFromCart } from "@/server/cart/actions";
import { CartHelp } from "./cart-help";
import styles from "./cart.module.css";

const MAX_CART_BENEFITS = 4;

interface CartContentsProps {
  readonly plan: PlanView;
  readonly quote: QuoteView;
  readonly locale: Locale;
  /** خطوة البيانات للاشتراك الذي في السلة */
  readonly checkoutHref: string;
  readonly dictionary: Dictionary;
  /** رابط واتساب النادي برسالة المساعدة. */
  readonly helpHref: string;
}

function PlanBenefits({ plan }: { readonly plan: PlanView }) {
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
              <span className={styles.metaPill}>{plan.freezeText}</span>
            </div>
            <h2 id="cart-line-name" className={styles.lineName}>
              <Link href={plan.href}>{plan.name}</Link>
            </h2>
            <p className={styles.muted}>{plan.durationText}</p>
          </div>
        </div>
        <div className={styles.priceCol}>
          <p className={styles.linePrice}>
            <Price parts={plan.price} />
          </p>
          {plan.monthlyText === undefined ? null : (
            <p className={styles.monthlyHint}>{plan.monthlyText}</p>
          )}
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
function PaymentPreviewStrip({ title }: { readonly title: string }) {
  return (
    <section className={styles.paymentsCard} aria-label={title}>
      <p className={styles.paymentsTitle}>
        <Icon name="lock" />
        <span>{title}</span>
      </p>
      <div className={styles.paymentsLogos}>
        <MadaLogo />
        <ApplePayLogo />
        <TabbyLogo />
        <TamaraLogo />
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
        {cart.continue}
      </Link>
    </aside>
  );
}

/** بطاقة البيع المتقاطع الهجينة: ربط عضوية النادي ببرنامج يلا ستارت الرقمي لتعزيز القيمة والالتزام. */
function YallaStartCrossSellCard({ locale }: { readonly locale: Locale }) {
  const isAr = locale === "ar";
  return (
    <aside className={styles.ysCrossSell} aria-label={isAr ? "يلا ستارت" : "Yalla Start"}>
      <div className={styles.ysCopy}>
        <span className={styles.ysBadge}>
          <Icon name="spark" />
          <span>{isAr ? "رفيقك الرقمي من مسار الأبطال" : "Masar Digital Companion"}</span>
        </span>
        <strong className={styles.ysTitle}>
          {isAr
            ? "هل تريد خطة وجبات وتمارين منزلية معك في جوالك أيضاً؟"
            : "Want guided home workouts & meal plans in your pocket too?"}
        </strong>
        <p className={styles.muted}>
          {isAr
            ? "اكتشف برنامج يلا ستارت (Yalla Start): توأم رقمي لمتابعة التعافي، قائمة مقاضي ذكية، ومتابعة مدرب مختص."
            : "Explore Yalla Start: daily readiness tracking, personalized meals, and smart coach support."}
        </p>
      </div>
      <Link href={ONLINE_PATH} className={styles.ysAction}>
        <span>{isAr ? "اكتشف يلا ستارت" : "Explore Yalla Start"}</span>
        <Icon name="arrow" />
      </Link>
    </aside>
  );
}

/**
 * السلة الاحترافية: بطاقة الباقة الكاملة + شريط بوابات الدفع المعتمدة + بطاقة يلا ستارت الرقمية + ملخص الطلب.
 */
export function CartContents(props: CartContentsProps) {
  const { quote, checkoutHref, dictionary, locale } = props;
  const { cart } = dictionary;
  return (
    <div className={cx("container", styles.layout)}>
      <div className={styles.mainCol}>
        <CartLine {...props} />
        <PaymentPreviewStrip title={dictionary.paymentSelector.title} />
        <YallaStartCrossSellCard locale={locale} />
      </div>
      <div className={styles.aside}>
        <QuoteSummary view={quote} labels={dictionary.checkout.summary} />
        <Link href={checkoutHref} className={buttonClass("primary", true)}>
          {cart.continue}
          <Icon name="arrow" />
        </Link>
        <p className={styles.hint}>{cart.nextStep}</p>
        <CartHelp labels={cart} href={props.helpHref} />
      </div>
      <CartBar {...props} />
    </div>
  );
}
