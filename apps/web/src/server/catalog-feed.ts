import "server-only";
import { createHash } from "node:crypto";
import { listMembershipPasses, listMembershipPlans } from "@masar/db";
import {
  money,
  type LocalizedText,
  type MembershipPass,
  type MembershipPlan,
  type Money,
  type PriceDiscount,
} from "@masar/domain";
import { ONLINE_PATH, planPath, ROUTES } from "@/config/routes";
import { DEFAULT_LOCALE, localizedPath } from "@/i18n/locales";
import { isCheckoutEnabled, isCheckoutPreview } from "./checkout/flag";
import { getDb } from "./db";
import { onlineLinkVisible, onlineSalesOpen } from "./online/config";
import { listingPricesOf, onlineOffers } from "./online/offers";
import { clubOrigin, yallaOrigin } from "./public-origin";

/**
 * قائمة الأسعار العامة بصيغة JSON (القرار 188): ما تعرضه الصفحات للزائر المجهول، بدوال تسعيرها نفسها، ليقرأها
 * نظام الموظفين. لا كوبون ولا سعر أعضاء ولا معرّف داخلي: الحقول هنا هي كل ما يخرج.
 */
export const CATALOG_FEED_SCHEMA = 1;
/** أقصى عمر للنسخة المخزَّنة: سعر غيّره المالك يصل خلاله. */
export const CATALOG_FEED_MAX_AGE_SECONDS = 60;
const MS_PER_SECOND = 1000;

interface FeedDuration {
  readonly unit: "month" | "day";
  readonly paid: number;
  readonly bonus: number;
  readonly total: number;
}

export interface CatalogFeedItem {
  readonly slug: string;
  readonly kind: "membership" | "pass" | "online";
  readonly name: LocalizedText;
  readonly duration: FeedDuration;
  /** سعر الكتالوج قبل العرض التلقائي، بالهللة شامل الضريبة. */
  readonly basePriceMinor: number;
  /** ما يُحصَّل الآن، بالهللة شامل الضريبة. */
  readonly priceMinor: number;
  readonly promotion: { readonly name: LocalizedText; readonly endsAt: string | null } | null;
  readonly pageUrl: string;
  /** null والشراء الإلكتروني مغلق. */
  readonly checkoutUrl: string | null;
}

export interface CatalogFeed {
  readonly schema: typeof CATALOG_FEED_SCHEMA;
  readonly generatedAt: string;
  /** بصمة المحتوى وحده: لا تتغير ما دام لم يتغير سعر أو اسم أو مدة أو رابط. */
  readonly hash: string;
  readonly currency: "SAR";
  readonly items: readonly CatalogFeedItem[];
}

interface Priced {
  readonly price: Money;
  readonly discount?: PriceDiscount | null;
}

function priceFields({ price, discount }: Priced) {
  return {
    basePriceMinor: discount?.listPrice.amountMinor ?? price.amountMinor,
    priceMinor: price.amountMinor,
    promotion: discount
      ? { name: discount.promotionName, endsAt: discount.endsAt?.toISOString() ?? null }
      : null,
  };
}

const clubUrl = (path: string) => `${clubOrigin()}${localizedPath(DEFAULT_LOCALE, path)}`;

function clubCheckoutUrl(slug: string): string | null {
  // المعاينة تكتب طلبات للعرض فقط: ليست بيعًا
  return isCheckoutEnabled() && !isCheckoutPreview() ? clubUrl(`/checkout/${slug}`) : null;
}

function planItem(plan: MembershipPlan): CatalogFeedItem {
  const { slug, name, paidMonths: paid, bonusMonths: bonus } = plan;
  return {
    slug,
    kind: "membership",
    name,
    duration: { unit: "month", paid, bonus, total: paid + bonus },
    ...priceFields(plan),
    pageUrl: clubUrl(planPath(slug)),
    checkoutUrl: clubCheckoutUrl(slug),
  };
}

/** التذكرة بلا صفحة مستقلة: مكانها صفحة العضويات. */
function passItem(pass: MembershipPass): CatalogFeedItem {
  const { slug, name, paidDays: paid } = pass;
  return {
    slug,
    kind: "pass",
    name,
    duration: { unit: "day", paid, bonus: 0, total: paid },
    ...priceFields(pass),
    pageUrl: clubUrl(ROUTES.memberships),
    checkoutUrl: clubCheckoutUrl(slug),
  };
}

/** مدد يلا ستارت كما تعرضها صفحتها، وفارغة والمنصة مغلقة (صفحتها 404). */
async function onlineItems(now: Date): Promise<CatalogFeedItem[]> {
  if (!onlineLinkVisible()) {
    return [];
  }
  const offers = await onlineOffers(now);
  const listings = await listingPricesOf(offers, now);
  const salesOpen = onlineSalesOpen();
  return offers.map(({ version, accessDays: paid }) => {
    const { id, slug, nameAr, nameEn } = version.product;
    const pageUrl = `${yallaOrigin()}${ONLINE_PATH}/program/${slug}`;
    return {
      slug,
      kind: "online",
      name: { ar: nameAr, en: nameEn },
      duration: { unit: "day", paid, bonus: 0, total: paid },
      ...priceFields(listings.get(id) ?? { price: money(version.priceMinor, version.currency) }),
      pageUrl,
      checkoutUrl: salesOpen ? pageUrl : null,
    };
  });
}

export async function readCatalogFeed(now: Date): Promise<CatalogFeed> {
  const db = getDb();
  const [plans, passes, online] = await Promise.all([
    listMembershipPlans(db, now),
    listMembershipPasses(db, now),
    onlineItems(now),
  ]);
  const content = {
    schema: CATALOG_FEED_SCHEMA,
    currency: "SAR",
    items: [...plans.map(planItem), ...passes.map(passItem), ...online],
  } as const;
  const hash = createHash("sha256").update(JSON.stringify(content)).digest("hex");
  return { ...content, generatedAt: now.toISOString(), hash };
}

/** عمر التخزين: دقيقة، أو ما بقي على نهاية أقرب عرض، فلا تُخدم نسخة بسعر عرض انتهى. */
export function feedMaxAge(feed: CatalogFeed): number {
  const from = Date.parse(feed.generatedAt);
  const left = feed.items.flatMap(({ promotion }) =>
    promotion?.endsAt ? [Math.floor((Date.parse(promotion.endsAt) - from) / MS_PER_SECOND)] : [],
  );
  return Math.max(0, Math.min(CATALOG_FEED_MAX_AGE_SECONDS, ...left));
}
