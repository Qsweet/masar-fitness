import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * ENG-093: `IN (SELECT … LIMIT n)` لا يضمن الحد؛ قد يعيد المخطِّط الاستعلام الفرعي لكل صف. الصيغة المعتمدة
 * `WITH picked AS MATERIALIZED (SELECT … LIMIT n …)`. فحص نصي على كود الإنتاج: صيغة قديمة جديدة تفشل هنا.
 */
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const SOURCES = ["packages", "apps/web/src", "apps/web/scripts"];
const SKIPPED = /(?:\.test\.tsx?$|[\\/](?:node_modules|generated|test-support|dist)[\\/])/;
const IN_SUBQUERY = /\bIN\s*\(\s*SELECT\b/gi;

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !SKIPPED.test(path));
}

/** نص الاستعلام الفرعي من قوسه إلى القوس المقابل. */
function subqueryAt(text: string, start: number): string {
  let depth = 0;
  for (let index = text.indexOf("(", start); index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") depth -= 1;
    if (depth === 0) return text.slice(start, index);
  }
  return text.slice(start);
}

function limitedInSubqueries(text: string): string[] {
  return [...text.matchAll(IN_SUBQUERY)]
    .map((match) => subqueryAt(text, match.index))
    .filter((subquery) => /\bLIMIT\b/i.test(subquery));
}

describe("حد الدفعات في SQL", () => {
  it("الفحص يكشف الصيغة القديمة ويقبل المعتمدة", () => {
    const old =
      "DELETE FROM t WHERE (a, b) IN (\n SELECT a, b FROM t WHERE f(a) LIMIT 2 FOR UPDATE)";
    const safe = "WITH p AS MATERIALIZED (SELECT a FROM t LIMIT 2) DELETE FROM t USING p";
    expect(limitedInSubqueries(old)).toHaveLength(1);
    expect(limitedInSubqueries(`${safe}; SELECT 1 WHERE a IN (SELECT a FROM t) LIMIT 1`)).toEqual(
      [],
    );
  });

  it("لا `LIMIT` داخل `IN (SELECT …)` في كود الإنتاج", () => {
    const files = SOURCES.flatMap((source) => filesUnder(join(ROOT, source)));
    expect(files.length).toBeGreaterThan(100);
    const offenders = files
      .filter((path) => limitedInSubqueries(readFileSync(path, "utf8")).length > 0)
      .map((path) => relative(ROOT, path));
    expect(offenders).toEqual([]);
  });
});
