import {
  approximateDailyCost,
  approximateMonthlyCost,
  bestValuePlan,
  monthlyComparison,
  monthStrip,
  sharedBenefits,
  totalMonths,
  type InstallmentSettings,
  type MembershipPlan,
  type Money,
  type MonthStrip,
  money,
} from "@masar/domain";
import { directPlanView } from "@/components/installments/direct-view";
import { allowsInstallments } from "@/config/installments";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { CLUB_FACTS } from "@/config/club-facts";
import { countText } from "@/i18n/count";
import { defaultDictionary, type Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatMonths, moneyParts, moneyText, type MoneyParts } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";
import { planOfferView, type PlanOfferView } from "./plan-offer";

/** زر الشراء: نموذج «أضف إلى السلة» (الشراء الإلكتروني مفتوح) أو رابط واتساب خارجي. */
export type PurchaseLink =
  | { readonly kind: "cart"; readonly slug: string; readonly locale: Locale }
  | { readonly kind: "whatsapp"; readonly href: string };

/**
 * اشتراك جاهز للعرض: كل رقم ونص محسوب هنا على الخادم من القاعدة والقاموس،
 * والمكوّن التفاعلي يعرض فقط. لا سعر يُحسب في المتصفح.
 */
export interface PlanView {
  readonly slug: string;
  readonly name: string;
  /** اسم الفئة التسويقي («رحلة الأبطال») من القاعدة (`products.tier_*`)؛ غائب لاشتراك بلا اسم فئة */
  readonly tier: string | undefined;
  /** صفحة الاشتراك */
  readonly href: string;
  /** زر الشراء: السلة والشراء الإلكتروني مفتوح، وإلا واتساب (القرار 18) */
  readonly purchase: PurchaseLink;
  /** واتساب النادي برسالة تسمّي الاشتراك: الزر نفسه والشراء مغلق، ورابط ثانوي وهو مفتوح */
  readonly whatsappHref: string;
  /** المدة المدفوعة مكتوبة: «12 شهرًا»، «شهر واحد» */
  readonly term: string;
  /** «+ شهران مجانًا» أو غائب */
  readonly bonusText: string | undefined;
  /** «14 شهرًا، منها شهران مجانًا» أو «3 أشهر» */
  readonly durationText: string;
  readonly price: MoneyParts;
  /** السعر المشطوب وعدّاد نهايته حين يسري عرض تلقائي (القرار 167)؛ `price` عندها هو المحصَّل. */
  readonly offer: PlanOfferView | undefined;
  /** «نحو 200 ⃁ شهريًا» في مربع المدة وفي الملخص؛ غائب لاشتراك الشهر الواحد (تكرار للسعر نفسه) */
  readonly monthlyText: string | undefined;
  /** «نحو 3.52 ⃁ يوميًا»: الإجمالي على أيام المدة كاملة، محسوب في @masar/domain بتقريب واحد */
  readonly dailyText: string;
  /**
   * «أو 4 دفعات × 174.75 ⃁ عبر تابي»: السعر بالهللة على أربع، محسوب هنا على الخادم. غائب حين الشراء
   * الإلكتروني مغلق أو لا مزوّد تقسيط مفعَّل، فلا يوعد الزائر بوسيلة لن يجدها.
   */
  readonly installmentText: string | undefined;
  /** «أو ابدأ بـ 299 ⃁ والباقي أسبوعيًا أو شهريًا»: تقسيط النادي (القرار 220)؛ غائب وهو مغلق أو لمدة لا تُقسَّط. */
  readonly directText: string | undefined;
  /** «تجميد حتى 60 يومًا»: 5 أيام لكل شهر مدفوع كما في شروط النادي الحالية (config/club-facts.ts) */
  readonly freezeText: string;
  /** شريط الأشهر: المدفوعة ثم المجانية (`monthStrip`)؛ غائب لشهر واحد أو مدة أطول من أن تُرسم */
  readonly strip: MonthStrip | undefined;
  /**
   * «ما يعادل نحو 107 ⃁ شهريًا بدل 175 ⃁ في انطلاقة الأبطال»: مقارنة بالأقصر مدة من
   * `monthlyComparison` بالتقريب المعروض نفسه، ولا نسبة. غائب للمرجع نفسه وحين لا فرق حقيقي.
   */
  readonly savingsText: string | undefined;
  readonly benefits: readonly string[];
  /** كل الاشتراكات المعروضة بالمزايا نفسها: يكفي الملخصَ سطر واحد بدل القائمة المكررة */
  readonly benefitsShared: boolean;
  readonly isBestValue: boolean;
}

