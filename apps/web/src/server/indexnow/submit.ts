/**
 * إشعار IndexNow (القرار 106، indexnow.org/documentation وصفحة الأسئلة، قراءة 2026-11-28): طلب POST واحد
 * بـJSON فيه `host` و`key` و`keyLocation` و`urlList` (حتى 10,000 رابط) إلى نقطة مشتركة توزّعه على
 * المحركات المشاركة (Bing وYandex وغيرهما؛ Google لا يشارك). 200 و202 قبول؛ 400 و422 خطأ في الطلب أو
 * المفتاح؛ 429 تجاوز للمعدل.
 *
 * بلا أثر إطلاقًا والفهرسة مغلقة أو المفتاح غائب: لا طلب شبكة، ولا يُستدعى الناقل. ولا يرمي أبدًا: فشل
 * الإشعار يُسجَّل ولا يُفشل النشر الذي سبقه (الخريطة تبقى طريق الاكتشاف الأساسي).
 */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const MAX_URLS = 10_000;
const HTTP_OK = 200;
const HTTP_ACCEPTED = 202;

export interface IndexNowPayload {
  readonly host: string;
  readonly key: string;
  readonly keyLocation: string;
  readonly urlList: readonly string[];
}

/** الناقل: يرسل الحمولة ويرجع رمز HTTP. الحي يستعمل fetch، والاختبار يسجّل ما وصله. */
export type IndexNowTransport = (payload: IndexNowPayload) => Promise<number>;

export interface IndexNowConfig {
  readonly indexable: boolean;
  readonly key: string | null;
  /** أصل الموقع العام، مثل https://example.com */
  readonly origin: string;
}

export interface IndexNowLog {
  readonly info: (event: string, fields: Readonly<Record<string, unknown>>) => void;
  readonly warn: (event: string, fields: Readonly<Record<string, unknown>>) => void;
}

export type IndexNowResult =
  | { readonly status: "skipped"; readonly reason: "not_indexable" | "no_key" | "no_urls" }
  | { readonly status: "sent"; readonly count: number; readonly httpStatus: number }
  | { readonly status: "failed"; readonly count: number; readonly httpStatus: number | null };

/** روابط الموقع نفسه فقط (422 لغيرها)، بلا تكرار وبحد الطلب الواحد. */
function ownUrls(origin: string, urls: readonly string[]): string[] {
  const own = urls.filter((url) => url === origin || url.startsWith(`${origin}/`));
  return [...new Set(own)].slice(0, MAX_URLS);
}

export function indexNowPayload(
  origin: string,
  key: string,
  urls: readonly string[],
): IndexNowPayload {
  return {
    host: new URL(origin).host,
    key,
    keyLocation: `${origin}/${key}.txt`,
    urlList: ownUrls(origin, urls),
  };
}

export async function submitToIndexNow(
  config: IndexNowConfig,
  urls: readonly string[],
  transport: IndexNowTransport,
  log: IndexNowLog,
): Promise<IndexNowResult> {
  if (!config.indexable) {
    return { status: "skipped", reason: "not_indexable" };
  }
  if (config.key === null) {
    return { status: "skipped", reason: "no_key" };
  }
  const payload = indexNowPayload(config.origin, config.key, urls);
  const count = payload.urlList.length;
  if (count === 0) {
    return { status: "skipped", reason: "no_urls" };
  }
  try {
    const httpStatus = await transport(payload);
    if (httpStatus === HTTP_OK || httpStatus === HTTP_ACCEPTED) {
      log.info("indexnow.sent", { count, httpStatus });
      return { status: "sent", count, httpStatus };
    }
    log.warn("indexnow.rejected", { count, httpStatus });
    return { status: "failed", count, httpStatus };
  } catch (error) {
    log.warn("indexnow.unreachable", { count, error });
    return { status: "failed", count, httpStatus: null };
  }
}
