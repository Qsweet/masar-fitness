import { money, type Money } from "../money";
import { mulDivHalfUp } from "../commerce/pricing/rounding";
import type { ShowcaseOfferContent, ShowcaseWindow } from "./types";

/**
 * نافذة عرض الواجهة وحالته (القرار 116). المربوط بعرض تسعير نافذته نافذة ذلك العرض وحدها، فلا يبقى
 * ظاهرًا بعد أن يتوقف خصمه ولا يختفي قبله: مصدر واحد للنهاية.
 */
export interface PromotionWindowFacts {
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}

type WindowSource = Pick<ShowcaseOfferContent, "promotionId" | "startsAt" | "endsAt">;

/** null: العرض مربوط بعرض تسعير لم يُعثر عليه، أو بلا بداية (لا يقع في نافذة أبدًا). */
export function showcaseWindow(
  offer: WindowSource,
  promotion: PromotionWindowFacts | null,
): ShowcaseWindow | null {
  if (offer.promotionId !== null) {
    return promotion === null ? null : { startsAt: promotion.startsAt, endsAt: promotion.endsAt };
  }
  return offer.startsAt === null ? null : { startsAt: offer.startsAt, endsAt: offer.endsAt };
}

/** البداية شاملة والنهاية غير شاملة، كنافذة العرض في التسعير (`checkTiming`). */
export function isWithinWindow(window: ShowcaseWindow, now: Date): boolean {
  const at = now.getTime();
  return (
    window.startsAt.getTime() <= at && (window.endsAt === null || at < window.endsAt.getTime())
  );
}

/**
 * الحالة في اللوحة: مخفي، مجدول، ظاهر، منتهٍ، أو «لا يُطبَّق» (في نافذته لكن الباقة لا تُباع أو خصم
 * العرض المربوط لا يدخل السعر الآن: متوقف أو مستنفد أو مقيَّد بجمهور). الموقع يرسم `live` وحدها.
 */
export const SHOWCASE_STATES = ["hidden", "scheduled", "live", "ended", "not_applied"] as const;
export type ShowcaseState = (typeof SHOWCASE_STATES)[number];

export interface ShowcaseStateFacts {
  readonly visible: boolean;
  readonly window: ShowcaseWindow | null;
  /** شرط السعر محقق الآن (الباقة تُباع وخصم العرض المربوط مطبَّق في عرض السعر). */
  readonly applies: boolean;
}

export function showcaseState(facts: ShowcaseStateFacts, now: Date): ShowcaseState {
  const { window } = facts;
  if (!facts.visible) {
    return "hidden";
  }
  if (window === null) {
    return "not_applied";
  }
  if (now.getTime() < window.startsAt.getTime()) {
    return "scheduled";
  }
  if (!isWithinWindow(window, now)) {
    return "ended";
  }
  return facts.applies ? "live" : "not_applied";
}

/** كتلة السعر: قبل الخصم وبعده، وللشخص حين يحدد العرض عدد الأشخاص (بالنصف يُرفع، بالهللة). */
export interface ShowcasePrice {
  readonly list: Money;
  readonly total: Money;
  readonly perPerson: Money | null;
}

export function showcasePrice(list: Money, total: Money, groupSize: number | null): ShowcasePrice {
  const perPerson =
    groupSize === null
      ? null
      : money(mulDivHalfUp(total.amountMinor, 1, groupSize), total.currency);
  return { list, total, perPerson };
}
