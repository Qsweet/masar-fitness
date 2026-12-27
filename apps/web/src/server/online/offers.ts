import "server-only";
import { cache } from "react";
import { listingPrices, quoteCart } from "@masar/db";
import { money, type ListingPrice } from "@masar/domain";
import { programSchema } from "@/features/online/model";
import { getDb } from "../db";
import { DEMO_SLUG, onlinePreview } from "./config";

function queryOffers(now: Date) {
  const demo = onlinePreview();
  return getDb().digitalOffer.findMany({
    where: {
      approvedAt: { lte: now },
      version: {
        validFrom: { lte: now },
        OR: [{ validUntil: null }, { validUntil: { gt: now } }],
        product: {
          kind: "digital_program",
          status: "active",
          slug: demo ? DEMO_SLUG : { not: DEMO_SLUG },
        },
      },
    },
    select: {
      versionId: true,
      accessDays: true,
      version: {
        select: {
          priceMinor: true,
          currency: true,
          product: {
            select: {
              id: true,
              clubId: true,
              slug: true,
              nameAr: true,
              nameEn: true,
              summaryAr: true,
            },
          },
        },
      },
    },
    // وقت اعتماد واحد لما أُنشئ معًا: المعرّف يثبّت الترتيب
    orderBy: [{ approvedAt: "desc" }, { versionId: "asc" }],
  });
}

const cachedOnlineOffers = cache(() => queryOffers(new Date()));

export async function onlineOffers(now?: Date) {
  return now === undefined ? cachedOnlineOffers() : queryOffers(now);
}

/** هل كل المدد المعروضة بالمحتوى نفسه؟ المقارنة في الخادم، والمحتوى المدفوع لا يخرج منه. */
export async function onlineContentShared(versionIds: readonly string[]): Promise<boolean> {
  if (versionIds.length < 2) return false;
  const rows = await getDb().digitalOffer.findMany({
    where: { versionId: { in: [...versionIds] } },
    select: { content: true },
  });
  return new Set(rows.map((row) => JSON.stringify(row.content))).size === 1;
}

/** مدة البرنامج الذي تفتتح به الصفحة حين تتعدد المدد: الشهر، لا آخر ما اعتُمد صدفة. */
const FEATURED_DAYS = 30;

/** البرنامج الذي تعرضه صفحة يلا ستارت الأولى، وهو برنامج التجربة المجانية نفسه (القرار 184). */
export async function featuredOffer() {
  const offers = await onlineOffers();
  return (
    offers.find((offer) => offer.version.product.slug === "be-strong") ??
    offers.find((offer) => offer.accessDays === FEATURED_DAYS) ??
    offers[0]
  );
}

/**
 * السعر المعروض لكل برنامج بمعرّف منتجه، بقاعدة النادي نفسها (القرار 167): ما يُحصَّل الآن، ومعه سعر
 * الكتالوج مشطوبًا حين يسري عليه عرض تلقائي حقيقي لزائر مجهول. بلا عرض: السعر وحده.
 */
export const onlineListingPrices = cache(async () =>
  listingPricesOf(await onlineOffers(), new Date()),
);

/** سعر قائمة مدد محمَّلة، للحظة المستدعي: الصفحة وواجهة الأسعار العامة (القرار 188) بحساب واحد. */
export async function listingPricesOf(
  offers: Awaited<ReturnType<typeof onlineOffers>>,
  now: Date,
): Promise<ReadonlyMap<string, ListingPrice>> {
  const clubId = offers[0]?.version.product.clubId;
  if (clubId === undefined) {
    return new Map();
  }
  const products = offers.map((offer) => ({
    productId: offer.version.product.id,
    kind: "digital_program" as const,
    listPrice: money(offer.version.priceMinor, offer.version.currency),
    paidMonths: null,
    paidDays: null,
  }));
  return listingPrices(getDb(), clubId, products, now);
}

export async function onlineOffer(slug: string) {
  const visible = (await onlineOffers()).find((offer) => offer.version.product.slug === slug);
  if (!visible) return null;
  const db = getDb();
  const [offer, quote] = await Promise.all([
    db.digitalOffer.findUnique({
      where: { versionId: visible.versionId },
      select: { content: true, termsVersion: true },
    }),
    quoteCart(db, { planSlug: slug, addonSlugs: [], couponCode: null }, new Date()),
  ]);
  const program = programSchema.safeParse(offer?.content);
  if (
    !offer ||
    !program.success ||
    !quote.ok ||
    quote.value.blockers.length > 0 ||
    quote.value.lines[0]?.versionId !== visible.versionId
  )
    return null;
  return {
    ...visible,
    program: program.data,
    termsVersion: offer.termsVersion,
    quote: quote.value,
  };
}