/** «14 شهرًا، منها شهران مجانًا» أو «3 أشهر»؛ يستعمله ملخص الشراء ومراجعة الطلب أيضًا. */
export function durationText(
  plan: Pick<MembershipPlan, "paidMonths" | "bonusMonths">,
  locale: Locale,
): string {
  const total = formatMonths(totalMonths(plan), locale);
  if (plan.bonusMonths === 0) {
    return total;
  }
  return fill(defaultDictionary(locale).plans.durationBonus, {
    total,
    bonus: formatMonths(plan.bonusMonths, locale),
  });
}

/** المدة المدفوعة منطوقة: الشهر الواحد بالعدد مكتوبًا («شهر واحد») لا «1 شهر». */
function termText(paidMonths: number, locale: Locale): string {
  return paidMonths === 1
    ? defaultDictionary(locale).plans.oneMonth
    : formatMonths(paidMonths, locale);
}

/** التكلفة الشهرية التقريبية، للمدد الأطول من شهر فقط (للشهر الواحد هي السعر نفسه). */
function monthlyText(plan: MembershipPlan, locale: Locale): string | undefined {
  if (totalMonths(plan) <= 1) {
    return undefined;
  }
  const { amount, unit } = moneyParts(approximateMonthlyCost(plan), locale);
  return fill(defaultDictionary(locale).plans.monthly, { amount, unit });
}

/** التكلفة اليومية التقريبية على كامل المدة شاملة الأشهر المجانية. */
function dailyText(plan: MembershipPlan, locale: Locale): string {
  const { amount, unit } = moneyParts(approximateDailyCost(plan), locale);
  return fill(defaultDictionary(locale).daily, { amount, unit });
}

/** أيام التجميد المتاحة: لكل شهر مدفوع عدد ثابت، والأشهر المجانية لا تُحتسب (شروط النادي الحالية). */
export function freezeDays(paidMonths: number): number {
  return paidMonths * CLUB_FACTS.freezeDaysPerPaidMonth;
}

/** نصوص الباقة: مساحات ممنوعة من التعديل (شروط وتجميد ورسالة واتساب)، فتُقرأ من الافتراضي. */
type PlanLabels = Pick<Dictionary, "plans" | "plan" | "days">;

function freezeText(paidMonths: number, dictionary: PlanLabels): string {
  return fill(dictionary.plans.freeze, {
    days: countText(freezeDays(paidMonths), dictionary.days),
  });
}

function planWhatsappUrl(plan: MembershipPlan, context: LinkContext): string {
  const { contact, locale, dictionary } = context;
  return whatsappUrl(contact, fill(dictionary.plan.whatsappMessage, { plan: plan.name[locale] }));
}

/** ما تُبنى منه روابط الباقة: لغة الزائر، ونصوصها، وواتساب النادي من إعداد التواصل. */
export interface LinkContext {
  readonly locale: Locale;
  readonly dictionary: PlanLabels;
  readonly contact: ClubContact;
}

/** وجهة زر الشراء: السلة والعلم مفتوح، وإلا واتساب كما اليوم بلا أي تغيير. */
export function purchaseHref(
  plan: MembershipPlan,
  context: LinkContext,
  checkoutEnabled: boolean,
): PurchaseLink {
  if (checkoutEnabled) {
    return { kind: "cart", slug: plan.slug, locale: context.locale };
  }
  return { kind: "whatsapp", href: planWhatsappUrl(plan, context) };
}

/** «107 ⃁» بمسافة لا تنكسر: المبلغ ووحدته على سطر واحد داخل الجملة. */
function unbreakable(value: Money, locale: Locale): string {
  return moneyText(value, locale);
}

/** سطر المقارنة الشهرية بالأقصر مدة، أو غائب. */
function savingsText(
  plan: MembershipPlan,
  all: readonly MembershipPlan[],
  locale: Locale,
): string | undefined {
  const comparison = monthlyComparison(plan, all);
  if (comparison === undefined) {
    return undefined;
  }
  const { reference } = comparison;
  return fill(defaultDictionary(locale).plans.savings, {
    monthly: unbreakable(comparison.monthly, locale),
    reference: unbreakable(comparison.referenceMonthly, locale),
    plan: (reference.tier ?? reference.name)[locale],
  });
}

interface ViewContext {
  readonly all: readonly MembershipPlan[];
  readonly locale: Locale;
  readonly bestSlug: string | undefined;
  readonly checkoutEnabled: boolean;
  readonly benefitsShared: boolean;
  readonly contact: ClubContact;
  readonly installments: InstallmentProviders;
  readonly now: Date;
}

/** طرق التقسيط المفتوحة الآن: المزوّدون المفعَّلون (`bnplAvailability`)، وشروط النادي (`directInstallments`). */
export interface InstallmentProviders {
  readonly tabby: boolean;
  readonly tamara: boolean;
  readonly direct?: InstallmentSettings | null;
}

