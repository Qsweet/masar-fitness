import type { Db } from "../client";

/**
 * شرط «عرض شريك مفعّل وسارٍ الآن» لنادٍ بعينه: مصدر واحد لقائمة المتجر (`listActiveStoreOffers`) ولسؤال
 * «هل المتجر مفتوح؟» (`hasActiveStoreOffer`)، فلا يفترق رابط المتجر عن محتوى صفحته.
 */
export function activeStoreOfferWhere(clubId: string, now: Date) {
  return {
    active: true,
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gte: now } }],
    partner: { clubId, active: true },
  };
}

/** هل في متجر النادي عرض مفعّل واحد على الأقل؟ قراءة وجود خفيفة (معرّف واحد)، لإطار كل صفحة. */
export async function hasActiveStoreOffer(
  db: Db,
  clubId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const offer = await db.partnerOffer.findFirst({
    where: activeStoreOfferWhere(clubId, now),
    select: { id: true },
  });
  return offer !== null;
}
