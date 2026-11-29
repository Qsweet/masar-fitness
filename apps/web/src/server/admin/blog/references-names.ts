/** أسماء حقول مراجع النسخة (القرار 121): يستوردها النموذج في المتصفح. */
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

export function referenceName(index: number, field: ReferenceField): string {
  return `r.${String(index)}.${field}`;
}
