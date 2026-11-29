import type { ReferenceInput, ReferenceRecord } from "@masar/db";
import { parseWholeNumber, singleLine, type FieldIssue } from "@masar/domain";
import { httpsUrl, isLanguageTag } from "@/content/blog/schema";
import { readFormValues, type FormValues } from "../field-form";
import { rowOp } from "./row-ops";

/**
 * نموذج مراجع النسخة (القرار 121): كل مرجع بحقوله، بترتيب أرقام الإحالة. الحفظ نسخة جديدة؛ ما لم يتغير
 * من مرجع يبقى محققًا (تنقله القاعدة). العمليات البنيوية كمحرر الكتل.
 */
export const REFERENCE_FIELDS = [
  "url",
  "title",
  "publisherAr",
  "publisherEn",
  "year",
  "lang",
  "accessed",
  "excerpt",
] as const;
export type ReferenceField = (typeof REFERENCE_FIELDS)[number];
export const REFERENCE_COUNT = "rcount";
export const MAX_REFERENCES = 40;
const LIMITS = { title: 400, publisher: 300, excerpt: 1_200, raw: 2_000 };
const YEARS = { min: 1900, max: 2100 };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

export function referenceName(index: number, field: ReferenceField): string {
  return `r.${String(index)}.${field}`;
}

type Row = Readonly<Record<ReferenceField, string>>;

function rowOf(reference: ReferenceInput): Row {
  return {
    url: reference.url,
    title: reference.title,
    publisherAr: reference.publisher.ar,
    publisherEn: reference.publisher.en,
    year: String(reference.year),
    lang: reference.lang ?? "",
    accessed: reference.accessedOn,
    excerpt: reference.excerpt,
  };
}

function withRows(base: FormValues, rows: readonly Row[]): FormValues {
  const rest = Object.fromEntries(Object.entries(base).filter(([name]) => !name.startsWith("r.")));
  const fields = rows.flatMap((row, index) =>
    REFERENCE_FIELDS.map((field): [string, string] => [referenceName(index, field), row[field]]),
  );
  return { ...rest, ...Object.fromEntries(fields), [REFERENCE_COUNT]: String(rows.length) };
}

export function referenceValues(base: FormValues, references: readonly ReferenceRecord[]) {
  return withRows(base, references.map(rowOf));
}

export function referenceCount(values: FormValues): number {
  const count = Number(values[REFERENCE_COUNT] ?? "0");
  return Number.isInteger(count) && count >= 0 && count <= MAX_REFERENCES ? count : 0;
}

function rowsOf(values: FormValues): Row[] {
  return Array.from({ length: referenceCount(values) }, (_, index) => {
    const entries = REFERENCE_FIELDS.map((field) => [
      field,
      values[referenceName(index, field)] ?? "",
    ]);
    return Object.fromEntries(entries) as Row;
  });
}

export function readReferenceValues(formData: FormData, fixed: readonly string[]): FormValues {
  const raw = Number(formData.get(REFERENCE_COUNT));
  const count = Number.isInteger(raw) && raw >= 0 && raw <= MAX_REFERENCES ? raw : 0;
  const names = Array.from({ length: count }, (_, index) =>
    REFERENCE_FIELDS.map((field) => referenceName(index, field)),
  ).flat();
  const limits = [...fixed, REFERENCE_COUNT, ...names].map((name): [string, number] => [
    name,
    LIMITS.raw,
  ]);
  return readFormValues(formData, Object.fromEntries(limits));
}

const EMPTY_ROW: Row = {
  url: "",
  title: "",
  publisherAr: "",
  publisherEn: "",
  year: "",
  lang: "",
  accessed: "",
  excerpt: "",
};

/** إضافة مرجع فارغ في النهاية، أو نقل مرجع، أو حذفه من النسخة القادمة (القديمة تبقى في السجل). */
export function applyReferenceOp(values: FormValues, op: string): FormValues {
  const rows = rowsOf(values);
  const next = rowOp(rows, op, () => (rows.length < MAX_REFERENCES ? EMPTY_ROW : null));
  return next === rows ? values : withRows(values, next);
}

function bounded(text: string, max: number): boolean {
  return text !== "" && text.length <= max;
}

function rowIssues(row: Row): ReferenceField[] {
  const year = parseWholeNumber(row.year);
  const bad: ReferenceField[] = [];
  const check = (field: ReferenceField, ok: boolean) => {
    if (!ok) {
      bad.push(field);
    }
  };
  check("url", httpsUrl.safeParse(row.url.trim()).success);
  check("title", bounded(singleLine(row.title), LIMITS.title));
  check("publisherAr", bounded(singleLine(row.publisherAr), LIMITS.publisher));
  check("publisherEn", bounded(singleLine(row.publisherEn), LIMITS.publisher));
  check("year", year !== null && year >= YEARS.min && year <= YEARS.max);
  check("lang", row.lang.trim() === "" || isLanguageTag(row.lang.trim()));
  check("accessed", ISO_DATE.test(row.accessed) && !Number.isNaN(Date.parse(row.accessed)));
  check("excerpt", row.excerpt.length <= LIMITS.excerpt);
  return bad;
}

function inputOf(row: Row): ReferenceInput {
  const lang = row.lang.trim();
  return {
    url: row.url.trim(),
    title: singleLine(row.title),
    publisher: { ar: singleLine(row.publisherAr), en: singleLine(row.publisherEn) },
    year: parseWholeNumber(row.year) ?? 0,
    lang: lang === "" ? null : lang,
    accessedOn: row.accessed,
    excerpt: row.excerpt.replace(/\r/gu, "").trim(),
  };
}

export type ReferencesParse =
  | { readonly ok: true; readonly references: ReferenceInput[] }
  | { readonly ok: false; readonly issues: FieldIssue[] };

export function parseReferences(values: FormValues): ReferencesParse {
  const rows = rowsOf(values);
  const issues = rows.flatMap((row, index) =>
    rowIssues(row).map((field) => ({
      field: referenceName(index, field),
      reason: "blog.editor.reference_invalid",
    })),
  );
  return issues.length === 0 ? { ok: true, references: rows.map(inputOf) } : { ok: false, issues };
}
