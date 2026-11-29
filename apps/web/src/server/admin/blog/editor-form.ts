import {
  isBlogTopic,
  singleLine,
  sanitizeFreeText,
  type BlogTopic,
  type FieldIssue,
} from "@masar/domain";
import {
  articleDocSchema,
  DESCRIPTION_MAX,
  META_TITLE_MAX,
  TITLE_MAX,
  type ArticleDoc,
} from "@/content/blog/schema";
import type { ArticleTranslation, Block } from "@/content/blog/types";
import { readFormValues, type FormValues } from "../field-form";
import {
  BLOCK_COUNT,
  blockName,
  MAX_BLOCKS,
  sectionsToFields,
  type BlockField,
} from "./block-fields";
import { fieldsToSections } from "./block-sections";

/**
 * نموذج محرر المقال (القرار 121): لغة واحدة في كل مرة، والأخرى تبقى من النسخة الحالية. الموضوع والمؤلف
 * للمقال كله. القيم كما كُتبت تعود عند الرفض، ولكل حقل خطؤه.
 */
export const EDITOR_FIELDS = {
  id: "id",
  lockToken: "lockToken",
  locale: "locale",
  topic: "topic",
  authorId: "authorId",
  title: "title",
  metaTitle: "metaTitle",
  description: "description",
  summary: "summary",
  takeaways: "takeaways",
  coverId: "coverId",
  coverAlt: "coverAlt",
  /** «1» بعد عملية بنيوية لم تُحفظ: شريط الحفظ يبقى ظاهرًا */
  structure: "structure",
} as const;

export type EditorLocale = "ar" | "en";

type Doc = ArticleDoc["translations"]["ar"];

const RAW = { short: 200, text: 4_000, body: 20_000 };

const EMPTY: NonNullable<Doc> = { title: "", description: "", keyTakeaways: [], sections: [] };

function headFields(translation: Doc): Record<string, string> {
  const F = EDITOR_FIELDS;
  const t = translation ?? EMPTY;
  return {
    [F.title]: t.title,
    [F.metaTitle]: t.metaTitle ?? "",
    [F.description]: t.description,
    [F.summary]: t.summary ?? "",
    [F.takeaways]: t.keyTakeaways.join("\n"),
  };
}

function coverFields(translation: Doc): Record<string, string> {
  const cover = translation?.cover;
  return {
    [EDITOR_FIELDS.coverId]: cover?.assetId ?? "",
    [EDITOR_FIELDS.coverAlt]: cover?.alt ?? "",
  };
}

export function editorValues(input: {
  readonly id: string;
  readonly lockToken: string;
  readonly topic: BlogTopic;
  readonly authorId: string | null;
  readonly doc: ArticleDoc;
  readonly locale: EditorLocale;
}): FormValues {
  const translation: Doc = input.doc.translations[input.locale];
  const F = EDITOR_FIELDS;
  return {
    [F.id]: input.id,
    [F.lockToken]: input.lockToken,
    [F.locale]: input.locale,
    [F.topic]: input.topic,
    [F.authorId]: input.authorId ?? "",
    [F.structure]: "",
    ...headFields(translation),
    ...coverFields(translation),
    ...sectionsToFields(translation?.sections ?? []),
  };
}

function limits(formData: FormData): Record<string, number> {
  const raw = Number(formData.get(BLOCK_COUNT));
  const count = Number.isInteger(raw) && raw >= 0 && raw <= MAX_BLOCKS ? raw : 0;
  const fields: BlockField[] = ["kind", "text", "extra", "extra2"];
  const blocks = Array.from({ length: count }, (_, index) =>
    fields.map((field): [string, number] => [blockName(index, field), RAW.body]),
  ).flat();
  const short = Object.values(EDITOR_FIELDS).map((name): [string, number] => [name, RAW.short]);
  return {
    ...Object.fromEntries(short),
    [EDITOR_FIELDS.summary]: RAW.text,
    [EDITOR_FIELDS.takeaways]: RAW.text,
    [BLOCK_COUNT]: RAW.short,
    ...Object.fromEntries(blocks),
  };
}

export function readEditorValues(formData: FormData): FormValues {
  return readFormValues(formData, limits(formData));
}

export interface EditorChoices {
  /** من يجوز أن يُنسب إليه المقال: أشخاص النادي بصفة مؤلف */
  readonly authorIds: ReadonlySet<string>;
}

export interface EditorResult {
  readonly topic: BlogTopic;
  readonly authorId: string | null;
  readonly doc: ArticleDoc;
}

function text(
  issues: FieldIssue[],
  values: FormValues,
  name: string,
  max: number,
  required: boolean,
) {
  const value = singleLine(values[name] ?? "");
  if (required && value === "") {
    issues.push({ field: name, reason: "blog.editor.required" });
  } else if (value.length > max) {
    issues.push({ field: name, reason: "blog.editor.too_long" });
  }
  return value;
}

