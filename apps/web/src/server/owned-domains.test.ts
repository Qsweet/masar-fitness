import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "../../../..");

/**
 * نطاقات لا يملكها النادي ولا تُكتب في المستودع إطلاقًا: كان أحدها عنوانًا احتياطيًا لروابط تحمل
 * رمز الطلب السري (الإيصال واستئناف الطلب وعودة الدفع). الأسماء مقسومة هنا كي لا يطابق الملف نفسه.
 */
const FORBIDDEN_HOSTS = [["masar", "alabtal", ".com"].join("")];

/** عنوان الموقع مصدره `SITE_URL` المتحقَّق منه وحده؛ لا بديل مكتوب بعد `??` أو `||`. */
const HARDCODED_SITE_FALLBACK = /SITE_URL\s*(\?\?|\|\|)\s*["'`]https?:/;

function trackedFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "-z", "apps", "packages", "deploy", ".github"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  return out.split("\0").filter((file) => /\.(ts|tsx|mjs|js|json|ya?ml|sh|md|css)$/.test(file));
}

describe("نطاقات الروابط الصادرة", () => {
  const files = trackedFiles().map((file) => ({
    file,
    text: readFileSync(resolve(REPO_ROOT, file), "utf8"),
  }));

  it("لا يرد نطاق غير مملوك في الكود أو النشر", () => {
    const hits = files
      .filter(({ text }) => FORBIDDEN_HOSTS.some((host) => text.toLowerCase().includes(host)))
      .map(({ file }) => file);
    expect(hits).toEqual([]);
  });

  it("لا عنوان موقع احتياطي مكتوب في الكود", () => {
    const hits = files
      .filter(({ file }) => !file.endsWith(".test.ts") && !file.endsWith(".md"))
      .filter(({ text }) => HARDCODED_SITE_FALLBACK.test(text))
      .map(({ file }) => file);
    expect(hits).toEqual([]);
  });
});
