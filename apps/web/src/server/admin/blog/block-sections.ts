import type { FieldIssue } from "@masar/domain";
import { SLUG_PATTERN } from "@/content/blog/schema";
import type { Section } from "@/content/blog/types";
import type { FormValues } from "../field-form";
import { rowOp } from "./row-ops";
import {
  BLOCK_COUNT,
  blockCount,
  blockFromFields,
  blockName,
  isContentKind,
  isEditorKind,
  MAX_BLOCKS,
  PLAN_INVALID,
  type BlockField,
  type ContentKind,
  type EditorKind,
} from "./block-fields";

/**
 * حقول الكتل ← أقسام المقال، والعمليات البنيوية (إضافة ونقل وحذف) على الحقول نفسها: تعمل بأزرار إرسال
 * حقيقية بلا JavaScript، والخادم يعيد رسم النموذج بالترتيب الجديد قبل أي حفظ.
 */
const RESERVED_IDS = new Set(["main", "top", "summary", "toc", "sources", "related"]);

interface Assembly {
  readonly sections: Section[];
  readonly issues: FieldIssue[];
  readonly ids: Set<string>;
}

function startSection(assembly: Assembly, index: number, read: (field: BlockField) => string) {
  const heading = read("text");
  const id = read("extra").trim();
  if (heading.trim() === "") {
    assembly.issues.push({ field: blockName(index, "text"), reason: "blog.editor.required" });
  }
  if (!SLUG_PATTERN.test(id) || RESERVED_IDS.has(id) || assembly.ids.has(id)) {
    assembly.issues.push({
      field: blockName(index, "extra"),
      reason: "blog.editor.anchor_invalid",
    });
  }
  assembly.ids.add(id);
  assembly.sections.push({ id, heading, blocks: [] });
}

function addBlock(
  assembly: Assembly,
  index: number,
  kind: ContentKind,
  read: (field: BlockField) => string,
) {
  const current = assembly.sections.at(-1);
  if (current === undefined) {
    assembly.issues.push({ field: blockName(index, "text"), reason: "blog.editor.heading_first" });
    return;
  }
  const block = blockFromFields(kind, read);
  if (typeof block === "string") {
    const field = block === PLAN_INVALID ? "extra" : "text";
    assembly.issues.push({ field: blockName(index, field), reason: block });
    return;
  }
  assembly.sections[assembly.sections.length - 1] = {
    ...current,
    blocks: [...current.blocks, block],
  };
}

export type SectionsResult =
  | { readonly ok: true; readonly sections: Section[] }
  | { readonly ok: false; readonly issues: FieldIssue[] };

/** الأقسام من الحقول، أو كل أخطاء الكتل بحقولها. القسم بلا كتلة خطأ على عنوانه. */
export function fieldsToSections(values: FormValues): SectionsResult {
  const assembly: Assembly = { sections: [], issues: [], ids: new Set() };
  /** موضع عنوان كل قسم وعدد الكتل المكتوبة تحته (صالحة أو مرفوضة). */
  const headings: { at: number; blocks: number }[] = [];
  for (let index = 0; index < blockCount(values); index++) {
    const read = (field: BlockField) => values[blockName(index, field)] ?? "";
    const kind = read("kind");
    if (kind === "heading") {
      headings.push({ at: index, blocks: 0 });
      startSection(assembly, index, read);
    } else if (isContentKind(kind)) {
      const last = headings.at(-1);
      if (last !== undefined) {
        last.blocks++;
      }
      addBlock(assembly, index, kind, read);
    }
  }
  for (const heading of headings.filter((item) => item.blocks === 0)) {
    assembly.issues.push({
      field: blockName(heading.at, "text"),
      reason: "blog.editor.empty_section",
    });
  }
  if (assembly.sections.length === 0) {
    assembly.issues.push({ field: BLOCK_COUNT, reason: "blog.editor.heading_first" });
  }
  return assembly.issues.length === 0
    ? { ok: true, sections: assembly.sections }
    : { ok: false, issues: assembly.issues };
}

type Row = Readonly<Record<BlockField, string>>;

const FIELDS: readonly BlockField[] = ["kind", "text", "extra", "extra2"];

function rowsOf(values: FormValues): Row[] {
  return Array.from({ length: blockCount(values) }, (_, index) => ({
    kind: values[blockName(index, "kind")] ?? "",
    text: values[blockName(index, "text")] ?? "",
    extra: values[blockName(index, "extra")] ?? "",
    extra2: values[blockName(index, "extra2")] ?? "",
  }));
}

function withRows(values: FormValues, rows: readonly Row[]): FormValues {
  const rest = Object.fromEntries(
    Object.entries(values).filter(([name]) => !name.startsWith("b.")),
  );
  const blocks = rows.flatMap((row, index) =>
    FIELDS.map((field): [string, string] => [blockName(index, field), row[field]]),
  );
  return { ...rest, ...Object.fromEntries(blocks), [BLOCK_COUNT]: String(rows.length) };
}

function newRow(kind: EditorKind, rows: readonly Row[]): Row {
  const used = new Set(rows.filter((row) => row.kind === "heading").map((row) => row.extra));
  let n = rows.length + 1;
  while (used.has(`section-${String(n)}`)) {
    n++;
  }
  return { kind, text: "", extra: kind === "heading" ? `section-${String(n)}` : "", extra2: "" };
}

/** عملية بنيوية من زر الإرسال (`add:paragraph`، `up:3`، `down:3`، `remove:3`)؛ غير المعروفة لا تغيّر شيئًا. */
export function applyBlockOp(values: FormValues, op: string): FormValues {
  const rows = rowsOf(values);
  const next = rowOp(rows, op, (kind) =>
    isEditorKind(kind) && rows.length < MAX_BLOCKS ? newRow(kind, rows) : null,
  );
  return next === rows ? values : withRows(values, next);
}
