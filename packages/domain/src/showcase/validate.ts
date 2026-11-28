import { isInScope, type PromotionScope } from "../commerce/pricing/promotion";
import { normalizeSlideText } from "../content/slider/text";
import { parseSchedule } from "../content/slider/schedule";
import { CONTENT_LOCALES, type ContentLocale } from "../content/locale";
import { parseWholeNumber } from "../field-input";
import { err, ok, type Result } from "../result";
import {
  SHOWCASE_BADGE_LIMIT,
  SHOWCASE_DESCRIPTION_LIMIT,
  SHOWCASE_GROUP_MAX,
  SHOWCASE_GROUP_MIN,
  SHOWCASE_MESSAGE_LIMIT,
  SHOWCASE_SORT_MAX,
  SHOWCASE_TITLE_LIMIT,
} from "./limits";
import { SHOWCASE_CTA_KINDS, type ShowcaseCtaKind, type ShowcaseOfferContent } from "./types";

/**
 * التحقق من عرض الواجهة قبل حفظه (القرار 116): نصوصه بقواعد نصوص المحتوى، ثم مراجعه من نادي الموظف
 * وحده (باقة، عرض تسعير تلقائي يشملها، صورة من المكتبة)، ثم القواعد المترابطة. كل الأخطاء معًا.
 */
type Localized = Readonly<Record<ContentLocale, string>>;

/** خطأ حقل بسببه، وما يُملأ في نصه (حد الطول، قاعدة التدقيق). */
export interface ShowcaseIssue {
  readonly field: string;
  readonly reason: string;
  readonly detail?: string;
}

/** أول سبب لكل حقل. */
class IssueList {
  readonly #issues: ShowcaseIssue[] = [];

  add(field: string, reason: string, detail?: string): void {
    if (!this.#issues.some((issue) => issue.field === field)) {
      this.#issues.push(detail === undefined ? { field, reason } : { field, reason, detail });
    }
  }

  get all(): readonly ShowcaseIssue[] {
    return this.#issues;
  }

  get empty(): boolean {
    return this.#issues.length === 0;
  }
}

export interface ShowcaseOfferInput {
  readonly title: Localized;
  readonly description: Localized;
  readonly badge: Localized;
  readonly whatsappMessage: Localized;
  readonly imageId: string;
  readonly cta: string;
  readonly productId: string;
  readonly promotionId: string;
  readonly showPrice: boolean;
  readonly groupSize: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly sortOrder: string;
  readonly visible: boolean;
}

export interface ShowcasePromotionRef {
  /** بلا رمز: يُطبَّق في السلة وحده، فالعرض المعروض هو ما يدفعه العميل. */
  readonly automatic: boolean;
  readonly archived: boolean;
  readonly scope: PromotionScope;
}

/** ما يجوز ربطه من نادي الموظف: الباقات غير المؤرشفة، وعروض التسعير، وصور المكتبة. */
export interface ShowcaseReferences {
  readonly products: ReadonlySet<string>;
  readonly promotions: ReadonlyMap<string, ShowcasePromotionRef>;
  readonly images: ReadonlySet<string>;
  readonly timeZone: string;
}

const TEXT_LIMITS = {
  title: SHOWCASE_TITLE_LIMIT,
  description: SHOWCASE_DESCRIPTION_LIMIT,
  badge: SHOWCASE_BADGE_LIMIT,
  whatsappMessage: SHOWCASE_MESSAGE_LIMIT,
} as const;
type TextField = keyof typeof TEXT_LIMITS;
const TEXT_FIELDS = Object.keys(TEXT_LIMITS) as TextField[];

function localizedText(input: ShowcaseOfferInput, field: TextField, issues: IssueList): Localized {
  const result: Record<ContentLocale, string> = { ar: "", en: "" };
  for (const locale of CONTENT_LOCALES) {
    const value = normalizeSlideText(input[field][locale], locale, TEXT_LIMITS[field]);
    if (value.ok) {
      result[locale] = value.value;
    } else {
      issues.add(`${field}.${locale}`, value.error.reason, value.error.detail);
    }
  }
  return result;
}

function requireBoth(text: Localized, field: TextField, issues: IssueList, reason: string): void {
  for (const locale of CONTENT_LOCALES) {
    if (text[locale] === "") {
      issues.add(`${field}.${locale}`, reason);
    }
  }
}

