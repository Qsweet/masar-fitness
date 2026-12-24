import { readdirSync, readFileSync, statSync } from "node:fs";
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

/** الملفات المحمّلة مسبقًا الثلاثة معًا: 72KB بعد الاقتطاع، وكانت 134KB (ENG-079). */
const MAX_PRELOADED_FONT_BYTES = 75_000;
const HEX = 16;

/** كل حرف في مدى `unicode-range` لأول وجه بهذا الاسم. */
function codePoints(css: string, family: string): Set<number> {
  const face = new RegExp(`"${family}";[^}]*unicode-range:([^;]+);`, "s").exec(css)?.[1] ?? "";
  const points = new Set<number>();
  for (const [, from = "", to = from] of face.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/g)) {
    for (let code = parseInt(from, HEX); code <= parseInt(to, HEX); code += 1) {
      points.add(code);
    }
  }
  return points;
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

  it("الأوجه الثلاثة بـswap وملف مقتطع، وبديل مقيس يثبّت ارتفاع السطر", () => {
    const css = read(join(SRC, "app", "text-font.css"));
    const faces = css.match(/@font-face\s*\{[^}]*font-family:\s*"Masar Text";[^}]*\}/g) ?? [];
    expect(faces.map((face) => /font-weight:\s*(\d+)/.exec(face)?.[1])).toEqual([
      "400",
      "500",
      "600",
    ]);
    for (const face of faces) {
      expect(face).toMatch(/font-display:\s*swap/);
      expect(face).toMatch(/core-\d00-normal\.woff2/);
    }
    expect(css).toMatch(/"Masar Text Fallback";[^}]*ascent-override:[^}]*descent-override:/s);
  });
});

describe("خط النص: الملف المقتطع والبدائل المطابقة (ENG-079)", () => {
  const css = read(join(SRC, "app", "text-font.css"));

  it("المدى الشائع والبقية لا يتداخلان، ومعًا كل العربية", () => {
    const core = codePoints(css, "Masar Text");
    const rest = codePoints(css, "Masar Text Extended");
    expect([...core].filter((code) => rest.has(code))).toEqual([]);
    for (let code = 0x0600; code <= 0x06ff; code += 1) {
      expect(core.has(code) || rest.has(code), code.toString(HEX)).toBe(true);
    }
    for (const letter of "ابتثجحخدذرزسشصضطظعغفقكلمنهويءأإآؤئىةپچژڤگکی٠٩؟،؛") {
      expect(core.has(letter.codePointAt(0) ?? 0), letter).toBe(true);
    }
  });

  it("المحمَّل مسبقًا من خط النص تحت 75KB", () => {
    const bytes = files(join(SRC, "assets", "fonts"), /-core-\d00-normal\.woff2$/).map(
      (path) => statSync(path).size,
    );
    expect(bytes).toHaveLength(3);
    expect(bytes.reduce((sum, size) => sum + size, 0)).toBeLessThanOrEqual(
      MAX_PRELOADED_FONT_BYTES,
    );
  });

  it("لكل وزن بديل مضبوط العرض على أندرويد ولينكس، للنص وللعناوين", () => {
    for (const [family, weights] of [
      ["Masar Text Android", ["400", "500", "600"]],
      ["Masar Text Linux", ["400", "500", "600"]],
      ["Masar Display Android", ["600", "700", "800"]],
      ["Masar Display Linux", ["600", "700", "800"]],
    ] as const) {
      const faces = css.match(new RegExp(`@font-face \\{[^}]*"${family}";[^}]*\\}`, "g")) ?? [];
      expect(faces.map((face) => /font-weight: (\d+)/.exec(face)?.[1])).toEqual(weights);
      expect(faces.every((face) => /size-adjust: [\d.]+%/.test(face))).toBe(true);
    }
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
