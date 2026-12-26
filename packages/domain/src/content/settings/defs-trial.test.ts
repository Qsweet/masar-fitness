import { describe, expect, it } from "vitest";
import { SETTINGS } from "./registry";

const context = { knownPaths: new Set<string>() };
const trial = (days: string) =>
  SETTINGS["yalla.trial"].validate({ enabled: true, days, meals: true }, context);

describe("إعداد التجربة المجانية (القرار 184)", () => {
  it("المدة من يوم إلى سبعة، والأرقام العربية تُقبل", () => {
    expect(trial("1").ok && trial("7").ok).toBe(true);
    expect(trial("٥")).toMatchObject({ ok: true, value: { days: "5" } });
  });

  it.each(["0", "8", "30"])("%s خارج الحدود", (days) => {
    expect(trial(days)).toMatchObject({
      ok: false,
      error: [{ field: "days", reason: "settings.trial_days" }],
    });
  });

  it("بصلاحية حقائق الموقع: المالك والمدير وحدهما", () => {
    expect(SETTINGS["yalla.trial"].permission).toBe("content.facts");
  });
});
