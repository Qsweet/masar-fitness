import { onBlock, type BlockHandlers } from "@/content/blog/block-dispatch";
import { blockSchema } from "@/content/blog/schema";
import type { Block, Section } from "@/content/blog/types";
import type { FormValues } from "../field-form";
import { segmentsToText, textToSegments } from "./segments";

/**
 * كتل المحرر في حقول نموذج مسطّحة (القرار 121): ‎`b.<n>.kind`‎ و`text` و`extra` و`extra2` لكل كتلة،
 * وعنوان القسم كتلة `heading` تبدأ قسمًا. ما كُتب يعود كما هو عند الرفض، والخادم وحده يبني الكتل.
 */
export const EDITOR_KINDS = [
  "heading",
  "paragraph",
  "list",
  "steps",
  "quote",
  "faq",
  "image",
  "note",
  "table",
  "recommendation",
] as const;
export type EditorKind = (typeof EDITOR_KINDS)[number];
export const MAX_BLOCKS = 150;
export const BLOCK_COUNT = "count";
const CELL_SEPARATOR = " | ";
const CELL_SPLIT = /\s*\|\s*/u;

export type BlockField = "kind" | "text" | "extra" | "extra2";

export function blockName(index: number, field: BlockField): string {
  return `b.${String(index)}.${field}`;
}

export function isEditorKind(value: string): value is EditorKind {
  return EDITOR_KINDS.some((kind) => kind === value);
}

/** نوع كتلة داخل قسم (كل الأنواع عدا عنوان القسم). */
export type ContentKind = Exclude<EditorKind, "heading">;

export function isContentKind(value: string): value is ContentKind {
  return value !== "heading" && isEditorKind(value);
}

interface Fields {
  readonly kind: EditorKind;
  readonly text?: string;
  readonly extra?: string;
  readonly extra2?: string;
}

const lines = (items: readonly string[]) => items.join("\n");

const TO_FIELDS: BlockHandlers<Fields> = {
  paragraph: (block) => ({ kind: "paragraph", text: segmentsToText(block.segments) }),
  list: (block) => ({ kind: "list", text: lines(block.items) }),
  steps: (block) => ({ kind: "steps", text: lines(block.items) }),
  table: (block) => ({
    kind: "table",
    extra: block.caption ?? "",
    text: lines([block.head, ...block.rows].map((row) => row.join(CELL_SEPARATOR))),
  }),
  note: (block) => ({ kind: "note", extra: block.title, text: block.text }),
  recommendation: () => ({ kind: "recommendation" }),
  quote: (block) => ({ kind: "quote", text: block.text, extra: block.cite ?? "" }),
  faq: (block) => ({ kind: "faq", text: block.question, extra: block.answer }),
  image: (block) => ({
    kind: "image",
    extra: block.assetId,
    text: block.alt,
    extra2: block.caption ?? "",
  }),
};

function put(target: Record<string, string>, index: number, fields: Fields): void {
  target[blockName(index, "kind")] = fields.kind;
  target[blockName(index, "text")] = fields.text ?? "";
  target[blockName(index, "extra")] = fields.extra ?? "";
  target[blockName(index, "extra2")] = fields.extra2 ?? "";
}

/** أقسام الترجمة ← حقول: عنوان كل قسم ثم كتله، وعدد الكتل. */
export function sectionsToFields(sections: readonly Section[]): Record<string, string> {
  const values: Record<string, string> = {};
  let index = 0;
  for (const section of sections) {
    put(values, index++, { kind: "heading", text: section.heading, extra: section.id });
    for (const block of section.blocks) {
      put(values, index++, onBlock(block, TO_FIELDS));
    }
  }
  values[BLOCK_COUNT] = String(index);
  return values;
}

export function blockCount(values: FormValues): number {
  const count = Number(values[BLOCK_COUNT] ?? "0");
  return Number.isInteger(count) && count >= 0 && count <= MAX_BLOCKS ? count : 0;
}

/** أسطر غير فارغة (العنصر لا يحوي سطرًا جديدًا). */
function splitLines(text: string): string[] {
  return text
    .replace(/\r/gu, "")
    .split("\n")
    .filter((line) => line.trim() !== "");
}

/** الحقل الاختياري: الفارغ غائب. */
function nonBlank(value: string): string | undefined {
  return value.trim() === "" ? undefined : value;
}

type Read = (field: BlockField) => string;

function table(read: Read) {
  const [head = [], ...rows] = splitLines(read("text")).map((line) =>
    line.trim().split(CELL_SPLIT),
  );
  const caption = nonBlank(read("extra"));
  return { type: "table", ...(caption === undefined ? {} : { caption }), head, rows };
}

function image(read: Read) {
  const caption = nonBlank(read("extra2"));
  return {
    type: "image",
    assetId: read("extra"),
    alt: read("text"),
    ...(caption === undefined ? {} : { caption }),
  };
}

const FROM_FIELDS: Readonly<Record<ContentKind, (read: Read) => unknown>> = {
  paragraph: (read) => ({ type: "paragraph", segments: textToSegments(read("text")) }),
  list: (read) => ({ type: "list", items: splitLines(read("text")) }),
  steps: (read) => ({ type: "steps", items: splitLines(read("text")) }),
  table,
  note: (read) => ({ type: "note", title: read("extra"), text: read("text") }),
  recommendation: () => ({ type: "recommendation", kind: "memberships" }),
  quote: (read) => {
    const cite = nonBlank(read("extra"));
    return { type: "quote", text: read("text"), ...(cite === undefined ? {} : { cite }) };
  },
  faq: (read) => ({ type: "faq", question: read("text"), answer: read("extra") }),
  image,
};

/** كتلة واحدة من حقولها، متحققًا منها بالمخطط نفسه، أو سبب رفضها. */
export function blockFromFields(kind: ContentKind, read: Read): Block | string {
  const parsed = blockSchema.safeParse(FROM_FIELDS[kind](read));
  if (!parsed.success) {
    return kind === "table" ? "blog.editor.table_shape" : "blog.editor.block_invalid";
  }
  const block: Block = parsed.data;
  if (block.type === "table" && block.rows.some((row) => row.length !== block.head.length)) {
    return "blog.editor.table_shape";
  }
  return block;
}
