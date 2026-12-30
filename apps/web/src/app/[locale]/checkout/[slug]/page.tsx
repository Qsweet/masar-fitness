import type { ContractDocument, DomainError, ServiceOfferTerms } from "@masar/domain";
import { installmentsFor } from "@/config/installments";
import { bnplAvailability } from "@masar/payments";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { backLink, programPath, type BackLink } from "@/components/checkout/back-link";
import { CheckoutShell } from "@/components/checkout/checkout-shell";
import type { ContractView } from "@/components/checkout/contract-fields";
import { DetailsForm } from "@/components/checkout/details-form";
import { errorText } from "@/components/checkout/error-text";
import { FunnelEvents } from "@/components/checkout/funnel-events";
import { OptionsForm } from "@/components/checkout/options-form";
import { toPayView, type PayView } from "@/components/checkout/pay-view";
import { QuoteSummary } from "@/components/checkout/quote-summary";
import {
  addonChoices,
  couponMessage,
  memberHint,
  toQuoteView,
} from "@/components/checkout/quote-view";
import { UnavailableNotice } from "@/components/checkout/unavailable-notice";
import { packageTerms } from "@/components/services/package-view";
import { ServiceRules } from "@/components/services/service-rules";
import { ContractText } from "@/components/contract/legal-text";
import { CONTRACT_ROUTES } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import { getSiteContent } from "@/server/content/site-content";
import { type Dictionary, defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { currentAgreement } from "@/server/checkout/agreement";
import { currentContract } from "@/server/contract/current";
import { contractText } from "@/server/contract/text";
import { quoteReplacesAnnual } from "@/server/checkout/annual-notice";
import { isCheckoutPreview, requireCheckout } from "@/server/checkout/flag";
import { isSlug, parseCheckoutOptions, type CheckoutOptions } from "@/server/checkout/form-schema";
import { initialCheckoutState } from "@/server/checkout/form-state";
import { reusableIntent } from "@/server/checkout/intent";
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

interface BodyProps {
  readonly locale: Locale;
  readonly slug: string;
  readonly options: CheckoutOptions;
}

/** واتساب النادي (من إعداد التواصل المنشور) برسالة تسمّي الباقة. */
async function planWhatsapp(locale: Locale, planName: string): Promise<string> {
  const { settings } = await getSiteContent(locale);
  const message = fill(defaultDictionary(locale).plan.whatsappMessage, { plan: planName });
  return whatsappUrl(settings["club.contact"], message);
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

/**
 * قسم طريقة الدفع وزر «ادفع» حين يُضبط مزوّد دفع؛ null بلا مزوّد (ومنه معاينة الشراء)، فيبقى الزر
 * «أكّد الطلب» ويُكمَل الدفع من صفحة الطلب.
 */
function payView(locale: Locale, lines: CheckoutQuote["quote"]["lines"]): PayView | null {
  if (getPayments() === null) {
    return null;
  }
  const { paymentSelector, onlinePayment } = defaultDictionary(locale);
  const bnpl = installmentsFor(bnplAvailability(process.env), lines);
  return toPayView(bnpl, { paymentSelector, onlinePayment });
}

/**
 * الحالة الأولى للنموذج: بمفتاح الطلب المعلّق واسم موقّعه إن كان لهذا المتصفح طلب بهذه النية نفسها (رجوع من صفحة
 * الدفع أو تحديث)، وإلا بمفتاح جديد.
 */
async function formState({
  locale,
  slug,
  options,
  data,
  contract,
}: BodyProps & { data: CheckoutQuote; contract: ContractDocument | null }) {
  const total = data.quote.total;
  const [agreement, intent] = await Promise.all([
    currentAgreement(locale),
    reusableIntent({
      slug,
      addonSlugs: options.addonSlugs,
      coupon: data.couponCode,
      totalMinor: total.amountMinor,
      locale,
      contractVersion: contract?.version ?? null,
    }),
  ]);
  return initialCheckoutState(total, locale, agreement, intent);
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

/** الخدمة: شروط باقتها في الملخص وقواعدها قبل الموافقة، وبديلها صفحة برنامجها. */
function serviceParts(service: ServiceOfferTerms | null, locale: Locale) {
  return service === null
    ? { terms: [], rules: null, plansHref: localizedPath(locale, "/memberships") }
    : {
        terms: packageTerms(service, locale),
        rules: <ServiceRules terms={service} locale={locale} />,
        plansHref: programPath(service.category, locale),
      };
}

/** العقد المنشور للنموذج: النص والنسخة من القراءة نفسها. */
function contractView(contract: ContractDocument | null, locale: Locale): ContractView | null {
  if (contract === null) {
    return null;
  }
  const { titles, form } = defaultDictionary(locale).contract;
  return {
    version: contract.version,
    title: titles.club,
    href: localizedPath(locale, CONTRACT_ROUTES.club),
    body: <ContractText text={contractText(contract)} locale={locale} heading="h4" />,
    labels: form,
  };
}

async function CheckoutForms(props: BodyProps & { data: CheckoutQuote }) {
  const { locale, slug, options, data } = props;
  const { quote } = data;
  const { checkout } = defaultDictionary(locale);
  const coupon = couponMessage(quote, locale);
  const planName = quote.lines[0]?.name[locale] ?? slug;
  const pay = payView(locale, quote.lines);
  const service = serviceParts(data.service, locale);
  const contract = await currentContract("club");
  const annual = pay !== null && quoteReplacesAnnual(quote);
  return (
    <div className={cx("container", styles.layout)}>
      <div className={styles.aside}>
        <QuoteSummary
          view={{
            ...toQuoteView(quote, locale),
            terms: service.terms,
            member: memberHint(quote, data.signedIn, slug, locale),
          }}
          labels={checkout.summary}
        />
        <OptionsForm
          action={localizedPath(locale, `/checkout/${slug}`)}
          addons={addonChoices(data.addons, options.addonSlugs, locale)}
          coupon={options.couponInput}
          couponMessage={coupon}
          labels={checkout.options}
          addedId={options.addedId}
        />
      </div>
      {/* بيانات المشتري والعقد لا تظهر في تسجيل Clarity (القرار 215) */}
      <div className={styles.forms} data-clarity-mask="True">
        {coupon?.blocking === true ? (
          <p className={styles.blocked}>{checkout.options.fixCoupon}</p>
        ) : (
          <DetailsForm
            // سعر أو خيارات جديدة: نموذج جديد بإجماليه، لا نموذج قديم بسعر سابق
            key={[data.couponCode, ...options.addonSlugs, quote.total.amountMinor].join("|")}
            locale={locale}
            labels={checkout}
            initialState={await formState({ ...props, contract })}
            slug={slug}
            addonSlugs={options.addonSlugs}
            coupon={data.couponCode}
            whatsappHref={await planWhatsapp(locale, planName)}
            plansHref={service.plansHref}
            rules={service.rules}
            contract={contractView(contract, locale)}
            pay={pay}
            annualNotice={annual ? checkout.review.annualPerks.possible : null}
          />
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
