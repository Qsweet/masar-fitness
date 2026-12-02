import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(
  fileURLToPath(new URL("./engagement-actions.ts", import.meta.url)),
  "utf8",
);

describe("engagement-actions SQL schema alignment", () => {
  it("يدرج في digital_hydration بالمفتاح المركّب (order_id, recorded_on) دون عمود id غير الموجود", () => {
    expect(SOURCE).toContain(
      "INSERT INTO digital_hydration (order_id, recorded_on, water_cups, protein_grams, updated_at)",
    );
    expect(SOURCE).not.toContain("INSERT INTO digital_hydration (id,");
    expect(SOURCE).toContain("ON CONFLICT (order_id, recorded_on) DO UPDATE SET");
  });
});
