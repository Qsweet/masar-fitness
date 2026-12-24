import { describe, expect, it } from "vitest";
import { parseTheme, THEME_COOKIE } from "./theme";

describe("مظهر الموقع العام", () => {
  it("النهاري لمن اختاره صراحةً وحده، والداكن لكل ما سواه", () => {
    expect(parseTheme("light")).toBe("light");
    for (const value of ["dark", "", "LIGHT", "light;", undefined]) {
      expect(parseTheme(value)).toBe("dark");
    }
  });

  it("اسم الكوكي ثابت: تغييره يضيّع اختيار كل زائر", () => {
    expect(THEME_COOKIE).toBe("masar_theme");
  });
});
