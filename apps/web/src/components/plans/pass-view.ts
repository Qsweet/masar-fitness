import type { MembershipPass } from "@masar/domain";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { ROUTES } from "@/config/routes";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatPassDays, moneyParts, type MoneyParts } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";
import { passValidityText } from "./pass-validity";
import { planOfferView, type PlanOfferView } from "./plan-offer";
import type { PurchaseLink } from "./plan-view";

/** معرّف قسم التذاكر في صفحة الاشتراكات: وجهة «العودة» من السلة والشراء (لا صفحة مستقلة للتذكرة). */
export const PASSES_ANCHOR = "passes";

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
}

export interface PassViewContext {
  readonly locale: Locale;
  readonly checkoutEnabled: boolean;
  readonly contact: ClubContact;
  readonly now?: Date;
}

function toPassView(pass: MembershipPass, context: PassViewContext): PassView {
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
    validityText: passValidityText(pass, locale, now),
    price: moneyParts(pass.price, locale),
    offer: planOfferView(pass, locale, now),
    monthlyText: undefined,
    freezeText: undefined,
    savingsText: undefined,
    benefits: pass.benefits.map((benefit) => benefit[locale]),
  };
}

/** التذاكر المعروضة بترتيبها. كل رقم ونص محسوب هنا على الخادم من القاعدة والقاموس. */
export function toPassViews(
  passes: readonly MembershipPass[],
  context: PassViewContext,
): PassView[] {
  return passes.map((pass) => toPassView(pass, context));
}
