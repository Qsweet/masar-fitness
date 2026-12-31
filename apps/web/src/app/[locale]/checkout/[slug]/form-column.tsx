import type { ContractDocument, ServiceOfferTerms } from "@masar/domain";
import { installmentsFor } from "@/config/installments";
import { bnplAvailability } from "@masar/payments";
import { programPath } from "@/components/checkout/back-link";
import type { ContractView } from "@/components/checkout/contract-fields";
import { DetailsForm } from "@/components/checkout/details-form";
import { toPayView, type PayView } from "@/components/checkout/pay-view";
import { PlanChoiceSection, planFieldsView, PlanSignIn } from "@/components/checkout/plan-choice";
import { packageTerms } from "@/components/services/package-view";
import { ServiceRules } from "@/components/services/service-rules";
import { ContractText } from "@/components/contract/legal-text";
import { CONTRACT_ROUTES } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import { getSiteContent } from "@/server/content/site-content";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyText } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";
import { currentAgreement } from "@/server/checkout/agreement";
import { currentContract } from "@/server/contract/current";
import { contractText } from "@/server/contract/text";
import { quoteReplacesAnnual } from "@/server/checkout/annual-notice";
import { type CheckoutOptions } from "@/server/checkout/form-schema";
import { initialCheckoutState } from "@/server/checkout/form-state";
import { type ChosenPlan, type PlanChoice } from "@/server/checkout/installment-choice";
import { reusableIntent } from "@/server/checkout/intent";
import { planScope } from "@/server/checkout/intent-codec";
import { type CheckoutQuote } from "@/server/checkout/quote";
import { getPayments } from "@/server/payments/runtime";

export interface BodyProps {
  readonly locale: Locale;
  readonly slug: string;
  readonly options: CheckoutOptions;
}

/** واتساب النادي (من إعداد التواصل المنشور) برسالة تسمّي الباقة. */
export async function planWhatsapp(locale: Locale, planName: string): Promise<string> {
  const { settings } = await getSiteContent(locale);
  const message = fill(defaultDictionary(locale).plan.whatsappMessage, { plan: planName });
  return whatsappUrl(settings["club.contact"], message);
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
  plan,
}: BodyProps & {
  data: CheckoutQuote;
  contract: ContractDocument | null;
  plan: ChosenPlan | null;
}) {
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
      payPlan:
        plan === null ? null : planScope(plan.option.frequency, plan.offerKey, plan.terms.version),
    }),
  ]);
  return initialCheckoutState(total, locale, agreement, intent, plan?.firstPayment);
}

/** الخدمة: شروط باقتها في الملخص وقواعدها قبل الموافقة، وبديلها صفحة برنامجها. */
export function serviceParts(service: ServiceOfferTerms | null, locale: Locale) {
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

interface FormColumnProps extends BodyProps {
  readonly data: CheckoutQuote;
  readonly planName: string;
}

/** نموذج البيانات والدفع بمبلغ الخيار المختار: كاملًا، أو الدفعة الأولى وشروط التقسيط (القرار 220). */
async function BuyerForm(
  props: FormColumnProps & { readonly plan: ChosenPlan | null; readonly planMobile: string },
) {
  const { locale, slug, options, data, planName, plan } = props;
  const { quote } = data;
  const { checkout } = defaultDictionary(locale);
  const pay = payView(locale, plan === null ? quote.lines : []);
  const service = serviceParts(data.service, locale);
  const contract = await currentContract("club");
  const annual = pay !== null && quoteReplacesAnnual(quote);
  const choice = plan === null ? "full" : plan.offerKey;
  return (
    <DetailsForm
      // سعر أو خيارات جديدة: نموذج جديد بإجماليه، لا نموذج قديم بسعر سابق
      key={[data.couponCode, ...options.addonSlugs, quote.total.amountMinor, choice].join("|")}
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
      plan={plan === null ? null : planFieldsView(plan, props.planMobile, locale)}
      pay={pay}
      annualNotice={annual ? checkout.review.annualPerks.possible : null}
    />
  );
}

/** «كيف تدفع؟» ثم النموذج، أو دعوة الدخول لمن اختار التقسيط بلا جلسة. */
export function FormColumn({
  choice,
  ...props
}: FormColumnProps & { readonly choice: PlanChoice }) {
  const { locale, slug, data } = props;
  const { chosen } = choice;
  const total = moneyText(data.quote.total, locale);
  return (
    <>
      <PlanChoiceSection choice={choice} slug={slug} locale={locale} total={total} />
      {chosen !== null && chosen.mobile === null ? (
        <PlanSignIn slug={slug} frequency={chosen.option.frequency} locale={locale} />
      ) : (
        <BuyerForm {...props} plan={chosen} planMobile={chosen?.mobile ?? ""} />
      )}
    </>
  );
}