const NO_INSTALLMENTS: InstallmentProviders = { tabby: false, tamara: false };
const INSTALLMENT_COUNT = 4;

export function installmentProvidersText(
  providers: InstallmentProviders,
  labels: Dictionary["plans"],
): string | undefined {
  if (providers.tabby && providers.tamara) return labels.installmentsEither;
  if (providers.tabby) return labels.installmentsTabby;
  return providers.tamara ? labels.installmentsTamara : undefined;
}

/** الدفعة بالهللة. حين لا يقبل السعر القسمة على أربع تُقرَّب لأعلى هللة ويُكتب «نحو». */
function installmentText(
  plan: MembershipPlan,
  locale: Locale,
  enabled: boolean,
  providers: InstallmentProviders,
): string | undefined {
  const labels = defaultDictionary(locale).plans;
  const providersText = installmentProvidersText(providers, labels);
  const total = plan.price.amountMinor;
  if (!enabled || providersText === undefined || total <= 0) return undefined;
  if (!allowsInstallments([plan])) return undefined;
  const exact = total % INSTALLMENT_COUNT === 0;
  const part = moneyParts(money(Math.ceil(total / INSTALLMENT_COUNT), plan.price.currency), locale);
  return fill(exact ? labels.installmentsExact : labels.installmentsAbout, {
    count: String(INSTALLMENT_COUNT),
    amount: part.amount,
    unit: part.unit,
    providers: providersText,
  });
}

function toPlanView(plan: MembershipPlan, context: ViewContext): PlanView {
  const { all, locale, bestSlug, checkoutEnabled, benefitsShared } = context;
  const { plans, plan: planText, days } = defaultDictionary(locale);
  const dictionary: PlanLabels = { plans, plan: planText, days };
  const term = termText(plan.paidMonths, locale);
  const direct = directPlanView(context.installments.direct ?? null, plan, term, locale);
  const links: LinkContext = { locale, dictionary, contact: context.contact };
  return {
    slug: plan.slug,
    name: plan.name[locale],
    tier: plan.tier?.[locale],
    href: localizedPath(locale, `/memberships/${plan.slug}`),
    purchase: purchaseHref(plan, links, checkoutEnabled),
    whatsappHref: planWhatsappUrl(plan, links),
    term,
    bonusText:
      plan.bonusMonths > 0
        ? fill(dictionary.plans.bonus, { bonus: formatMonths(plan.bonusMonths, locale) })
        : undefined,
    durationText: durationText(plan, locale),
    price: moneyParts(plan.price, locale),
    offer: planOfferView(plan, locale, context.now),
    monthlyText: monthlyText(plan, locale),
    dailyText: dailyText(plan, locale),
    installmentText: installmentText(plan, locale, checkoutEnabled, context.installments),
    directText:
      direct === undefined
        ? undefined
        : fill(defaultDictionary(locale).installments.line, { first: direct.first }),
    freezeText: freezeText(plan.paidMonths, dictionary),
    strip: monthStrip(plan),
    savingsText: savingsText(plan, all, locale),
    benefits: plan.benefits.map((benefit) => benefit[locale]),
    benefitsShared,
    isBestValue: plan.slug === bestSlug,
  };
}

/**
 * الاشتراكات المعروضة بترتيبها، و«الأوفر شهريًا» معلَّم فقط حين توجد مقارنة (أكثر من اشتراك)،
 * وكذلك اختصار المزايا المشتركة: يُحسب من الكتالوج (sharedBenefits) لا يُفترض.
 * `checkoutEnabled` من علم الخادم (isCheckoutEnabled) تمرّره الصفحة، فلا يُقرأ العلم في المتصفح.
 * `contact` إعداد التواصل المنشور: واتساب النادي في روابط الباقة منه.
 */
export function toPlanViews(
  plans: readonly MembershipPlan[],
  locale: Locale,
  checkoutEnabled: boolean,
  contact: ClubContact,
  installments: InstallmentProviders = NO_INSTALLMENTS,
  now: Date = new Date(),
): PlanView[] {
  const bestSlug = plans.length > 1 ? bestValuePlan(plans)?.slug : undefined;
  const benefitsShared = plans.length > 1 && sharedBenefits(plans) !== undefined;
  return plans.map((plan) =>
    toPlanView(plan, {
      all: plans,
      locale,
      bestSlug,
      checkoutEnabled,
      benefitsShared,
      contact,
      installments,
      now,
    }),
  );
}

/** الاختيار الأول في المحدِّد: الأوفر شهريًا، ثم الأول. */
export function initialPlanSlug(views: readonly PlanView[]): string | undefined {
  return (views.find((view) => view.isBestValue) ?? views[0])?.slug;
}
