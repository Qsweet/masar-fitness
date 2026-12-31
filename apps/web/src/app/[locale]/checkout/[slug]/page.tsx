// أولًا عمدًا: النموذج قبل الملخص يُبقي أنماط السعر خارج ملف الملخص (ميزانية CSS، القرار 204)
import { FormColumn, planWhatsapp, serviceParts, type BodyProps } from "./form-column";
import type { DomainError } from "@masar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { backLink, type BackLink } from "@/components/checkout/back-link";
import { CheckoutShell } from "@/components/checkout/checkout-shell";
import { errorText } from "@/components/checkout/error-text";
import { FunnelEvents } from "@/components/checkout/funnel-events";
import { OptionsForm } from "@/components/checkout/options-form";
import { QuoteSummary } from "@/components/checkout/quote-summary";
import {
  addonChoices,
  couponMessage,
  memberHint,
  toQuoteView,
} from "@/components/checkout/quote-view";
import { UnavailableNotice } from "@/components/checkout/unavailable-notice";
import { whatsappUrl } from "@/content/site/club-links";
import { getSiteContent } from "@/server/content/site-content";
import { type Dictionary, defaultDictionary } from "@/i18n/dictionaries";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { isCheckoutPreview, requireCheckout } from "@/server/checkout/flag";
import { isSlug, parseCheckoutOptions } from "@/server/checkout/form-schema";
import { planChoice } from "@/server/checkout/installment-choice";
import { checkoutMetadata } from "@/server/checkout/metadata";
import { getCheckoutQuote, type CheckoutQuote } from "@/server/checkout/quote";
import { getServiceTerms, SERVICE_NOT_READY } from "@/server/services/service-order";
import { getPayments } from "@/server/payments/runtime";
import { cx } from "@/lib/cx";
import styles from "./page.module.css";

type Props = PageProps<"/[locale]/checkout/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  requireCheckout();
  const { locale } = await params;
  return isLocale(locale) ? checkoutMetadata(defaultDictionary(locale).checkout.meta.title) : {};
}

/** سلة لا تُسعَّر (إضافة لا تخص الباقة، عدد زائد…): السبب بصدق وبداية نظيفة، بلا نموذج. */
function QuoteProblem({
  locale,
  slug,
  error,
}: Omit<BodyProps, "options"> & { error: DomainError }) {
  const { checkout } = defaultDictionary(locale);
  const { unavailable } = checkout;
  return (
    <div className="container section">
      <UnavailableNotice
        title={unavailable.problemTitle}
        lead={errorText(error.reason, { checkout })}
        primary={{ href: localizedPath(locale, `/checkout/${slug}`), label: unavailable.restart }}
      />
    </div>
  );
}

/** سياسة لم يحسمها المالك: الشراء الإلكتروني غير متاح، وواتساب يعمل. */
async function Unavailable({
  locale,
  planName,
  back,
}: Pick<BodyProps, "locale"> & {
  planName: string;
  back: BackLink;
}) {
  const { checkout } = defaultDictionary(locale);
  return (
    <div className="container section">
      <UnavailableNotice
        title={checkout.unavailable.title}
        lead={checkout.unavailable.lead}
        primary={{
          href: await planWhatsapp(locale, planName),
          label: checkout.unavailable.action,
          external: true,
        }}
        secondary={back}
      />
    </div>
  );
}

/** خدمة ينقصها موعد أو تفصيل الآن: السبب بصدق وواتساب ورجوع إلى صفحة برنامجها، بلا نموذج. */
async function ServiceClosed({ locale, back }: { locale: Locale; back: BackLink }) {
  const { checkout } = defaultDictionary(locale).serviceSales;
  const { settings, dictionary } = await getSiteContent(locale);
  return (
    <div className="container section">
      <UnavailableNotice
        title={checkout.closedTitle}
        lead={checkout.closedLead}
        primary={{
          href: whatsappUrl(settings["club.contact"], dictionary.location.whatsappMessage),
          label: checkout.ask,
          external: true,
        }}
        secondary={back}
      />
    </div>
  );
}

