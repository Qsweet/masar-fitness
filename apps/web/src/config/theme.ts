/**
 * مظهر الموقع العام: يقرؤه الخادم من الكوكي ويكتبه زر التبديل في المتصفح. هنا لا في ملف `"use client"`:
 * ما يصدّره ذاك يصل الخادم مرجعًا لا قيمة، فلا تُقرأ الكوكي أبدًا.
 */
export type ThemeMode = "dark" | "light";

export const THEME_COOKIE = "masar_theme";

/** قيمة الكوكي من المتصفح: ما ليس «نهاريًا» صراحةً فالداكن الافتراضي. */
export function parseTheme(value: string | undefined): ThemeMode {
  return value === "light" ? "light" : "dark";
}
