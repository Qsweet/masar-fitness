import { describe, expect, it, vi } from "vitest";
import type { SitemapInput } from "../sitemap/entries";
import type { IndexNowConfig } from "./submit";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@masar/db", () => ({}));
vi.mock("../db", () => ({ getDb: () => ({}) }));
vi.mock("../env", () => ({ getEnv: () => ({}) }));

const { contentChangeUrls, notifyIndexNow, planChangeUrls } = await import("./notify");

const ORIGIN = "https://example.com";
const KEY = "0123456789abcdef0123456789abcdef";
const OPEN: IndexNowConfig = { indexable: true, key: KEY, origin: ORIGIN };
const PRODUCT_ID = "018f4e2a-0000-7000-8000-000000000001";
const INPUT: SitemapInput = {
  origin: ORIGIN,
  plans: [{ slug: "one-year", modifiedAt: new Date("2026-11-20T08:00:00Z") }],
  contentPublishedAt: null,
  articles: [],
  homeImages: [],
};

function deps(config: IndexNowConfig, overrides: { slug?: string | null; fail?: boolean } = {}) {
  const queued: string[][] = [];
  const events: string[] = [];
  const loadInput = vi.fn(() =>
    overrides.fail === true ? Promise.reject(new Error("db down")) : Promise.resolve(INPUT),
  );
  const planSlug = vi.fn(() => Promise.resolve(overrides.slug ?? null));
  return {
    queued,
    events,
    loadInput,
    planSlug,
    deps: {
      config: () => config,
      loadInput,
      planSlug,
      enqueue: (urls: readonly string[]) => {
        queued.push([...urls]);
      },
      log: {
        info: (event: string) => void events.push(event),
        warn: (event: string) => void events.push(event),
      },
    },
  };
}

describe("notifyIndexNow: بلا أثر حين لا يجوز الإشعار", () => {
  it("الفهرسة مغلقة: لا قراءة قاعدة ولا طابور", async () => {
    const context = deps({ ...OPEN, indexable: false });
    expect(await notifyIndexNow({ kind: "content" }, context.deps)).toEqual([]);
    expect(await notifyIndexNow({ kind: "plan", productId: PRODUCT_ID }, context.deps)).toEqual([]);
    expect(context.loadInput).not.toHaveBeenCalled();
    expect(context.planSlug).not.toHaveBeenCalled();
    expect(context.queued).toEqual([]);
  });

  it("المفتاح غائب: لا قراءة قاعدة ولا طابور", async () => {
    const context = deps({ ...OPEN, key: null });
    expect(await notifyIndexNow({ kind: "content" }, context.deps)).toEqual([]);
    expect(context.loadInput).not.toHaveBeenCalled();
    expect(context.queued).toEqual([]);
  });
});

describe("notifyIndexNow: الروابط المتأثرة فقط", () => {
  it("تغيير باقة: صفحتها باللغتين والصفحات التي تسرد الباقات، لا غيرها", async () => {
    const context = deps(OPEN, { slug: "one-year" });
    const urls = await notifyIndexNow({ kind: "plan", productId: PRODUCT_ID }, context.deps);
    expect(urls).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/en`,
      `${ORIGIN}/memberships`,
      `${ORIGIN}/en/memberships`,
      `${ORIGIN}/tools/cost-per-visit`,
      `${ORIGIN}/en/tools/cost-per-visit`,
      `${ORIGIN}/memberships/one-year`,
      `${ORIGIN}/en/memberships/one-year`,
    ]);
    expect(context.queued).toEqual([urls]);
    expect(context.loadInput).not.toHaveBeenCalled();
    expect(urls.some((url) => url.includes("privacy"))).toBe(false);
  });

  it("باقة أُرشفت (خرجت من الخريطة): رابطها المحذوف يُرسل أيضًا", () => {
    const urls = planChangeUrls(ORIGIN, "retired-plan");
    expect(urls).toContain(`${ORIGIN}/memberships/retired-plan`);
    expect(urls).toContain(`${ORIGIN}/en/memberships/retired-plan`);
    expect(contentChangeUrls(INPUT)).not.toContain(`${ORIGIN}/memberships/retired-plan`);
  });

  it("منتج بلا معرّف نصي معروف: صفحات القوائم وحدها", async () => {
    const context = deps(OPEN, { slug: null });
    const urls = await notifyIndexNow({ kind: "plan", productId: PRODUCT_ID }, context.deps);
    expect(urls).toHaveLength(6);
  });

  it("إصدار محتوى: الصفحات العامة وصفحات الاشتراكات كلها", async () => {
    const context = deps(OPEN);
    const urls = await notifyIndexNow({ kind: "content" }, context.deps);
    expect(urls).toEqual(contentChangeUrls(INPUT));
    expect(urls).toContain(`${ORIGIN}/privacy`);
    expect(urls).toContain(`${ORIGIN}/en/memberships/one-year`);
  });

  it("مقال نُشر أو حُدِّث أو أُرشف: فهرس المدونة وصفحته بلغات نسخته وحدها، بلا قراءة قاعدة", async () => {
    const context = deps(OPEN);
    const both = { kind: "article", slug: "how-often", locales: ["ar", "en"] } as const;
    const urls = await notifyIndexNow(both, context.deps);
    expect(urls).toEqual([
      `${ORIGIN}/blog`,
      `${ORIGIN}/blog/how-often`,
      `${ORIGIN}/en/blog`,
      `${ORIGIN}/en/blog/how-often`,
    ]);
    const arabic = await notifyIndexNow({ ...both, locales: ["ar"] }, context.deps);
    expect(arabic).toEqual([`${ORIGIN}/blog`, `${ORIGIN}/blog/how-often`]);
    expect(context.loadInput).not.toHaveBeenCalled();
    expect(context.planSlug).not.toHaveBeenCalled();
  });

  it("الفهرسة مغلقة: لا إشعار بمقال", async () => {
    const context = deps({ ...OPEN, indexable: false });
    const change = { kind: "article", slug: "how-often", locales: ["ar"] } as const;
    expect(await notifyIndexNow(change, context.deps)).toEqual([]);
    expect(context.queued).toEqual([]);
  });

  it("عطل القاعدة عند جمع الروابط يُسجَّل ولا يرمي ولا يضع شيئًا في الطابور", async () => {
    const context = deps(OPEN, { fail: true });
    expect(await notifyIndexNow({ kind: "content" }, context.deps)).toEqual([]);
    expect(context.events).toEqual(["indexnow.urls_unavailable"]);
    expect(context.queued).toEqual([]);
  });
});
