import { describe, expect, it, vi } from "vitest";
import { fill } from "@/i18n/fill";
import { getAdminDictionary } from "@/i18n/admin";
import { fieldFailure } from "./save-setting";

vi.mock("server-only", () => ({}));

const FIELD = "sections.0.body.ar";

describe("رسالة رفض رمز في نص الإعداد", () => {
  it.each([
    ["<", "أصغر من"],
    [">", "أكبر من"],
    ["{", "المعقوف الفاتح"],
    ["}", "المعقوف الغالق"],
  ])("تسمّي %s وتذكر موضعه", (mark, name) => {
    const failure = fieldFailure([
      { field: FIELD, reason: "settings.markup", detail: `${mark}|مدة ${mark} الاشتراك` },
    ]);
    const template = getAdminDictionary().errors["settings.markup"];
    const message = fill(template, { name: failure.fieldDetails?.[FIELD] ?? "" });
    expect(message).toContain(name);
    expect(message).toContain(`«مدة ${mark} الاشتراك»`);
  });

  it("قاعدة التدقيق باسمها، وتفصيل غيرهما كما هو", () => {
    const failure = fieldFailure([
      { field: "a", reason: "content.copy_lint", detail: "double-space|نص  نص" },
      { field: "b", reason: "content.too_long", detail: "90" },
      { field: "c", reason: "settings.required" },
    ]);
    expect(failure.fieldDetails).toEqual({ a: "مسافتان متتاليتان («نص  نص»)", b: "90" });
  });
});
