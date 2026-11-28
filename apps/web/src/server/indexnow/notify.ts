import "server-only";
import { after } from "next/server";
import { getEnv } from "../env";
import { logger } from "../logger";
import { segmentUrls, type SitemapInput } from "../sitemap/entries";
import { loadSitemapInput } from "../sitemap/load";
import {
  INDEXNOW_ENDPOINT,
  submitToIndexNow,
  type IndexNowConfig,
  type IndexNowLog,
  type IndexNowResult,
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
 * ما تغيّر عند نشر محتوى أو باقة: الرئيسية والأداة (تعرضان النصوص والأسعار) وصفحات الاشتراكات كلها.
 * المدونة لا تتأثر بهما (مقالاتها في الكود اليوم وتُنشر مع البناء).
 */
export function changedUrls(input: SitemapInput): string[] {
  return [...segmentUrls("pages", input), ...segmentUrls("memberships", input)].map(
    (url) => url.loc,
  );
}

export interface NotifyDeps {
  readonly config: () => IndexNowConfig;
  readonly loadInput: () => Promise<SitemapInput>;
  readonly transport: IndexNowTransport;
  readonly log: IndexNowLog;
}

const LIVE: NotifyDeps = {
  config: () => {
    const env = getEnv();
    return { indexable: env.SITE_INDEXABLE, key: env.INDEXNOW_KEY, origin: env.SITE_URL };
  },
  loadInput: loadSitemapInput,
  transport: liveIndexNowTransport,
  log: logger,
};

/**
 * يشعر المحركات بروابط الموقع المتغيرة. والفهرسة مغلقة أو المفتاح غائب: لا قراءة قاعدة ولا طلب شبكة.
 * لا يرمي: عطل القاعدة أو الشبكة يُسجَّل فقط.
 */
export async function notifyIndexNow(deps: NotifyDeps = LIVE): Promise<IndexNowResult> {
  const config = deps.config();
  if (!config.indexable || config.key === null) {
    return submitToIndexNow(config, [], deps.transport, deps.log);
  }
  try {
    const urls = changedUrls(await deps.loadInput());
    return await submitToIndexNow(config, urls, deps.transport, deps.log);
  } catch (error) {
    deps.log.warn("indexnow.urls_unavailable", { error });
    return { status: "failed", count: 0, httpStatus: null };
  }
}

/**
 * بعد نشر محتوى أو تغيير في باقة منشورة: الإشعار يُجدول بعد إرسال الرد (`after`)، فلا ينتظره الموظف
 * ولا يؤخر التحويل، ولا يستطيع إفشال الفعل الذي نجح.
 */
export function scheduleIndexNow(): void {
  after(async () => {
    await notifyIndexNow();
  });
}
