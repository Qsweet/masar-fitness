import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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
  const present = trackedFiles().filter((file) => existsSync(resolve(REPO_ROOT, file)));
  const files = present.map((file) => ({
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

/**
 * خدمات خارجية يُسمح بكتابة مضيفها حرفيًا في رابط. يغطي الحارس: روابط `http(s)://` بمضيف حرفي في أسطر
 * غير التعليق من `apps/web/src` عدا الاختبارات. لا يغطي: المضيف بلا بروتوكول (قائمة نطاقات يلا ستارت
 * المكتوبة في `proxy.ts`)، ولا المركّب بقالب، ولا `packages/`.
 */
const EXTERNAL_HOSTS = new Set([
  "wa.me",
  "schema.org",
  "www.w3.org",
  "www.sitemaps.org",
  "api.indexnow.org",
  "cdn.jsdelivr.net",
  "storage.googleapis.com",
  "maps.app.goo.gl",
  "www.google.com",
  "www.google.com.sa",
  "x.com",
  "t.co",
  "www.instagram.com",
  "www.snapchat.com",
  "www.tiktok.com",
  "api.tabby.sa",
  "api.tabby.ai",
  "checkout.tabby.sa",
  "checkout.tabby.ai",
  "checkout.tamara.co",
  "checkout-sandbox.tamara.co",
  "www.googletagmanager.com",
  "www.googleadservices.com",
  "googleads.g.doubleclick.net",
  "pagead2.googlesyndication.com",
  "ad.doubleclick.net",
  "connect.facebook.net",
  "www.facebook.com",
  "bzr.openai.com",
  "bzrcdn.openai.com",
  "sc-static.net",
  "tr.snapchat.com",
  "tr6.snapchat.com",
  "analytics.tiktok.com",
  "static.ads-twitter.com",
  "www.clarity.ms",
  "c.bing.com",
  "analytics.twitter.com",
]);
const LITERAL_URL_HOST = /https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})/giu;
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*)/u;

function unknownHosts(text: string): string[] {
  return text
    .split("\n")
    .filter((line) => !COMMENT_LINE.test(line))
    .flatMap((line) => [...line.matchAll(LITERAL_URL_HOST)].map((match) => match[1] ?? ""))
    .filter((host) => !EXTERNAL_HOSTS.has(host.toLowerCase()));
}

describe("المضيفات المكتوبة حرفيًا في كود الموقع", () => {
  it("الحارس يلتقط مضيف خادم في رابط مشاركة ويتجاوز القالب والتعليق", () => {
    expect(unknownHosts("const u = `https://vps1.host.invalid.io${path}`;")).toEqual([
      "vps1.host.invalid.io",
    ]);
    expect(unknownHosts("// https://docs.invalid.io\nconst u = `https://${domain}`;")).toEqual([]);
  });

  it("لا مضيف خارج قائمة الخدمات الخارجية", () => {
    const hits = trackedFiles()
      .filter(
        (file) =>
          file.startsWith("apps/web/src/") && !/\.test\.|test-support|\/src\/test\//u.test(file),
      )
      .filter((file) => existsSync(resolve(REPO_ROOT, file)))
      .flatMap((file) =>
        unknownHosts(readFileSync(resolve(REPO_ROOT, file), "utf8")).map(
          (host) => `${file}: ${host}`,
        ),
      );
    expect(hits).toEqual([]);
  });
});

/** لواحق خوادم الاستضافة، مقسومة كي لا يطابق الملف نفسه. تُمنع نصًا في أي سطر، تعليقًا أو اختبارًا. */
const HOSTING_SUFFIXES = [
  ["hstgr", "cloud"],
  ["vercel", "app"],
  ["netlify", "app"],
  ["onrender", "com"],
  ["herokuapp", "com"],
  ["railway", "app"],
].map((parts) => parts.join("."));
/** رابط بعنوان IP حرفي؛ عنوان الجهاز نفسه (127.x و0.0.0.0) مستثنى. */
const IP_URL = /https?:\/\/(?!127\.|0\.0\.0\.0)(?:\d{1,3}\.){3}\d{1,3}/u;

const namesServer = (text: string) =>
  IP_URL.test(text) || HOSTING_SUFFIXES.some((suffix) => text.toLowerCase().includes(suffix));

describe("خوادم الاستضافة وعناوين IP", () => {
  it("الحارس يلتقط اللاحقة ولو بلا بروتوكول، ورابط IP، ويتجاوز عنوان الجهاز", () => {
    expect(namesServer(`// vps1.${HOSTING_SUFFIXES[0] ?? ""}`)).toBe(true);
    expect(namesServer(["http://", "203.0.113.7/x"].join(""))).toBe(true);
    expect(namesServer("http://127.0.0.1:3100")).toBe(false);
  });

  it("لا خادم استضافة ولا رابط IP في apps/web/src", () => {
    const hits = trackedFiles()
      .filter((file) => file.startsWith("apps/web/src/"))
      .filter((file) => existsSync(resolve(REPO_ROOT, file)))
      .filter((file) => namesServer(readFileSync(resolve(REPO_ROOT, file), "utf8")));
    expect(hits).toEqual([]);
  });
});

/** أصل الروابط من `server/public-origin.ts` وحده (القرار 144): لا مضيف من ترويسة، ولا يلا ستارت على SITE_URL. */
describe("أصل روابط العلامتين", () => {
  const HOST_READERS = new Set([
    "apps/web/src/proxy.ts",
    "apps/web/src/server/public-origin.ts",
    // حارس عنوان الجهاز لصفحة الدفع التجريبية: يقارن ولا يبني رابطًا
    "apps/web/src/server/payments/demo-guard.ts",
  ]);
  const code = trackedFiles()
    .filter((file) => file.startsWith("apps/web/src/") && !/\.test\.|\/src\/test\//u.test(file))
    .filter((file) => existsSync(resolve(REPO_ROOT, file)))
    .map((file) => ({
      file,
      text: readFileSync(resolve(REPO_ROOT, file), "utf8")
        .split("\n")
        .filter((line) => !COMMENT_LINE.test(line))
        .join("\n"),
    }));
  const filesMatching = (pattern: RegExp) =>
    code.filter(({ text }) => pattern.test(text)).map(({ file }) => file);

  it("ترويسة المضيف تُقرأ في ثلاثة ملفات معروفة، وX-Forwarded-Host لا تُقرأ", () => {
    expect(filesMatching(/\.get\("host"\)/iu).filter((file) => !HOST_READERS.has(file))).toEqual(
      [],
    );
    expect(filesMatching(/x-forwarded-host/iu)).toEqual([]);
  });

  it("لا رابط ‎/online‎ مبنيًا على SITE_URL مباشرة", () => {
    expect(filesMatching(/SITE_URL\}\/online/u)).toEqual([]);
  });
});
