import type { ModelStage } from "@/config/editorial";
import type { FetchedPage, JsonValue, ModelClient, ModelRequest, ModelResult, ModelUsage, PageFetcher } from "./ports";
import { FAKE_ARTICLE, FAKE_FAQ, FAKE_PAGES, FAKE_PLAN, FAKE_RESEARCH } from "./fake-script";

/**
 * نموذج وجالب وهميان (القرار 136): للاختبارات، ولخادم اختبارات المتصفح بـ`EDITORIAL_MODEL=fake` على عنوان
 * الجهاز وحده (كناقل القياس الوهمي). لا شبكة. يحفظ كل طلب ليفحص الاختبار ما أُرسل.
 */
export type FakeReply = (request: ModelRequest) => ModelResult;

/** رموز تقريبية لكل مرحلة بأحجام مقال حقيقي (خطة الخط §3.4): يُبنى عليها تقدير التكلفة. */
export const FAKE_USAGE: Readonly<Record<ModelStage, ModelUsage>> = {
  planner: { inputTokens: 15_000, outputTokens: 3_000, cacheWriteTokens: 0, cacheReadTokens: 0, webSearches: 0 },
  researcher: { inputTokens: 150_000, outputTokens: 10_000, cacheWriteTokens: 0, cacheReadTokens: 0, webSearches: 6 },
  writer: { inputTokens: 30_000, outputTokens: 14_000, cacheWriteTokens: 0, cacheReadTokens: 0, webSearches: 0 },
  safety: { inputTokens: 25_000, outputTokens: 5_000, cacheWriteTokens: 0, cacheReadTokens: 0, webSearches: 0 },
  seo: { inputTokens: 38_000, outputTokens: 15_000, cacheWriteTokens: 0, cacheReadTokens: 2_000, webSearches: 0 },
  language: { inputTokens: 38_000, outputTokens: 15_000, cacheWriteTokens: 0, cacheReadTokens: 2_000, webSearches: 0 },
};

const FAKE_MODEL = "claude-opus-5-5";

export function okReply(stage: ModelStage, value: JsonValue): ModelResult {
  return { kind: "ok", text: JSON.stringify(value), model: FAKE_MODEL, usage: FAKE_USAGE[stage] };
}

function payloadArticle(request: ModelRequest): JsonValue {
  const payload: unknown = JSON.parse(request.user);
  if (payload !== null && typeof payload === "object" && "article" in payload) {
    return (payload as { article: JsonValue }).article;
  }
  return FAKE_ARTICLE;
}

/** الردود الافتراضية: مسار سعيد كامل بمرجع مختلق واحد يُسقطه فاحص المراجع. */
export const DEFAULT_REPLIES: Readonly<Record<ModelStage, FakeReply>> = {
  planner: () => okReply("planner", FAKE_PLAN),
  researcher: () => okReply("researcher", FAKE_RESEARCH),
  writer: () => okReply("writer", FAKE_ARTICLE),
  safety: () => okReply("safety", { verdict: "pass", issues: [], consultCallout: true }),
  seo: (request) => okReply("seo", FAKE_FAQ(payloadArticle(request))),
  language: (request) => okReply("language", payloadArticle(request)),
};

export interface FakeModel {
  readonly client: ModelClient;
  readonly requests: ModelRequest[];
  /** ردود مرحلة بالترتيب، ثم الافتراضي */
  queue: (stage: ModelStage, ...replies: FakeReply[]) => void;
}

export function createFakeModel(): FakeModel {
  const requests: ModelRequest[] = [];
  const queued = new Map<ModelStage, FakeReply[]>();
  return {
    requests,
    client: {
      complete: (request) => {
        requests.push(request);
        const next = queued.get(request.stage)?.shift() ?? DEFAULT_REPLIES[request.stage];
        return Promise.resolve(next(request));
      },
    },
    queue: (stage, ...replies) => {
      queued.set(stage, [...(queued.get(stage) ?? []), ...replies]);
    },
  };
}

/** يرجع صفحات المراجع الوهمية؛ غيرها 404. */
export function createFakeFetcher(pages: Readonly<Record<string, string>> = FAKE_PAGES): {
  readonly fetcher: PageFetcher;
  readonly fetched: string[];
} {
  const fetched: string[] = [];
  const fetcher: PageFetcher = (url) => {
    fetched.push(url);
    const body = pages[url];
    const page: FetchedPage =
      body === undefined
        ? { status: 404, url, contentType: "text/html", body: "Not found" }
        : { status: 200, url, contentType: "text/html; charset=utf-8", body };
    return Promise.resolve(page);
  };
  return { fetcher, fetched };
}
