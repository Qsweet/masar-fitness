import { describe, expect, it, vi } from "vitest";
import type { SitemapInput } from "../sitemap/entries";
import type { IndexNowConfig, IndexNowPayload } from "./submit";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@masar/db", () => ({}));
vi.mock("../db", () => ({ getDb: () => ({}) }));
vi.mock("../env", () => ({ getEnv: () => ({}) }));

const { changedUrls, notifyIndexNow } = await import("./notify");

const ORIGIN = "https://example.com";
const KEY = "0123456789abcdef0123456789abcdef";
const INPUT: SitemapInput = {
  origin: ORIGIN,
  plans: [{ slug: "one-year", modifiedAt: new Date("2026-11-20T08:00:00Z") }],
  contentPublishedAt: null,
  articles: [],
  homeImages: [],
};

function deps(config: IndexNowConfig, loadInput = () => Promise.resolve(INPUT)) {
  const sent: IndexNowPayload[] = [];
  const events: string[] = [];
  const load = vi.fn(loadInput);
  return {
    sent,
    events,
    load,
    deps: {
      config: () => config,
      loadInput: load,
      transport: (payload: IndexNowPayload) => {
        sent.push(payload);
        return Promise.resolve(200);
      },
      log: {
        info: (event: string) => void events.push(event),
        warn: (event: string) => void events.push(event),
      },
    },
  };
}

describe("notifyIndexNow", () => {
  it("الفهرسة مغلقة: لا قراءة قاعدة ولا طلب شبكة", async () => {
    const context = deps({ indexable: false, key: KEY, origin: ORIGIN });
    expect(await notifyIndexNow(context.deps)).toEqual({
      status: "skipped",
      reason: "not_indexable",
    });
    expect(context.load).not.toHaveBeenCalled();
    expect(context.sent).toEqual([]);
  });

  it("المفتاح غائب: لا قراءة قاعدة ولا طلب شبكة", async () => {
    const context = deps({ indexable: true, key: null, origin: ORIGIN });
    expect(await notifyIndexNow(context.deps)).toEqual({ status: "skipped", reason: "no_key" });
    expect(context.load).not.toHaveBeenCalled();
    expect(context.sent).toEqual([]);
  });

  it("مفتوحة وبمفتاح: طلب واحد بروابط الصفحات والاشتراكات باللغتين", async () => {
    const context = deps({ indexable: true, key: KEY, origin: ORIGIN });
    expect(await notifyIndexNow(context.deps)).toMatchObject({ status: "sent", count: 10 });
    expect(context.sent).toHaveLength(1);
    expect(context.sent[0]?.urlList).toEqual(changedUrls(INPUT));
    expect(context.sent[0]?.urlList).toContain(`${ORIGIN}/en/memberships/one-year`);
  });

  it("عطل القاعدة عند جمع الروابط يُسجَّل ولا يرمي ولا يرسل", async () => {
    const context = deps({ indexable: true, key: KEY, origin: ORIGIN }, () =>
      Promise.reject(new Error("db down")),
    );
    expect(await notifyIndexNow(context.deps)).toEqual({
      status: "failed",
      count: 0,
      httpStatus: null,
    });
    expect(context.events).toEqual(["indexnow.urls_unavailable"]);
    expect(context.sent).toEqual([]);
  });
});
