import "server-only";
import { findProductSlug } from "@masar/db";
import { after } from "next/server";
import { articlePath, planPath, ROUTES } from "@/config/routes";
import { LOCALES, localizedPath } from "@/i18n/locales";
import { getDb } from "../db";
import { getEnv } from "../env";
import { logger } from "../logger";
import { segmentUrls, type SitemapInput } from "../sitemap/entries";
import { loadSitemapInput } from "../sitemap/load";
import { createIndexNowQueue, INDEXNOW_WINDOW_MS } from "./queue";
import {
  INDEXNOW_ENDPOINT,
  submitToIndexNow,
  type IndexNowConfig,
  type IndexNowLog,
  type IndexNowTransport,
} from "./submit";

const TIMEOUT_MS = 5000;

/** الناقل الحي: طلب واحد بمهلة قصيرة، بلا إعادة محاولة (الإشعار تعجيل لا شرط؛ الخريطة هي الأساس). */
export const liveIndexNowTransport: IndexNowTransport = async (payload) => {
  const response = await fetch(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return response.status;
};

/**
 * ما تغيّر: نصوص الموقع (إصدار محتوى)، أو باقة بعينها (هويتها، نسختها، نشرها أو إخفاؤها)، أو مقال
 * (نشره أو نشر تعديله أو أرشفته، القرار 121).
 */
export type IndexNowChange =
  | { readonly kind: "content" }
  | { readonly kind: "plan"; readonly productId: string }
  | { readonly kind: "article"; readonly slug: string; readonly locales: readonly string[] };

/** الصفحات التي تعرض كل الباقات بأسعارها: تتغير بتغيّر أي باقة. */
const CATALOG_PATHS = [ROUTES.home, ROUTES.memberships, ROUTES.costPerVisit] as const;

function localized(origin: string, paths: readonly string[]): string[] {
  return paths.flatMap((path) =>
    LOCALES.map((locale) => `${origin}${localizedPath(locale, path)}`),
  );
}

/**
 * روابط باقة تغيّرت: صفحتها باللغتين (ولو أُخفيت أو أُرشفت فصارت 404: المحرك يُشعَر بالحذف أيضًا)،
 * والصفحات التي تسرد الباقات. لا شيء غيرها.
 */
export function planChangeUrls(origin: string, slug: string | null): string[] {
  return localized(origin, [...CATALOG_PATHS, ...(slug === null ? [] : [planPath(slug)])]);
}

/**
 * مقال تغيّر: صفحته (ولو صارت 404 بالأرشفة) وفهرس المدونة الذي يسرده، **بلغات نسخته وحدها**: لا يُشعَر
 * المحرك برابط لغة لا ترجمة لها (القرار 129).
 */
export function articleChangeUrls(
  origin: string,
  slug: string,
  locales: readonly string[],
): string[] {
  return LOCALES.filter((locale) => locales.includes(locale)).flatMap((locale) =>
    [ROUTES.blog, articlePath(slug)].map((path) => `${origin}${localizedPath(locale, path)}`),
  );
}

/** إصدار محتوى: نصوص الموقع تمس الصفحات العامة وصفحات الاشتراكات كلها. المدونة تُشعَر بمقالها. */
export function contentChangeUrls(input: SitemapInput): string[] {
  return [...segmentUrls("pages", input), ...segmentUrls("memberships", input)].map(
    (url) => url.loc,
  );
}

async function changeUrls(
  change: IndexNowChange,
  origin: string,
  deps: NotifyDeps,
): Promise<string[]> {
  switch (change.kind) {
    case "content":
      return contentChangeUrls(await deps.loadInput());
    case "plan":
      return planChangeUrls(origin, await deps.planSlug(change.productId));
    case "article":
      return articleChangeUrls(origin, change.slug, change.locales);
  }
}

export interface NotifyDeps {
  readonly config: () => IndexNowConfig;
  readonly loadInput: () => Promise<SitemapInput>;
  readonly planSlug: (productId: string) => Promise<string | null>;
  /** يضيف الروابط إلى نافذة التجميع؛ الإرسال بعدها */
  readonly enqueue: (urls: readonly string[]) => void;
  readonly log: IndexNowLog;
}

function liveConfig(): IndexNowConfig {
  const env = getEnv();
  return { indexable: env.SITE_INDEXABLE, key: env.INDEXNOW_KEY, origin: env.SITE_URL };
}

const liveQueue = createIndexNowQueue({
  windowMs: INDEXNOW_WINDOW_MS,
  schedule: (run, delayMs) => {
    setTimeout(run, delayMs).unref();
  },
  flush: (urls) => {
    void submitToIndexNow(liveConfig(), urls, liveIndexNowTransport, logger);
  },
});

const LIVE: NotifyDeps = {
  config: liveConfig,
  loadInput: loadSitemapInput,
  planSlug: (productId) => findProductSlug(getDb(), productId),
  enqueue: liveQueue.add,
  log: logger,
};

/**
 * يجمع روابط التغيير ويضعها في نافذة الإرسال، ويرجع ما وُضع. والفهرسة مغلقة أو المفتاح غائب: لا قراءة
 * قاعدة ولا طابور ولا طلب شبكة. لا يرمي: عطل القاعدة يُسجَّل فقط.
 */
export async function notifyIndexNow(
  change: IndexNowChange,
  deps: NotifyDeps = LIVE,
): Promise<readonly string[]> {
  const config = deps.config();
  if (!config.indexable || config.key === null) {
    return [];
  }
  try {
    const urls = await changeUrls(change, config.origin, deps);
    deps.enqueue(urls);
    return urls;
  } catch (error) {
    deps.log.warn("indexnow.urls_unavailable", { error });
    return [];
  }
}

/**
 * بعد نشر محتوى أو تغيير في باقة منشورة: الإشعار يُجدول بعد إرسال الرد (`after`)، فلا ينتظره الموظف
 * ولا يؤخر التحويل، ولا يستطيع إفشال الفعل الذي نجح.
 */
export function scheduleIndexNow(change: IndexNowChange): void {
  after(async () => {
    await notifyIndexNow(change);
  });
}