async function CheckoutForms(props: BodyProps & { data: CheckoutQuote }) {
  const { locale, slug, options, data } = props;
  const { quote } = data;
  const { checkout } = defaultDictionary(locale);
  const coupon = couponMessage(quote, locale);
  const planName = quote.lines[0]?.name[locale] ?? slug;
  const choice = await planChoice({ slug, quote, options, locale });
  return (
    <div className={cx("container", styles.layout)}>
      <div className={styles.aside}>
        <QuoteSummary
          view={{
            ...toQuoteView(quote, locale),
            terms: serviceParts(data.service, locale).terms,
            member: memberHint(quote, data.viewer, slug, locale),
          }}
          labels={checkout.summary}
        />
        {choice.chosen === null ? (
          <OptionsForm
            action={localizedPath(locale, `/checkout/${slug}`)}
            addons={addonChoices(data.addons, options.addonSlugs, locale)}
            coupon={options.couponInput}
            couponMessage={coupon}
            labels={checkout.options}
            addedId={options.addedId}
          />
        ) : null}
      </div>
      {/* بيانات المشتري والعقد لا تظهر في تسجيل Clarity (القرار 215) */}
      <div className={styles.forms} data-clarity-mask="True">
        {coupon?.blocking === true ? (
          <p className={styles.blocked}>{checkout.options.fixCoupon}</p>
        ) : (
          <FormColumn {...props} planName={planName} choice={choice} />
        )}
      </div>
    </div>
  );
}

/** سطر الصفحة: في معاينة الشراء تنبيه بأن الطلب تجريبي فلا تُكتب بيانات حقيقية. */
function introLead(intro: Dictionary["checkout"]["intro"]): string {
  return isCheckoutPreview() ? intro.previewLead : intro.lead;
}

/** قبل شراء التذكرة، للجميع: لا تبدأ ما دام لصاحبها اشتراك حي (لا يكشف شيئًا عن أي جوال). */
function PassNotice({ show, text }: { readonly show: boolean; readonly text: string }) {
  return show ? (
    <p role="note" data-testid="pass-notice" className={styles.lead}>
      {text}
    </p>
  ) : null;
}

/** عنوان قصير ورابط رجوع. للتذكرة تنبيهها قبل النموذج (القرار 174). السطر التعريفي لمن لا دفع له هنا (بلا مزوّد)، وفيه تنبيه المعاينة. */
function PageHead({ locale, back }: Pick<BodyProps, "locale"> & { back: BackLink }) {
  const { checkout } = defaultDictionary(locale);
  return (
    <div className={cx("container", styles.head)}>
      <Link href={back.href} className={styles.back}>
        {back.label}
      </Link>
      <h1 className={styles.title}>{checkout.intro.title}</h1>
      {getPayments() === null ? <p className={styles.lead}>{introLead(checkout.intro)}</p> : null}
      <PassNotice show={back.pass} text={checkout.passNotice} />
    </div>
  );
}

/** ما تحت العنوان: السبب بصدق حين لا يُباع الآن، وإلا الملخص والنموذج. */
function PageBody(
  props: BodyProps & { result: Awaited<ReturnType<typeof getCheckoutQuote>>; back: BackLink },
) {
  const { locale, slug, options, result, back } = props;
  if (!result.ok) {
    return result.error.reason === SERVICE_NOT_READY ? (
      <ServiceClosed locale={locale} back={back} />
    ) : (
      <QuoteProblem locale={locale} slug={slug} error={result.error} />
    );
  }
  const { quote, service } = result.value;
  if (quote.blockers.length > 0) {
    return (
      <Unavailable locale={locale} planName={quote.lines[0]?.name[locale] ?? slug} back={back} />
    );
  }
  return (
    <>
      <CheckoutForms locale={locale} slug={slug} options={options} data={result.value} />
      <FunnelEvents
        locale={locale}
        slug={slug}
        addedId={options.addedId}
        quote={quote}
        service={service}
      />
    </>
  );
}

/**
 * صفحة الدفع الواحدة (خلف العلم، القرار 176): الملخص المسعَّر على الخادم، ونموذج GET للإضافات والكوبون،
 * ثم نموذج واحد فيه البيانات وطريقة الدفع والموافقة وزر «ادفع». إطارها مغلق (`CheckoutShell`).
 * منتج غير قابل للبيع ⇒ 404، وسياسة غير محسومة ⇒ «غير متاح» بلا نموذج.
 */
export default async function CheckoutPage({ params, searchParams }: Props) {
  requireCheckout();
  const { locale, slug } = await params;
  const options = parseCheckoutOptions(await searchParams);
  if (!isLocale(locale) || !isSlug(slug) || options === undefined) {
    notFound();
  }
  const result = await getCheckoutQuote({ slug, ...options });
  const service = result.ok ? result.value.service : await getServiceTerms(slug);
  if (!result.ok && result.error.code === "not_found") {
    notFound();
  }
  const quote = result.ok ? result.value.quote : undefined;
  const link = backLink({ slug, quote, service }, locale);
  return (
    <CheckoutShell locale={locale}>
      <PageHead locale={locale} back={link} />
      <PageBody locale={locale} slug={slug} options={options} result={result} back={link} />
    </CheckoutShell>
  );
}
