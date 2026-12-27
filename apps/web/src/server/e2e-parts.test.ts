import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { E2E_PARTS, projectsOfPart } from "../../e2e/parts";

const WORKFLOW = new URL("../../../../.github/workflows/ci.yml", import.meta.url);
const all = Object.values(E2E_PARTS)
  .flat()
  .map((name) => ({ name, dependencies: ["public-text"] }));

describe("أجزاء اختبارات المتصفح", () => {
  it("كل جزء له جهاز في CI، ولا جهاز بلا جزء", () => {
    const listed = /part: \[([^\]]+)\]/u.exec(readFileSync(WORKFLOW, "utf8"))?.[1];
    expect(listed?.split(",").map((part) => part.trim())).toEqual(Object.keys(E2E_PARTS));
  });

  it("الأجزاء معًا كل المشاريع، ومشروع بلا جزء يوقف التشغيل", () => {
    const run = Object.keys(E2E_PARTS).flatMap((part) => projectsOfPart(part, all));
    expect(run.map((project) => project.name)).toEqual(all.map((project) => project.name));
    expect(() => projectsOfPart(undefined, [...all, { name: "forgotten" }])).toThrow("forgotten");
    expect(() => projectsOfPart("missing", all)).toThrow("E2E_PART");
  });

  it("يبقى الترتيب داخل الجزء ويسقط ما في جهاز آخر", () => {
    expect(projectsOfPart("site", all)[1]?.dependencies).toEqual(["public-text"]);
    expect(projectsOfPart("store", all)[0]?.dependencies).toEqual([]);
  });
});
