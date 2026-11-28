import type { ShowcaseOfferContent } from "@masar/domain";
import type { Db } from "../client";
import { createShowcaseOffer } from "../showcase";
import { staffActor } from "../staff/audit";

/** عرض واجهة ظاهر بزر واتساب ونافذة من `startsAt` بلا نهاية، ما لم يُغيَّر. */
export function showcaseOfferContent(
  change: Partial<ShowcaseOfferContent> = {},
): ShowcaseOfferContent {
  return {
    title: { ar: "عرض اختبار", en: "Test offer" },
    description: { ar: "وصف العرض", en: "Offer description" },
    badge: { ar: "لفترة محدودة", en: "Limited time" },
    imageId: null,
    cta: "whatsapp",
    whatsappMessage: { ar: "مرحبًا", en: "Hello" },
    productId: null,
    promotionId: null,
    showPrice: false,
    groupSize: null,
    startsAt: new Date("2026-01-01T00:00:00Z"),
    endsAt: null,
    sortOrder: 0,
    visible: true,
    ...change,
  };
}

/** زر شراء لباقة بعرض تسعير مربوط: بلا نافذة خاصة ولا رسالة. */
export function linkedShowcaseContent(
  productId: string,
  promotionId: string,
  change: Partial<ShowcaseOfferContent> = {},
): ShowcaseOfferContent {
  return showcaseOfferContent({
    cta: "buy",
    whatsappMessage: { ar: "", en: "" },
    productId,
    promotionId,
    showPrice: true,
    startsAt: null,
    endsAt: null,
    ...change,
  });
}

const FIXTURE_STAFF = "00000000-0000-4000-8000-000000000001";

export async function createTestShowcaseOffer(
  db: Db,
  clubId: string,
  content: ShowcaseOfferContent,
  now = new Date(),
): Promise<string> {
  const created = await createShowcaseOffer(db, {
    clubId,
    actor: staffActor(FIXTURE_STAFF),
    now,
    content,
  });
  if (!created.ok) {
    throw new Error(created.error.reason);
  }
  return created.value;
}
