import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { newStaff, signIn } from "../e2e/admin-support";
import { testDb } from "../e2e/payments-support";
import { findFlipRisks, formatRisk } from "../src/tooling/css-order/detect";
import { createCollection, type Collection } from "./collect";
import { ADMIN_PATHS, PUBLIC_PATHS } from "./pages";

/** حارس ترتيب CSS على البناء الإنتاجي (docs/CSS_ORDER.md). */
const TIMEOUT = 900_000;
const DETAIL_SAMPLES = 2;

async function sitemapPaths(request: APIRequestContext): Promise<string[]> {
  const locations = async (url: string) =>
    [...(await (await request.get(url)).text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(
      (match) => match[1] ?? "",
    );
  const paths: string[] = [];
  for (const child of await locations("/sitemap.xml")) {
    if (!child.endsWith(".xml")) paths.push(new URL(child).pathname);
    else paths.push(...(await locations(child)).map((url) => new URL(url).pathname));
  }
  return paths;
}

async function visit(page: Page, path: string, collection: Collection): Promise<void> {
  await page.goto(path, { waitUntil: "networkidle" });
  await collection.add(page, path);
}

/** صفحات اللوحة الثابتة، ثم عيّنتان من كل صفحة تفصيل تقود إليها روابطها. */
async function visitAdmin(page: Page, collection: Collection): Promise<void> {
  const queue = [...ADMIN_PATHS];
  const seen = new Set(queue);
  const samples = new Map<string, number>();
  for (const path of queue) {
    await visit(page, path, collection);
    const hrefs = await page
      .locator('a[href^="/admin/"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    for (const href of hrefs) {
      const next = href.split("#")[0] ?? "";
      const pattern = (next.split("?")[0] ?? "").replace(/[^/]*\d[^/]*/g, ":id");
      const count = samples.get(pattern) ?? 0;
      if (seen.has(next) || !pattern.includes(":id") || count >= DETAIL_SAMPLES) continue;
      samples.set(pattern, count + 1);
      seen.add(next);
      queue.push(next);
    }
  }
}

test("لا زوج قواعد متساوي الخصوصية يقرره ترتيب ملفات CSS", async ({ page, request }) => {
  test.setTimeout(TIMEOUT);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const collection = createCollection();
  for (const path of new Set([...(await sitemapPaths(request)), ...PUBLIC_PATHS])) {
    await visit(page, path, collection);
  }
  await visit(page, "/admin/login", collection);
  const db = testDb();
  const club = await db.club.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  await signIn(page, await newStaff(db, { id: club.id }, { withTotp: true }));
  await db.$disconnect();
  await visitAdmin(page, collection);
  // حارس لم يقرأ قاعدة واحدة ينجح دائمًا: يُرفض
  expect(collection.hits.length, "لم يُجمع أي تعارض للفحص").toBeGreaterThan(0);
  const risks = findFlipRisks(collection.declarations, collection.hits, collection.overlap);
  expect(risks.length, `\n${risks.map(formatRisk).join("\n\n")}\n`).toBe(0);
});
