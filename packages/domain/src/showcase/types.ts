import type { LocalizedText } from "../catalog/membership-plan";

/** زر العرض: شراء باقة (بخصم العرض الحقيقي إن رُبط بعرض) أو رسالة واتساب جاهزة. */
export const SHOWCASE_CTA_KINDS = ["buy", "whatsapp"] as const;
export type ShowcaseCtaKind = (typeof SHOWCASE_CTA_KINDS)[number];

/**
 * عرض الواجهة كما يُحفظ (القرار 116). لا سعر فيه: السعر يُحسب على الخادم من الباقة المربوطة وعرض
 * التسعير بمحرك السلة نفسه. المربوط بعرض تسعير لا نافذة له: نافذته نافذة ذلك العرض، فينتهيان معًا.
 */
export interface ShowcaseOfferContent {
  readonly title: LocalizedText;
  readonly description: LocalizedText;
  readonly badge: LocalizedText;
  readonly imageId: string | null;
  readonly cta: ShowcaseCtaKind;
  /** نص رسالة واتساب؛ فارغ لزر الشراء. */
  readonly whatsappMessage: LocalizedText;
  readonly productId: string | null;
  readonly promotionId: string | null;
  readonly showPrice: boolean;
  readonly groupSize: number | null;
  /** null مع عرض تسعير مربوط. */
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  readonly sortOrder: number;
  readonly visible: boolean;
}

/** نافذة العرض: البداية شاملة والنهاية غير شاملة (`[startsAt, endsAt)`)، والنهاية الغائبة بلا حد. */
export interface ShowcaseWindow {
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}
