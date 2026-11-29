import "server-only";
import { FETCH_LIMITS } from "@/config/editorial";
import type { FetchedPage, PageFetcher } from "./ports";
import { isAllowedSourceUrl } from "./references";

/**
 * جالب صفحات المراجع من خادمنا (القرار 133): GET بلا ملفات تعريف ولا ترويسات هوية، وكل تحويل يُتبع
 * يدويًا (3 على الأكثر) ويُفحص نطاقه قبل طلبه، ومهلة وحد للحجم. أي خلل ⇒ null (المرجع يُسقط).
 */
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const USER_AGENT = "Mozilla/5.0 (compatible; reference-check/1.0)";

async function readLimited(response: Response): Promise<string | null> {
  const reader = response.body?.getReader();
  if (reader === undefined) {
    return "";
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > FETCH_LIMITS.maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}

async function hop(url: string): Promise<Response | null> {
  try {
    return await fetch(url, {
      redirect: "manual",
      headers: { "user-agent": USER_AGENT, accept: "text/html,text/plain;q=0.9" },
      signal: AbortSignal.timeout(FETCH_LIMITS.timeoutMs),
    });
  } catch {
    return null;
  }
}

async function fetchPage(start: string): Promise<FetchedPage | null> {
  let url = start;
  for (let redirects = 0; redirects <= FETCH_LIMITS.maxRedirects; redirects += 1) {
    if (!isAllowedSourceUrl(url)) {
      return null;
    }
    const response = await hop(url);
    if (response === null) {
      return null;
    }
    const location = response.headers.get("location");
    if (REDIRECTS.has(response.status) && location !== null) {
      url = new URL(location, url).toString();
      continue;
    }
    const body = await readLimited(response);
    if (body === null) {
      return null;
    }
    return { status: response.status, url, contentType: response.headers.get("content-type") ?? "", body };
  }
  return null;
}

export const httpFetcher: PageFetcher = fetchPage;
