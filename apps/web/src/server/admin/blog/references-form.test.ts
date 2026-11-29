import type { ReferenceRecord } from "@masar/db";
import { describe, expect, it } from "vitest";
import {
  applyReferenceOp,
  parseReferences,
  referenceName,
  referenceValues,
} from "./references-form";

/** نموذج المراجع: يعود المرجع كما هو، وكل حقل ناقص خطأ بجانبه، والعمليات على الترتيب. */
const RECORD: ReferenceRecord = {
  id: "r1",
  position: 1,
  url: "https://example.org/a",
  title: "Title",
  publisher: { ar: "ناشر", en: "Publisher" },
  year: 2020,
  lang: "en",
  accessedOn: "2026-11-25",
  excerpt: "Quoted line.",
  verifiedAt: null,
  verifiedBy: null,
};

describe("نموذج المراجع", () => {
  it("المرجع يعود من حقوله كما هو", () => {
    const values = referenceValues({ id: "a" }, [RECORD]);
    expect(parseReferences(values)).toEqual({
      ok: true,
      references: [
        {
          url: RECORD.url,
          title: RECORD.title,
          publisher: RECORD.publisher,
          year: 2020,
          lang: "en",
          accessedOn: "2026-11-25",
          excerpt: "Quoted line.",
        },
      ],
    });
  });

  it("رابط http ولغة غير قانونية وسنة خارج المدى أخطاء بحقولها", () => {
    const values = {
      ...referenceValues({}, [RECORD]),
      [referenceName(0, "url")]: "http://example.org/a",
      [referenceName(0, "lang")]: "EN",
      [referenceName(0, "year")]: "1800",
    };
    const result = parseReferences(values);
    expect(result.ok ? [] : result.issues.map((issue) => issue.field)).toEqual([
      "r.0.url",
      "r.0.year",
      "r.0.lang",
    ]);
  });

  it("الإضافة والنقل والحذف", () => {
    const two = applyReferenceOp(referenceValues({}, [RECORD]), "add");
    expect(two.rcount).toBe("2");
    const moved = applyReferenceOp(two, "up:1");
    expect(moved[referenceName(1, "url")]).toBe(RECORD.url);
    expect(applyReferenceOp(moved, "remove:0").rcount).toBe("1");
    expect(applyReferenceOp(moved, "up:0")).toEqual(moved);
  });
});
