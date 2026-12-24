import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * حرّاس خط النص وسلّم الحروف (القرار 111) بفحص نصي للمصدر: التحميل المسبق للموقع العام وحده وبأوزان ما فوق الطيّة،
 * والأوزان والأحجام في CSS الموقع العام من الرموز فقط.
 */
const SRC = fileURLToPath(new URL("..", import.meta.url));
const IMPORTS_PRELOAD = /from\s+["'][^"']*\/text-font["']/;
const MIN_FONT_REM = 0.875;

function files(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path, pattern) : pattern.test(entry.name) ? [path] : [];
  });
}

const name = (path: string) => relative(SRC, path).replaceAll("\\", "/");
const read = (path: string) => readFileSync(path, "utf8");
/** CSS الموقع العام: كل شيء عدا اللوحة ووحدة الخط نفسها. */
const PUBLIC_CSS = files(SRC, /\.css$/).filter(
  (path) => !/(^|\/)admin(\/|\.css$)/.test(name(path)) && !name(path).endsWith("text-font.css"),
);

describe("خط النص: التحميل المسبق", () => {
  it("وحدة التحميل المسبق يستوردها تخطيط الموقع العام وحده (اللوحة لا تحمّل شيئًا مسبقًا)", () => {
    const importers = files(SRC, /\.(ts|tsx)$/)
      .filter((path) => !path.endsWith(".test.ts"))
      .filter((path) => IMPORTS_PRELOAD.test(read(path)))
      .map(name);
    expect(importers).toEqual(["app/[locale]/layout.tsx"]);
  });

  it("تُحمَّل مسبقًا الأوزان 400 و500 و600: كل ما يُرسم به نص فوق الطيّة (القرار 152)", () => {
    const source = read(join(SRC, "app", "text-font.ts"));
    expect(source).toMatch(/-400-normal\.woff2/);
    expect(source).toMatch(/-600-normal\.woff2/);
    expect(source).toMatch(/-500-normal\.woff2/);
  });

  it("fonts.ts (next/font، يحمّل مسبقًا كل ما فيه) بلا ملف IBM Plex", () => {
    expect(read(join(SRC, "app", "fonts.ts"))).not.toMatch(/plex/i);
  });

  it("الأوجه الثلاثة بـswap ومدى عربي، وبديل مقيس يثبّت ارتفاع السطر", () => {
    const css = read(join(SRC, "app", "text-font.css"));
    const faces = css.match(/@font-face\s*\{[^}]*font-family:\s*"Masar Text";[^}]*\}/g) ?? [];
    expect(faces.map((face) => /font-weight:\s*(\d+)/.exec(face)?.[1])).toEqual([
      "400",
      "500",
      "600",
    ]);
    for (const face of faces) {
      expect(face).toMatch(/font-display:\s*swap/);
      expect(face).toMatch(/unicode-range:\s*U\+0600-06FF/);
    }
    expect(css).toMatch(/"Masar Text Fallback";[^}]*ascent-override:[^}]*descent-override:/s);
  });
});

describe("سلّم الحروف في CSS الموقع العام", () => {
  it("لا وزن رقمي خارج الرموز", () => {
    const offenders = PUBLIC_CSS.filter((path) => /font-weight:\s*\d/.test(read(path))).map(name);
    expect(offenders).toEqual([]);
  });

  it("وزن الواجهة (800) لعنوان الواجهة وحده", () => {
    const users = PUBLIC_CSS.filter((path) =>
      /font-weight:\s*var\(--weight-display\)/.test(read(path)),
    ).map(name);
    expect(users).toEqual(["components/home/hero/hero.module.css"]);
  });

  it("لا حجم خط بالـrem تحت 14px", () => {
    const small = PUBLIC_CSS.flatMap((path) =>
      Array.from(read(path).matchAll(/font-size:\s*([0-9.]+)rem/g))
        .filter((match) => Number(match[1]) < MIN_FONT_REM)
        .map((match) => `${name(path)}: ${match[0]}`),
    );
    expect(small).toEqual([]);
  });

  it("لا تباعد حروف يصيب العربية: كل letter-spacing غير صفري تحت ‎:lang(en)‎ أو على أرقام", () => {
    const allowed = /:lang\(en\)|\.price|var\(--display-tracking\)|letter-spacing:\s*0;/;
    const spaced = PUBLIC_CSS.flatMap((path) =>
      Array.from(read(path).matchAll(/([^{}]+)\{[^{}]*letter-spacing:[^;]+;[^{}]*\}/g))
        .filter((match) => !allowed.test(match[0]))
        .map((match) => `${name(path)}: ${(match[1] ?? "").trim()}`),
    );
    expect(spaced).toEqual([]);
  });
});
