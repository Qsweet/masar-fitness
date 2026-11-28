import type { LiveShowcaseOffer } from "@masar/db";
import {
  countdownParts,
  countdownUrgency,
  remainingMs,
  showcasePrice,
  type CountdownParts,
  type CountdownUrgency,
  type SlideImage,
} from "@masar/domain";
import type { PurchaseLink } from "@/components/plans/plan-view";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { countText } from "@/i18n/count";
import { formatDateTime } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyParts, type MoneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";

/**
 * عرض الواجهة جاهزًا للرسم (القرار 117): كل نص ورقم محسوب هنا على الخادم من القاعدة والقاموس. السعر من
 * عرض سعر السلة، والعدّاد من النهاية الحقيقية ولحظة الطلب؛ المتصفح يكمل العدّ فقط.
 */
export interface OfferCountdownView {
  readonly endsAtMs: number;
  /** لحظة الرسم على الخادم: يقارن بها المتصفح ساعته (`clockOffset`). */
  readonly renderedAtMs: number;
  readonly initial: CountdownParts;
  readonly urgency: CountdownUrgency;
  /** «ينتهي في 5 ديسمبر 2026، 9:00 م»: نص ثابت يقرؤه قارئ الشاشة. */
  readonly endsText: string;
}

export interface OfferPriceView {
  readonly total: MoneyParts;
  /** السعر قبل الخصم حين يخفضه العرض («بدل ~~1,000 ر.س~~»). */
  readonly was: MoneyParts | undefined;
  readonly perPerson: string | undefined;
}

export interface ShowcaseOfferView {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly badge: string;
  readonly image: SlideImage | null;
  readonly price: OfferPriceView | null;
  readonly countdown: OfferCountdownView | null;
  readonly action: { readonly purchase: PurchaseLink; readonly label: string };
}

export interface OfferViewContext {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  readonly contact: ClubContact;
  readonly checkoutEnabled: boolean;
  readonly now: Date;
}

function priceView(entry: LiveShowcaseOffer, context: OfferViewContext): OfferPriceView | null {
  const { quote, record } = entry;
  if (quote === null || !record.content.showPrice) {
    return null;
  }
  const { locale, dictionary } = context;
  const price = showcasePrice(quote.list, quote.total, record.content.groupSize);
  const each = price.perPerson === null ? null : moneyParts(price.perPerson, locale);
  const count = record.content.groupSize ?? 0;
  return {
    total: moneyParts(price.total, locale),
    was:
      price.list.amountMinor > price.total.amountMinor ? moneyParts(price.list, locale) : undefined,
    perPerson:
      each === null
        ? undefined
        : fill(dictionary.offers.perPerson, {
            ...each,
            count: countText(count, dictionary.offers.people),
          }),
  };
}

function countdownView(entry: LiveShowcaseOffer, context: OfferViewContext) {
  const endsAt = entry.record.window?.endsAt ?? null;
  if (endsAt === null) {
    return null;
  }
  const { now, locale, dictionary } = context;
  const date = formatDateTime(endsAt, CLUB_TIME_ZONE, locale);
  return {
    endsAtMs: endsAt.getTime(),
    renderedAtMs: now.getTime(),
    initial: countdownParts(remainingMs(endsAt, now)),
    urgency: countdownUrgency(endsAt, now, CLUB_TIME_ZONE),
    endsText: fill(dictionary.offers.endsAt, { date }),
  };
}

/** الشراء: السلة والشراء الإلكتروني مفتوح (خصم العرض التلقائي يُطبَّق فيها)، وإلا واتساب. */
function actionOf(entry: LiveShowcaseOffer, context: OfferViewContext) {
  const { record } = entry;
  const { locale, dictionary, contact } = context;
  const title = record.content.title[locale];
  if (record.content.cta === "buy" && record.product !== null && context.checkoutEnabled) {
    const purchase: PurchaseLink = { kind: "cart", slug: record.product.slug, locale };
    return { purchase, label: dictionary.offers.buy };
  }
  const message =
    record.content.cta === "whatsapp"
      ? record.content.whatsappMessage[locale]
      : fill(dictionary.plan.whatsappMessage, { plan: title });
  const purchase: PurchaseLink = { kind: "whatsapp", href: whatsappUrl(contact, message) };
  return { purchase, label: dictionary.offers.whatsapp };
}

export function toShowcaseViews(
  offers: readonly LiveShowcaseOffer[],
  context: OfferViewContext,
): ShowcaseOfferView[] {
  const { locale } = context;
  return offers.map((entry) => {
    const { content } = entry.record;
    return {
      id: entry.record.id,
      title: content.title[locale],
      description: content.description[locale],
      badge: content.badge[locale],
      image: entry.record.image,
      price: priceView(entry, context),
      countdown: countdownView(entry, context),
      action: actionOf(entry, context),
    };
  });
}
