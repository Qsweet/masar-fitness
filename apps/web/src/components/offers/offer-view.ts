import type { LiveShowcaseOffer } from "@masar/db";
import {
  countdownParts,
  countdownUrgency,
  formatZonedDateTime,
  remainingMs,
  type CountdownParts,
  type CountdownUrgency,
  type SlideImage,
} from "@masar/domain";
import type { PurchaseLink } from "@/components/plans/plan-view";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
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
  /** منطقة النادي: يحسب بها المتصفح «اليوم» و«غدًا». */
  readonly timeZone: string;
  /** «بتوقيت الرياض» لمنطقة الرياض، وإلا «بتوقيت النادي». */
  readonly zoneNote: string;
}

export interface OfferPriceView {
  readonly total: MoneyParts;
  /**
   * سعر القائمة مشطوبًا حين يخفضه عرض التسعير المربوط وحده («بدل ~~1,000 ر.س~~»). العرض غير المربوط
   * لا يُشطب له سعر: خصم آخر في السلة نهايته ليست نهاية هذه البطاقة (المراجعة M2).
   */
  readonly was: MoneyParts | undefined;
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
  /** منطقة النادي (`clubs.timezone`). */
  readonly timeZone: string;
}

function priceView(entry: LiveShowcaseOffer, locale: Locale): OfferPriceView | null {
  const { quote, record } = entry;
  if (quote === null || !record.content.showPrice) {
    return null;
  }
  const reduced =
    record.content.promotionId !== null && quote.list.amountMinor > quote.total.amountMinor;
  return {
    total: moneyParts(quote.total, locale),
    was: reduced ? moneyParts(quote.list, locale) : undefined,
  };
}

function countdownView(entry: LiveShowcaseOffer, context: OfferViewContext) {
  const endsAt = entry.record.window?.endsAt ?? null;
  if (endsAt === null) {
    return null;
  }
  const { now, locale, dictionary, timeZone } = context;
  const date = formatDateTime(endsAt, timeZone, locale);
  return {
    endsAtMs: endsAt.getTime(),
    renderedAtMs: now.getTime(),
    initial: countdownParts(remainingMs(endsAt, now)),
    urgency: countdownUrgency(endsAt, now, timeZone),
    endsText: fill(dictionary.offers.endsAt, { date }),
    timeZone,
    zoneNote:
      timeZone === CLUB_TIME_ZONE ? dictionary.offers.timeZoneNote : dictionary.offers.clubTimeNote,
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
      price: priceView(entry, locale),
      countdown: countdownView(entry, context),
      action: actionOf(entry, context),
    };
  });
}

const DATE_LENGTH = "YYYY-MM-DD".length;

/**
 * `priceValidUntil` تاريخ (‎YYYY-MM-DD‎) لا لحظة: آخر يوم يسري فيه السعر على تقويم النادي، أي يوم
 * اللحظة التي تسبق النهاية (النهاية غير شاملة؛ نهاية عند منتصف الليل تخص اليوم الذي قبله).
 */
export function validUntil(endsAt: Date | null, timeZone: string): string | null {
  return endsAt === null
    ? null
    : formatZonedDateTime(new Date(endsAt.getTime() - 1), timeZone).slice(0, DATE_LENGTH);
}
