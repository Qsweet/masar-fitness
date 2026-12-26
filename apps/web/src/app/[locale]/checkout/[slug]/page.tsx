import { majorNumber, type DomainError, type Quote, type Result } from "@masar/domain";
import { bnplAvailability } from "@masar/payments";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckoutShell } from "@/components/checkout/checkout-shell";
import { DetailsForm } from "@/components/checkout/details-form";
import { errorText } from "@/components/checkout/error-text";
import { OptionsForm } from "@/components/checkout/options-form";
import { toPayView, type PayView } from "@/components/checkout/pay-view";
import { QuoteSummary } from "@/components/checkout/quote-summary";
import { addonChoices, couponMessage, toQuoteView } from "@/components/checkout/quote-view";
import { UnavailableNotice } from "@/components/checkout/unavailable-notice";
import { PASSES_ANCHOR } from "@/components/plans/pass-view";
import { PageEvent } from "@/components/tracking/page-event";
import { planPayload } from "@/components/tracking/plan-payload";
import type { TrackPayload } from "@/components/tracking/types";
import { ROUTES } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import { getSiteContent } from "@/server/content/site-content";
import { type Dictionary, defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { getMembershipPass, getMembershipPlan } from "@/server/catalog";
import { currentAgreement } from "@/server/checkout/agreement";
import { quoteReplacesAnnual } from "@/server/checkout/annual-notice";
import { isCheckoutPreview, requireCheckout } from "@/server/checkout/flag";
import { isSlug, parseCheckoutOptions, type CheckoutOptions } from "@/server/checkout/form-schema";
import { initialCheckoutState } from "@/server/checkout/form-state";
import { reusableIntentKey } from "@/server/checkout/intent";
import { checkoutMetadata } from "@/server/checkout/metadata";
import { getCheckoutQuote, type CheckoutQuote } from "@/server/checkout/quote";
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

interface BackLink {
  readonly href: string;
  readonly label: string;
  /** تذكرة يوم أو أسبوع: بلا صفحة مستقلة، فرجوعها إلى قسم التذاكر في صفحة الاشتراكات. */
  readonly pass: boolean;
}

function backLink(
  result: Result<CheckoutQuote, DomainError>,
  locale: Locale,
  slug: string,
): BackLink {
  const { checkout } = defaultDictionary(locale);
  const line = result.ok ? result.value.quote.lines[0] : undefined;
  const pass = (line?.paidDays ?? null) !== null;
  return pass
    ? {
        href: `${localizedPath(locale, ROUTES.memberships)}#${PASSES_ANCHOR}`,
        label: checkout.backToPasses,
        pass,
      }
    : { href: localizedPath(locale, `/memberships/${slug}`), label: checkout.backToPlan, pass };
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
function payView(locale: Locale): PayView | null {
  if (getPayments() === null) {
    return null;
  }
  const { paymentSelector, onlinePayment } = defaultDictionary(locale);
  return toPayView(bnplAvailability(process.env), { paymentSelector, onlinePayment });
}

/**
 * الحالة الأولى للنموذج: بمفتاح الطلب المعلّق إن كان لهذا المتصفح طلب بهذه النية نفسها (رجوع من صفحة
 * الدفع أو تحديث)، وإلا بمفتاح جديد.
 */
async function formState({ locale, slug, options, data }: BodyProps & { data: CheckoutQuote }) {
  const total = data.quote.total;
  const [agreement, key] = await Promise.all([
    currentAgreement(locale),
    reusableIntentKey({
      slug,
      addonSlugs: options.addonSlugs,
      coupon: data.couponCode,
      totalMinor: total.amountMinor,
      locale,
    }),
  ]);
  return initialCheckoutState(total, locale, agreement, key ?? undefined);
}

async function CheckoutForms(props: BodyProps & { data: CheckoutQuote }) {
  const { locale, slug, options, data } = props;
  const { quote } = data;
  const { checkout } = defaultDictionary(locale);
  const coupon = couponMessage(quote, locale);
  const planName = quote.lines[0]?.name[locale] ?? slug;
  const pay = payView(locale);
  const annual = pay !== null && quoteReplacesAnnual(quote);
  return (
    <div className={cx("container", styles.layout)}>
      <div className={styles.aside}>
        <QuoteSummary view={toQuoteView(quote, locale)} labels={checkout.summary} />
        <OptionsForm
          action={localizedPath(locale, `/checkout/${slug}`)}
          addons={addonChoices(data.addons, options.addonSlugs, locale)}
          coupon={options.couponInput}
          couponMessage={coupon}
          labels={checkout.options}
          addedId={options.addedId}
        />
      </div>
      <div className={styles.forms}>
        {coupon?.blocking === true ? (
          <p className={styles.blocked}>{checkout.options.fixCoupon}</p>
        ) : (
          <DetailsForm
            // سعر أو خيارات جديدة: نموذج جديد بإجماليه، لا نموذج قديم بسعر سابق
            key={[data.couponCode, ...options.addonSlugs, quote.total.amountMinor].join("|")}
            locale={locale}
            labels={checkout}
            initialState={await formState(props)}
            slug={slug}
            addonSlugs={options.addonSlugs}
            coupon={data.couponCode}
            whatsappHref={await planWhatsapp(locale, planName)}
            plansHref={localizedPath(locale, "/memberships")}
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

/** بدء الشراء بإجمالي العرض المحسوب على الخادم وسطوره. */
function quotePayload(quote: Quote, locale: Locale): Omit<TrackPayload, "eventId"> {
  return {
    value: majorNumber(quote.total.amountMinor),
    valueMinor: quote.total.amountMinor,
    currency: quote.total.currency,
    lines: quote.lines.map((line) => ({
      id: line.slug,
      name: line.name[locale],
      price: majorNumber(line.total.amountMinor),
      priceMinor: line.total.amountMinor,
    })),
  };
}

/** ما يُشترى بهذا المعرّف: باقة أشهر، أو تذكرة يوم أو أسبوع. */
async function sellableOf(slug: string) {
  return (await getMembershipPlan(slug)) ?? (await getMembershipPass(slug));
}

/**
 * حدثا القمع في الصفحة الواحدة (القرار 176) بالاسمين نفسيهما: الإضافة لمن وصل بضغطة «اختر» وحده، بسعر
 * الباقة من القاعدة، ثم بدء الشراء بإجمالي العرض. رقم الضغطة مفتاح «مرة واحدة»: تحديث الصفحة أو
 * الملخص لا يكرر أيًّا منهما، وضغطة جديدة حدثان جديدان. من وصل برابط: بدء الشراء عند كل فتح كما كان.
 */
async function FunnelEvents({ locale, slug, options, quote }: BodyProps & { quote: Quote }) {
  const { addedId } = options;
  const plan = addedId === undefined ? undefined : await sellableOf(slug);
  return (
    <>
      {plan === undefined || addedId === undefined ? null : (
        <PageEvent
          event="add_to_cart"
          payload={planPayload(plan, locale)}
          onceKey={`add_to_cart:${addedId}`}
        />
      )}
      <PageEvent
        event="begin_checkout"
        payload={quotePayload(quote, locale)}
        {...(addedId === undefined ? {} : { onceKey: `begin_checkout:${addedId}` })}
      />
    </>
  );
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
  if (!result.ok && result.error.code === "not_found") {
    notFound();
  }
  const link = backLink(result, locale, slug);
  const body = !result.ok ? (
    <QuoteProblem locale={locale} slug={slug} error={result.error} />
  ) : result.value.quote.blockers.length > 0 ? (
    <Unavailable
      locale={locale}
      planName={result.value.quote.lines[0]?.name[locale] ?? slug}
      back={link}
    />
  ) : (
    <>
      <CheckoutForms locale={locale} slug={slug} options={options} data={result.value} />
      <FunnelEvents locale={locale} slug={slug} options={options} quote={result.value.quote} />
    </>
  );
  return (
    <CheckoutShell locale={locale}>
      <PageHead locale={locale} back={link} />
      {body}
    </CheckoutShell>
  );
}
