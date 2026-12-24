import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { ThemeMode } from "@/config/theme";
import { ThemeToggle } from "./theme-toggle";

function markup(serverTheme: ThemeMode): string {
  const labels = { toLightLabel: "نهاري", toDarkLabel: "ليلي" };
  return renderToStaticMarkup(createElement(ThemeToggle, { serverTheme, ...labels }));
}

it("زر المظهر في HTML الخادم يطابق المظهر المرسوم: اسمه الفعل المقابل", () => {
  expect(markup("light")).toMatch(/aria-label="ليلي".*aria-pressed="true"/);
  expect(markup("dark")).toMatch(/aria-label="نهاري".*aria-pressed="false"/);
});
