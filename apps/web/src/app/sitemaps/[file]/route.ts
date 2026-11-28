import { SITEMAP_SEGMENTS, segmentUrls } from "@/server/sitemap/entries";
import { loadSitemapInput, xmlResponse } from "@/server/sitemap/load";
import { urlsetXml } from "@/server/sitemap/xml";

export const dynamic = "force-dynamic";

const HTTP_NOT_FOUND = 404;
const EXTENSION = ".xml";

/** خريطة قسم واحد: ‎/sitemaps/pages.xml‎ وأخواتها. اسم مجهول أو قسم بلا روابط ⇒ 404. */
export async function GET(_request: Request, context: RouteContext<"/sitemaps/[file]">) {
  const { file } = await context.params;
  const segment = SITEMAP_SEGMENTS.find((name) => `${name}${EXTENSION}` === file);
  const urls = segment === undefined ? [] : segmentUrls(segment, await loadSitemapInput());
  if (urls.length === 0) {
    return new Response(null, { status: HTTP_NOT_FOUND });
  }
  return xmlResponse(urlsetXml(urls));
}
