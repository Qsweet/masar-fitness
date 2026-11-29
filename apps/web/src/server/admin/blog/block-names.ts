/**
 * أسماء حقول كتل المحرر وأنواعها (القرار 121)، بلا اعتماد على المخطط: يستوردها مكوّن المحرر في المتصفح.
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