function texts(input: ShowcaseOfferInput, cta: ShowcaseCtaKind | undefined, issues: IssueList) {
  const values = Object.fromEntries(
    TEXT_FIELDS.map((field) => [field, localizedText(input, field, issues)]),
  ) as Record<TextField, Localized>;
  requireBoth(values.title, "title", issues, "showcase.title_required");
  if (cta === "whatsapp") {
    requireBoth(values.whatsappMessage, "whatsappMessage", issues, "showcase.message_required");
  }
  return { ...values, whatsappMessage: cta === "whatsapp" ? values.whatsappMessage : EMPTY };
}

const EMPTY: Localized = { ar: "", en: "" };

function boundedNumber(raw: string, min: number, max: number): number | null {
  const value = parseWholeNumber(raw);
  return value === null || value < min || value > max ? null : value;
}

function promotionIssue(input: ShowcaseOfferInput, refs: ShowcaseReferences): string | null {
  const promotion = refs.promotions.get(input.promotionId);
  if (promotion === undefined || promotion.archived) {
    return "showcase.promotion_unknown";
  }
  if (!promotion.automatic) {
    return "showcase.promotion_coupon";
  }
  if (input.productId === "") {
    return "showcase.promotion_needs_product";
  }
  return isInScope(promotion.scope, input.productId) ? null : "showcase.promotion_scope";
}

function referenceIssues(input: ShowcaseOfferInput, refs: ShowcaseReferences, issues: IssueList) {
  if (input.productId !== "" && !refs.products.has(input.productId)) {
    issues.add("productId", "showcase.product_unknown");
  }
  if (input.imageId !== "" && !refs.images.has(input.imageId)) {
    issues.add("imageId", "showcase.image_unknown");
  }
  const promotion = input.promotionId === "" ? null : promotionIssue(input, refs);
  if (promotion !== null) {
    issues.add("promotionId", promotion);
  }
}

function ruleIssues(
  input: ShowcaseOfferInput,
  cta: ShowcaseCtaKind | undefined,
  issues: IssueList,
) {
  if (cta === undefined) {
    issues.add("cta", "showcase.cta_unknown");
  } else if (cta === "buy" && input.productId === "") {
    issues.add("productId", "showcase.product_required");
  }
  if (input.showPrice && input.productId === "") {
    issues.add("showPrice", "showcase.price_needs_product");
  }
  if (input.groupSize.trim() === "") {
    return;
  }
  if (boundedNumber(input.groupSize, SHOWCASE_GROUP_MIN, SHOWCASE_GROUP_MAX) === null) {
    issues.add("groupSize", "showcase.group_invalid");
  } else if (!input.showPrice) {
    issues.add("groupSize", "showcase.group_needs_price");
  }
}

/** المربوط بعرض تسعير يأخذ نافذته منه، فحقلا الوقت يُتركان؛ غيره يحتاج بداية. */
function windowOf(input: ShowcaseOfferInput, timeZone: string, issues: IssueList) {
  if (input.promotionId !== "") {
    return { startsAt: null, endsAt: null };
  }
  const schedule = parseSchedule(input, timeZone);
  if (!schedule.ok) {
    issues.add(schedule.error.field, schedule.error.reason);
    return { startsAt: null, endsAt: null };
  }
  if (schedule.value.startsAt === null) {
    issues.add("startsAt", "showcase.starts_required");
  }
  return schedule.value;
}

export function validateShowcaseOffer(
  input: ShowcaseOfferInput,
  refs: ShowcaseReferences,
): Result<ShowcaseOfferContent, readonly ShowcaseIssue[]> {
  const issues = new IssueList();
  const cta = SHOWCASE_CTA_KINDS.find((kind) => kind === input.cta);
  const text = texts(input, cta, issues);
  referenceIssues(input, refs, issues);
  ruleIssues(input, cta, issues);
  const window = windowOf(input, refs.timeZone, issues);
  const sortOrder = boundedNumber(input.sortOrder, 0, SHOWCASE_SORT_MAX);
  if (sortOrder === null) {
    issues.add("sortOrder", "showcase.sort_invalid");
  }
  if (!issues.empty || cta === undefined || sortOrder === null) {
    return err(issues.all);
  }
  const groupSize = input.groupSize.trim() === "" ? null : parseWholeNumber(input.groupSize);
  return ok({
    ...text,
    imageId: input.imageId === "" ? null : input.imageId,
    cta,
    productId: input.productId === "" ? null : input.productId,
    promotionId: input.promotionId === "" ? null : input.promotionId,
    showPrice: input.showPrice,
    groupSize,
    ...window,
    sortOrder,
    visible: input.visible,
  });
}
