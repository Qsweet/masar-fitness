import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { E2E_PARTS, machineNames, projectsOfPart, shardOfPart } from "../../e2e/parts";

const WORKFLOW = new URL("../../../../.github/workflows/ci.yml", import.meta.url);
const all = Object.values(E2E_PARTS)
  .flat()
  .map((name) => ({ name, dependencies: ["public-text"] }));

describe("أجزاء اختبارات المتصفح", () => {
  it("كل جزء له جهاز في CI، ولا جهاز بلا جزء", () => {
    const listed = /part:\s*\[([^\]]+)\]/u.exec(readFileSync(WORKFLOW, "utf8"))?.[1];
    const machines = listed?.split(",").map((part) => part.trim());
    expect(machines?.filter((part) => part !== "")).toEqual(machineNames());
  });

  it("الأجزاء معًا كل المشاريع، ومشروع بلا جزء يوقف التشغيل", () => {
    const run = Object.keys(E2E_PARTS).flatMap((part) => projectsOfPart(part, all));
    expect(run.map((project) => project.name)).toEqual(all.map((project) => project.name));
    expect(() => projectsOfPart(undefined, [...all, { name: "forgotten" }])).toThrow("forgotten");
    expect(() => projectsOfPart("missing", all)).toThrow("E2E_PART");
  });

  it("الجزء المقسوم كل أقسامه على أجهزته، ولكل قسم مشاريع الجزء نفسها", () => {
    expect(shardOfPart("admin-desktop-2")).toEqual({ current: 2, total: 2 });
    expect(projectsOfPart("admin-desktop-1", all).map((project) => project.name)).toEqual(
      E2E_PARTS["admin-desktop"],
    );
    expect(shardOfPart("site")).toBeNull();
    expect(() => projectsOfPart("admin-desktop-3", all)).toThrow("E2E_PART");
  });

  it("يبقى الترتيب داخل الجزء ويسقط ما في جهاز آخر", () => {
    expect(projectsOfPart("site", all)[1]?.dependencies).toEqual(["public-text"]);
    expect(projectsOfPart("store", all)[0]?.dependencies).toEqual([]);
  });
});
