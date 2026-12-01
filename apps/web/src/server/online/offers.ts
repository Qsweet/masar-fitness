import "server-only";
import { cache } from "react";
import { quoteCart } from "@masar/db";
import { programSchema } from "@/features/online/model";
import { getDb } from "../db";
import { DEMO_SLUG, onlinePreview } from "./config";

const cachedOnlineOffers = cache(async () => {
  const now = new Date();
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
          product: { select: { slug: true, nameAr: true, summaryAr: true } },
        },
      },
    },
    orderBy: { approvedAt: "desc" },
  });
});

export async function onlineOffers(now?: Date) {
  if (now === undefined) return cachedOnlineOffers();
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
          product: { select: { slug: true, nameAr: true, summaryAr: true } },
        },
      },
    },
    orderBy: { approvedAt: "desc" },
  });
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
