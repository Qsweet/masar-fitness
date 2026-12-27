import { bestValuePass, passComparison, type MembershipPass } from "@masar/domain";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { ROUTES } from "@/config/routes";
import { defaultDictionary } from "@/i18n/dictionaries";
import { countText } from "@/i18n/count";
import { fill, unbreakable } from "@/i18n/fill";
import { formatPassDays, moneyParts, moneyText, type MoneyParts } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";
import { passFacilities, summaryRepeatsBenefits, type PassFacility } from "./pass-facilities";
import { passCardValidityText } from "./pass-validity";
import { planOfferView, type PlanOfferView } from "./plan-offer";
import type { PurchaseLink } from "./plan-view";

/** معرّف قسم التذاكر في صفحة الاشتراكات: وجهة «العودة» من السلة والشراء (لا صفحة مستقلة للتذكرة). */
export const PASSES_ANCHOR = "passes";

/** سطر القيمة: التوفير الحقيقي عن تذاكر يومية للأيام نفسها، ونصيب اليوم. */
export interface PassValueView {
  /** «توفّر 578 ⃁» */
  readonly savingText: string;
  /** «عن شراء 7 تذاكر يومية» */
  readonly againstText: string;
  /** «نحو 32.43 ⃁ لليوم» */
  readonly perDayText: string;
}

/**
 * تذكرة يوم أو أسبوع جاهزة للعرض (القرار 174). لا سطر شهري ولا يومي ولا تجميد ولا مقارنة ولا أقساط:
 * كلها تُحسب على الأشهر ولا معنى لها هنا. الحقول الغائبة مكتوبة `undefined` لتقبلها بطاقة السلة كما هي.
 */
export interface PassView {
  readonly slug: string;
  readonly name: string;
  readonly summary: string;
  readonly tier: undefined;
  /** قسم التذاكر في صفحة الاشتراكات. */
  readonly href: string;
  readonly purchase: PurchaseLink;
  /** «يوم واحد»، «أسبوع واحد» */
  readonly durationText: string;
  /** آخر يوم صالح إن كان معلومًا قبل الشراء (قاعدة بدء النادي). */
  readonly validityText: string | undefined;
  readonly price: MoneyParts;
  readonly offer: PlanOfferView | undefined;
  readonly monthlyText: undefined;
  readonly freezeText: undefined;
  readonly savingsText: undefined;
  readonly benefits: readonly string[];
  /** المزايا نفسها بأيقوناتها: تُكتب على التذكرة مرة واحدة. */
  readonly facilities: readonly PassFacility[];
  /** الملخص على التذكرة: غائب حين لا يزيد على سرد المزايا، أو حين يكون فارغًا. */
  readonly note: string | undefined;
  /** غائب بلا تذكرة يوم معروضة أو بلا توفير موجب. */
  readonly value: PassValueView | undefined;
  /** الأرخص لليوم بتوفير حقيقي: تُبرز وحدها. */
  readonly featured: boolean;
}

export interface PassViewContext {
  readonly locale: Locale;
  readonly checkoutEnabled: boolean;
  readonly contact: ClubContact;
  readonly now?: Date;
}

function valueView(
  pass: MembershipPass,
  all: readonly MembershipPass[],
  locale: Locale,
): PassValueView | undefined {
  const comparison = passComparison(pass, all);
  if (comparison === undefined) {
    return undefined;
  }
  const { plan } = defaultDictionary(locale);
  const { days, saving, perDay, perDayExact } = comparison;
  return {
    savingText: fill(plan.passSaving, { saving: moneyText(saving, locale) }),
    againstText: fill(plan.passSavingAgainst, {
      passes: unbreakable(countText(days, plan.passCount)),
    }),
    perDayText: fill(perDayExact ? plan.passPerDay : plan.passPerDayAbout, {
      price: moneyText(perDay, locale),
    }),
  };
}

/** نص الملخص الذي يضيف شيئًا إلى المزايا، أو غائب. */
function passNote(pass: MembershipPass, locale: Locale): string | undefined {
  const summary = pass.summary[locale];
  return summary === "" || summaryRepeatsBenefits(pass) ? undefined : summary;
}

function toPassView(
  pass: MembershipPass,
  all: readonly MembershipPass[],
  context: PassViewContext,
): PassView {
  const { locale, checkoutEnabled, contact, now = new Date() } = context;
  const name = pass.name[locale];
  const message = fill(defaultDictionary(locale).plan.whatsappMessage, { plan: name });
  return {
    slug: pass.slug,
    name,
    summary: pass.summary[locale],
    tier: undefined,
    href: `${localizedPath(locale, ROUTES.memberships)}#${PASSES_ANCHOR}`,
    purchase: checkoutEnabled
      ? { kind: "cart", slug: pass.slug, locale }
      : { kind: "whatsapp", href: whatsappUrl(contact, message) },
    durationText: formatPassDays(pass.paidDays, locale),
    validityText: passCardValidityText(pass, locale, now),
    price: moneyParts(pass.price, locale),
    offer: planOfferView(pass, locale, now),
    monthlyText: undefined,
    freezeText: undefined,
    savingsText: undefined,
    benefits: pass.benefits.map((benefit) => benefit[locale]),
    facilities: passFacilities(pass, locale),
    note: passNote(pass, locale),
    value: valueView(pass, all, locale),
    featured: bestValuePass(all)?.slug === pass.slug,
  };
}

/** التذاكر المعروضة بترتيبها. كل رقم ونص محسوب هنا على الخادم من القاعدة والقاموس. */
export function toPassViews(
  passes: readonly MembershipPass[],
  context: PassViewContext,
): PassView[] {
  return passes.map((pass) => toPassView(pass, passes, context));
}
