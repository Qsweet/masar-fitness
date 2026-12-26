import type { CatalogVersionTerms } from "@masar/db";
import {
  countdownParts,
  remainingMs,
  type ListedProduct,
  type ListingPrice,
  type Money,
  type ProductKind,
} from "@masar/domain";
import { planOfferView, remainingText } from "@/components/plans/plan-offer";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";

/**
 * السعر بعد العرض التلقائي كما تعرضه اللوحة (القرار 167): الأرقام من `listingPrice` (عرض السعر نفسه)،
 * وهنا تركيب النصوص وحده: اسم العرض، ونهايته بتوقيت النادي، والمتبقي نصًا ثابتًا لحظة فتح الصفحة.
 */
export interface AdminOfferView {
  readonly listPrice: Money;
  readonly price: Money;
  readonly name: string;
  readonly ends: string;
  /** «السعر قبل الخصم» و«السعر الآن» لقارئ الشاشة، من قاموس الموقع العام. */
  readonly labels: { readonly before: string; readonly now: string };
}

interface PricedRow {
  readonly id: string;
  readonly kind: ProductKind;
  readonly currentVersion: CatalogVersionTerms | null;
}

/** ما يُسعَّر وحده في السلة: اشتراك له مدة أو برنامج رقمي. الإضافة لا تُشترى وحدها، فلا سعر مشطوب لها. */
export function listedProducts(rows: readonly PricedRow[]): ListedProduct[] {
  return rows.flatMap((row) => {
    const version = row.currentVersion;
    if (version === null || (row.kind !== "membership" && row.kind !== "digital_program")) {
      return [];
    }
    return [
      {
        productId: row.id,
        kind: row.kind,
        listPrice: version.price,
        paidMonths: version.durationMonths,
        paidDays: version.durationDays,
      },
    ];
  });
}

export function adminOfferView(
  listing: ListingPrice | undefined,
  text: AdminDictionary["sales"]["plans"]["offer"],
  timezone: string,
  now: Date,
): AdminOfferView | undefined {
  const discount = listing?.discount ?? null;
  if (listing === undefined || discount === null) {
    return undefined;
  }
  const view = planOfferView({ discount }, "ar", now);
  const timer = view?.timer;
  const { plans } = defaultDictionary("ar");
  return {
    listPrice: discount.listPrice,
    price: listing.price,
    name: fill(text.name, { name: discount.promotionName.ar }),
    ends:
      discount.endsAt === null || timer === undefined
        ? text.noEnd
        : fill(text.ends, {
            date: formatDateTime(discount.endsAt, timezone),
            remaining: remainingText(
              countdownParts(remainingMs(discount.endsAt, now)),
              timer.labels,
              "ar",
            ),
          }),
    labels: { before: plans.priceBefore, now: plans.priceNow },
  };
}
