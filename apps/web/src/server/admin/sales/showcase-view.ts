import "server-only";
import {
  findShowcaseOffer,
  listShowcaseOffers,
  loadShowcaseOptions,
  priceShowcaseOffer,
  type ShowcaseOfferRecord,
  type ShowcasePricing,
} from "@masar/db";
import { showcaseState, type ShowcaseState } from "@masar/domain";
import { toShowcaseViews, type ShowcaseOfferView } from "@/components/offers/offer-view";
import type { Dictionary } from "@/i18n/dictionaries";
import { LOCALES, type Locale } from "@/i18n/locales";
import { isCheckoutEnabled } from "../../checkout/flag";
import { getPublishedContent } from "../../content/site-content";
import { getDb } from "../../db";

/**
 * عروض الواجهة في اللوحة (القرار 116): كل عرض بحالته الآن، بالحساب نفسه الذي يقرر ظهوره في الموقع
 * (النافذة، ثم السعر بعرض سعر السلة: الباقة تُباع وخصم العرض المربوط داخل السعر).
 */
export interface ShowcaseAdminRow {
  readonly record: ShowcaseOfferRecord;
  readonly pricing: ShowcasePricing;
  readonly state: ShowcaseState;
}

async function withState(record: ShowcaseOfferRecord, now: Date): Promise<ShowcaseAdminRow> {
  const pricing = await priceShowcaseOffer(getDb(), record, now);
  const state = showcaseState(
    { visible: record.content.visible, window: record.window, applies: pricing.applies },
    now,
  );
  return { record, pricing, state };
}

export async function loadShowcaseRows(clubId: string, now: Date): Promise<ShowcaseAdminRow[]> {
  const records = await listShowcaseOffers(getDb(), clubId);
  return Promise.all(records.map((record) => withState(record, now)));
}

export async function loadShowcaseRow(
  clubId: string,
  id: string,
  now: Date,
): Promise<ShowcaseAdminRow | null> {
  const record = await findShowcaseOffer(getDb(), clubId, id);
  return record === null ? null : withState(record, now);
}

export interface ShowcasePreview {
  readonly locale: Locale;
  readonly view: ShowcaseOfferView;
  /** إطار البطاقة من نصوص الموقع المنشورة بلغتها. */
  readonly labels: Dictionary["offers"];
}

/** البطاقة العامة نفسها باللغتين بنصوص الموقع المنشورة وواتسابه، ولو كان العرض مخفيًا. */
export async function showcasePreviews(
  row: ShowcaseAdminRow,
  now: Date,
  timeZone: string,
): Promise<ShowcasePreview[]> {
  const offers = [{ record: row.record, quote: row.pricing.quote }];
  return Promise.all(
    LOCALES.map(async (locale) => {
      const { dictionary, settings } = await getPublishedContent(locale);
      const [view] = toShowcaseViews(offers, {
        locale,
        dictionary,
        contact: settings["club.contact"],
        checkoutEnabled: isCheckoutEnabled(),
        now,
        timeZone,
      });
      if (view === undefined) {
        throw new Error("showcase.preview_missing");
      }
      return { locale, view, labels: dictionary.offers };
    }),
  );
}

export interface ShowcaseChoices {
  readonly products: readonly { readonly value: string; readonly label: string }[];
  readonly promotions: readonly { readonly value: string; readonly label: string }[];
}

/**
 * قوائم النموذج من نادي الموظف: الباقات غير المؤرشفة، والعروض التلقائية غير المؤرشفة (الكوبون لا يُربط)،
 * ومعها المختار الآن وإن تغيّر حاله فلا يضيع من النموذج.
 */
export async function showcaseChoices(clubId: string, current: string): Promise<ShowcaseChoices> {
  const options = await loadShowcaseOptions(getDb(), clubId);
  return {
    products: options.products.map((product) => ({ value: product.id, label: product.name.ar })),
    promotions: options.promotions
      .filter(
        (promotion) =>
          promotion.id === current || (promotion.automatic && promotion.status !== "archived"),
      )
      .map((promotion) => ({ value: promotion.id, label: promotion.name.ar })),
  };
}
