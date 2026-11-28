import "server-only";
import { showcaseReferences, type ShowcaseOfferRecord } from "@masar/db";
import {
  CONTENT_LOCALES,
  formatZonedDateTime,
  validateShowcaseOffer,
  type ContentLocale,
  type Result,
  type ShowcaseOfferContent,
  type ShowcaseIssue,
  type ShowcaseOfferInput,
} from "@masar/domain";
import { getDb } from "../../db";
import { readFormValues, type FormFailure, type FormValues } from "../field-form";
import { isUuid } from "../form";
import {
  CHECKED,
  SHOWCASE_FIELDS,
  SHOWCASE_TEXTS,
  showcaseTextName,
  type ShowcaseTextField,
} from "./showcase-form-names";

/**
 * نموذج عرض الواجهة ↔ مدخل المجال (القرار 116). المراجع (الباقة وعرض التسعير والصورة) من نادي الموظف
 * وحده؛ معرّف ليس UUID يُعامل غير موجود. ما كُتب يعود كما هو عند الرفض.
 */
const RAW = { text: 1_200, short: 40, id: 36 };

function limits(): Record<string, number> {
  const texts = SHOWCASE_TEXTS.flatMap((field) =>
    CONTENT_LOCALES.map((locale): [string, number] => [showcaseTextName(field, locale), RAW.text]),
  );
  const ids = [SHOWCASE_FIELDS.id, SHOWCASE_FIELDS.imageId, SHOWCASE_FIELDS.productId];
  return {
    ...Object.fromEntries(texts),
    ...Object.fromEntries(ids.map((name) => [name, RAW.id])),
    [SHOWCASE_FIELDS.promotionId]: RAW.id,
    ...Object.fromEntries(
      [
        SHOWCASE_FIELDS.lockToken,
        SHOWCASE_FIELDS.cta,
        SHOWCASE_FIELDS.showPrice,
        SHOWCASE_FIELDS.groupSize,
        SHOWCASE_FIELDS.startsAt,
        SHOWCASE_FIELDS.endsAt,
        SHOWCASE_FIELDS.sortOrder,
        SHOWCASE_FIELDS.visible,
      ].map((name) => [name, RAW.short]),
    ),
  };
}

export function readShowcaseValues(formData: FormData): FormValues {
  return readFormValues(formData, limits());
}

function localized(values: FormValues, field: ShowcaseTextField) {
  const of = (locale: ContentLocale) => values[showcaseTextName(field, locale)] ?? "";
  return { ar: of("ar"), en: of("en") };
}

/** معرّف بشكله أو فارغ: النص العابث لا يصل إلى القاعدة ويُرفض «غير موجود». */
function idOf(values: FormValues, name: string): string {
  const raw = values[name] ?? "";
  return raw === "" || isUuid(raw) ? raw : "unknown";
}

export function showcaseInput(values: FormValues): ShowcaseOfferInput {
  const read = (name: string) => values[name] ?? "";
  return {
    title: localized(values, "title"),
    description: localized(values, "description"),
    badge: localized(values, "badge"),
    whatsappMessage: localized(values, "whatsappMessage"),
    imageId: idOf(values, SHOWCASE_FIELDS.imageId),
    cta: read(SHOWCASE_FIELDS.cta),
    productId: idOf(values, SHOWCASE_FIELDS.productId),
    promotionId: idOf(values, SHOWCASE_FIELDS.promotionId),
    showPrice: read(SHOWCASE_FIELDS.showPrice) === CHECKED,
    groupSize: read(SHOWCASE_FIELDS.groupSize),
    startsAt: read(SHOWCASE_FIELDS.startsAt),
    endsAt: read(SHOWCASE_FIELDS.endsAt),
    sortOrder: read(SHOWCASE_FIELDS.sortOrder),
    visible: read(SHOWCASE_FIELDS.visible) === CHECKED,
  };
}

function failureOf(issues: readonly ShowcaseIssue[]): FormFailure {
  return {
    error: null,
    fields: Object.fromEntries(issues.map((issue) => [issue.field, issue.reason])),
    fieldDetails: Object.fromEntries(
      issues.flatMap((issue) => (issue.detail === undefined ? [] : [[issue.field, issue.detail]])),
    ),
  };
}

export async function parseShowcase(
  clubId: string,
  values: FormValues,
  timeZone: string,
): Promise<Result<ShowcaseOfferContent, FormFailure>> {
  const input = showcaseInput(values);
  const imageId = isUuid(input.imageId) ? input.imageId : "";
  const refs = await showcaseReferences(getDb(), clubId, { imageId, timeZone });
  const result = validateShowcaseOffer(input, refs);
  return result.ok ? result : { ok: false, error: failureOf(result.error) };
}

const flag = (on: boolean) => (on ? CHECKED : "");

/** عرض محفوظ ← قيم نموذجه، والوقت بمنطقة النادي. */
export function showcaseValues(record: ShowcaseOfferRecord, timeZone: string): FormValues {
  const { content } = record;
  const texts = SHOWCASE_TEXTS.flatMap((field) =>
    CONTENT_LOCALES.map((locale): [string, string] => [
      showcaseTextName(field, locale),
      content[field][locale],
    ]),
  );
  const time = (at: Date | null) => (at === null ? "" : formatZonedDateTime(at, timeZone));
  return {
    ...Object.fromEntries(texts),
    [SHOWCASE_FIELDS.imageId]: content.imageId ?? "",
    [SHOWCASE_FIELDS.cta]: content.cta,
    [SHOWCASE_FIELDS.productId]: content.productId ?? "",
    [SHOWCASE_FIELDS.promotionId]: content.promotionId ?? "",
    [SHOWCASE_FIELDS.showPrice]: flag(content.showPrice),
    [SHOWCASE_FIELDS.groupSize]: content.groupSize === null ? "" : String(content.groupSize),
    [SHOWCASE_FIELDS.startsAt]: time(content.startsAt),
    [SHOWCASE_FIELDS.endsAt]: time(content.endsAt),
    [SHOWCASE_FIELDS.sortOrder]: String(content.sortOrder),
    [SHOWCASE_FIELDS.visible]: flag(content.visible),
  };
}

/** عرض جديد: زر واتساب، يبدأ الآن بتوقيت النادي، مخفي حتى يُختار «ظاهر». */
export function newShowcaseValues(now: Date, timeZone: string): FormValues {
  return {
    [SHOWCASE_FIELDS.cta]: "whatsapp",
    [SHOWCASE_FIELDS.startsAt]: formatZonedDateTime(now, timeZone),
    [SHOWCASE_FIELDS.sortOrder]: "0",
  };
}