function takeaways(values: FormValues): string[] {
  const lines = (values[EDITOR_FIELDS.takeaways] ?? "").split("\n").map(singleLine);
  return [...new Set(lines.filter((line) => line !== ""))];
}

function cover(issues: FieldIssue[], values: FormValues) {
  const assetId = values[EDITOR_FIELDS.coverId] ?? "";
  const alt = singleLine(values[EDITOR_FIELDS.coverAlt] ?? "");
  if (assetId === "") {
    return undefined;
  }
  if (alt === "") {
    issues.push({ field: EDITOR_FIELDS.coverAlt, reason: "blog.editor.required" });
  }
  return { assetId, alt };
}

/** الترجمة المكتوبة بكل حقولها، أو null حين تُركت الإنجليزية فارغة كلها (لا ترجمة). */
function translationOf(
  values: FormValues,
  issues: FieldIssue[],
): Omit<ArticleTranslation, "sources"> | null {
  const F = EDITOR_FIELDS;
  const blank = [F.title, F.description, F.summary, F.takeaways].every(
    (name) => (values[name] ?? "").trim() === "",
  );
  if (values[F.locale] === "en" && blank && (values[BLOCK_COUNT] ?? "0") === "0") {
    return null;
  }
  const title = text(issues, values, F.title, TITLE_MAX, true);
  const metaTitle = text(issues, values, F.metaTitle, META_TITLE_MAX, false);
  const description = text(issues, values, F.description, DESCRIPTION_MAX, true);
  const summary = sanitizeFreeText(values[F.summary] ?? "");
  const sections = fieldsToSections(values);
  if (!sections.ok) {
    issues.push(...sections.issues);
  }
  return {
    title,
    ...optionalText({ metaTitle, summary }),
    description,
    keyTakeaways: takeaways(values),
    sections: sections.ok ? sections.sections : [],
    ...withCover(cover(issues, values)),
  };
}

/** الحقول الاختيارية الفارغة غائبة لا نصوص فارغة. */
function optionalText(fields: { readonly metaTitle: string; readonly summary: string }) {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ""));
}

function withCover(value: { readonly assetId: string; readonly alt: string } | undefined) {
  return value === undefined ? {} : { cover: value };
}

function article(values: FormValues, choices: EditorChoices, issues: FieldIssue[]) {
  const topic = values[EDITOR_FIELDS.topic] ?? "";
  const authorId = values[EDITOR_FIELDS.authorId] ?? "";
  if (!isBlogTopic(topic)) {
    issues.push({ field: EDITOR_FIELDS.topic, reason: "blog.editor.required" });
  }
  if (authorId !== "" && !choices.authorIds.has(authorId)) {
    issues.push({ field: EDITOR_FIELDS.authorId, reason: "blog.author_invalid" });
  }
  return {
    topic: isBlogTopic(topic) ? topic : "choosing",
    authorId: authorId === "" ? null : authorId,
  };
}

export type EditorParse =
  | { readonly ok: true; readonly value: EditorResult }
  | { readonly ok: false; readonly issues: readonly FieldIssue[]; readonly formError?: string };

/** الحقول ← نسخة المقال الجديدة: اللغة المحررة تحل محل نظيرتها، والأخرى كما هي. */
export function parseEditor(
  values: FormValues,
  current: ArticleDoc,
  choices: EditorChoices,
): EditorParse {
  const issues: FieldIssue[] = [];
  const locale: EditorLocale = values[EDITOR_FIELDS.locale] === "en" ? "en" : "ar";
  const meta = article(values, choices, issues);
  const translation = translationOf(values, issues);
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  const others = Object.fromEntries(
    Object.entries(current.translations).filter(([key]) => key !== locale),
  );
  const doc = {
    translations: translation === null ? others : { ...others, [locale]: translation },
  };
  const parsed = articleDocSchema.safeParse(doc);
  return parsed.success
    ? { ok: true, value: { ...meta, doc: parsed.data } }
    : { ok: false, issues: [], formError: "blog.editor.block_invalid" };
}

/** كل صور النسخة: أغلفة الترجمات وكتل الصور. */
export function docMediaIds(doc: ArticleDoc): string[] {
  const translations = [doc.translations.ar, doc.translations.en].filter(
    (item) => item !== undefined,
  );
  const blocks: Block[] = translations.flatMap((item) =>
    item.sections.flatMap((section) => section.blocks),
  );
  return [
    ...new Set([
      ...translations.flatMap((item) => (item.cover === undefined ? [] : [item.cover.assetId])),
      ...blocks.flatMap((block) => (block.type === "image" ? [block.assetId] : [])),
    ]),
  ];
}

export function docLocales(doc: ArticleDoc): EditorLocale[] {
  return (["ar", "en"] as const).filter((locale) => doc.translations[locale] !== undefined);
}
