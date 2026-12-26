import { MAX_AMOUNT_MINOR } from "../../commerce/pricing/limits";
import { DomainError } from "../../errors";
import type { Validated } from "../../field-input";
import { err, ok, type Result } from "../../result";
import { parseSarAmount } from "../../sar-amount";
import {
  validateProductDraft,
  type ProductIdentity,
  type ProductIdentityInput,
} from "./product-draft";
import type { ProductKind } from "./sellable";

/**
 * مدد يلا ستارت (القرار 174): كل مدة منتج `digital_program` مستقل بسعره وأيام وصوله، والمحتوى واحد يُنسخ
 * آليًّا لا يدويًّا. المدد قائمة مغلقة يختار منها المالك؛ مدة قائمة خارجها تبقى كما هي حتى يغيّرها.
 */
const WEEK_DAYS = 7;
const MONTH_DAYS = 30;
const QUARTER_DAYS = 90;
const HALF_YEAR_DAYS = 180;
const YEAR_DAYS = 365;
export const DIGITAL_ACCESS_DAYS = [
  WEEK_DAYS,
  MONTH_DAYS,
  QUARTER_DAYS,
  HALF_YEAR_DAYS,
  YEAR_DAYS,
] as const;
export type DigitalAccessDays = (typeof DIGITAL_ACCESS_DAYS)[number];

export function isDigitalAccessDays(value: unknown): value is DigitalAccessDays {
  return DIGITAL_ACCESS_DAYS.some((days) => days === value);
}

/** أيام الوصول كما كُتبت: من القائمة، أو المدة الحالية نفسها إن كانت خارجها. */
export function parseDigitalAccessDays(
  text: string,
  current: number | null = null,
): Result<number, DomainError> {
  const value = /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null;
  return value !== null && (isDigitalAccessDays(value) || value === current)
    ? ok(value)
    : err(new DomainError("validation", "catalog.access_days_invalid", { field: "accessDays" }));
}

/** الأنواع التي تُنشر وتُخفى وتُؤرشف من اللوحة: ما يُحرَّر في شاشة الباقات، والبرنامج الرقمي. */
export function hasProductStatusActions(kind: ProductKind): boolean {
  return kind === "membership" || kind === "addon" || kind === "digital_program";
}

export interface DigitalTierInput extends Omit<ProductIdentityInput, "tierAr" | "tierEn"> {
  readonly slug: string;
  readonly price: string;
  readonly accessDays: string;
}

export interface DigitalTierDraft {
  readonly slug: string;
  readonly identity: ProductIdentity;
  /** بالهللة، شامل الضريبة. */
  readonly priceMinor: number;
  readonly accessDays: number;
}

/**
 * مدة جديدة: الهوية والسعر بقواعد منتجات الكتالوج نفسها (تُفحص كمنتج بلا مدة أشهر)، والأيام من القائمة.
 */
export function validateDigitalTier(input: DigitalTierInput): Validated<DigitalTierDraft> {
  const draft = validateProductDraft({
    ...input,
    kind: "addon",
    tierAr: "",
    tierEn: "",
    durationMonths: "",
    bonusMonths: "0",
    benefits: [],
  });
  const days = parseDigitalAccessDays(input.accessDays);
  const issues = [
    ...(draft.ok ? [] : draft.error),
    ...(days.ok ? [] : [{ field: "accessDays", reason: days.error.reason }]),
  ];
  if (!draft.ok || !days.ok) {
    return err(issues);
  }
  return ok({
    slug: draft.value.slug,
    identity: draft.value.identity,
    priceMinor: draft.value.terms.priceMinor,
    accessDays: days.value,
  });
}

/** سعر مدة قائمة كما كُتب بالريال، بقواعد سعر الكتالوج: موجب وبلا كسر في الهللة. */
export function parseDigitalTierPrice(text: string): Result<number, DomainError> {
  const parsed = parseSarAmount(text);
  if (!parsed.ok) {
    return err(new DomainError("validation", parsed.error.reason, { field: "price" }));
  }
  return parsed.value > 0 && parsed.value <= MAX_AMOUNT_MINOR
    ? ok(parsed.value)
    : err(new DomainError("validation", "catalog.price_not_positive", { field: "price" }));
}
