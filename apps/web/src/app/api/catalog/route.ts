import { feedMaxAge, readCatalogFeed } from "@/server/catalog-feed";
import { withErrorHandling } from "@/server/http/handle";

export const dynamic = "force-dynamic";

/** ‎GET /api/catalog‎: الأسعار والعروض المعلنة الآن للقراءة فقط (القرار 188). المنطق في server/catalog-feed.ts. */
export const GET = withErrorHandling(async () => {
  const feed = await readCatalogFeed(new Date());
  return Response.json(feed, {
    headers: { "Cache-Control": `public, max-age=${String(feedMaxAge(feed))}` },
  });
});
