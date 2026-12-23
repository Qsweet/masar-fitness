import { describe, expect, it, vi } from "vitest";
import { AI_CRAWLERS } from "@/config/crawlers";

const env: {
  SITE_URL: string;
  SITE_INDEXABLE: boolean;
  ADMIN_SECRET_KEY: Uint8Array | null;
  YALLA_START_DOMAIN?: string;
} = {
  SITE_URL: "https://example.com",
  SITE_INDEXABLE: true,
  ADMIN_SECRET_KEY: null,
};
vi.mock("@/server/env", () => ({ getEnv: () => env }));

const request = { host: "example.com" };
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers(request)) }));

const { default: robots } = await import("./robots");

/** الزواحف التي قرر المالك السماح لها صراحةً (2026-11-28). القائمة هنا مستقلة عن الكود عمدًا. */
const OWNER_ALLOWED = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "OAI-AdsBot",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "Bingbot",
  "CCBot",
];

async function groups() {
  const { rules } = await robots();
  return Array.isArray(rules) ? rules : [rules];
}

describe("robots.txt والفهرسة مفتوحة", () => {
  it("الجميع مسموح، وكل زاحف ذكاء اصطناعي مسمّى صراحةً بقاعدة السماح نفسها", async () => {
    env.SITE_INDEXABLE = true;
    env.ADMIN_SECRET_KEY = null;
    expect(await robots()).toEqual({
      rules: [
        { userAgent: "*", allow: "/", disallow: ["/api/"] },
        { userAgent: OWNER_ALLOWED, allow: "/", disallow: ["/api/"] },
      ],
      sitemap: "https://example.com/sitemap.xml",
    });
    expect([...AI_CRAWLERS]).toEqual(OWNER_ALLOWED);
  });

  it("لا زاحف ممنوع من الموقع كله", async () => {
    env.SITE_INDEXABLE = true;
    for (const group of await groups()) {
      expect(group.allow).toBe("/");
      expect(group.disallow).not.toContain("/");
    }
  });

  it("اللوحة مفتوحة: ممنوعة الزحف مع الواجهات لكل المجموعات؛ ومغلقة لا تُذكر", async () => {
    env.SITE_INDEXABLE = true;
    env.ADMIN_SECRET_KEY = new Uint8Array(32);
    expect((await groups()).map((group) => group.disallow)).toEqual([
      ["/api/", "/admin"],
      ["/api/", "/admin"],
    ]);
    env.ADMIN_SECRET_KEY = null;
    expect(JSON.stringify(await robots())).not.toContain("admin");
  });
});

describe("robots.txt والفهرسة مغلقة (المعاينة)", () => {
  it("كل شيء ممنوع لكل زاحف، بلا سماح ولا خريطة ولا ذكر للوحة", async () => {
    env.SITE_INDEXABLE = false;
    env.ADMIN_SECRET_KEY = new Uint8Array(32);
    expect(await robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    env.ADMIN_SECRET_KEY = null;
  });
});
