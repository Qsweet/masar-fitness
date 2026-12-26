import { expect, test, type Page } from "@playwright/test";
import { observeVitals } from "./vitals-support";

/**
 * ما لا تراه ميزانيات `quality-sweep` لأن الخادم المحلي أسرع من أي شبكة: انزياح النص العربي حين يصل الخط
 * متأخرًا (ENG-079)، وتخزين الفيديو والصور عند الزائر (ENG-090، EA-038)، وأولوية صورة أول شاشة.
 */
/** «Slow 4G» كما يطبّقها Lighthouse بخنق حقيقي: 150ms ذهابًا وإيابًا × 3.75، و1.6Mbps × 0.9. */
const SLOW_4G = {
  offline: false,
  latency: 562,
  downloadThroughput: 180_000,
  uploadThroughput: 84_000,
};
/**
 * الحد بعد قياس 2026-12-24 بعرض 390: الموقع 0.003 بعد 0.112، وفهرس المدونة 0.025 بعد 0.084. الخصوصية 0.008
 * عادةً، و0.093 في ربع القراءات (فقرة تقع على حد السطر)، بعد 0.080 إلى 0.143، فحدّها حد Google «جيد».
 */
const THROTTLED = [
  ["/", 0.05],
  ["/privacy", 0.1],
  ["/location", 0.05],
  ["/trial", 0.05],
  ["/blog", 0.05],
] as const;
const THROTTLED_TIMEOUT_MS = 90_000;
const SETTLE_MS = 1500;
const YEAR_SECONDS = 31_536_000;

/** البديل المضبوط على لينكس يقرأ DejaVu Sans من الجهاز (text-font.css)؛ بلاه يُقاس خط آخر. */
async function hasMeasuredFallback(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const face = new FontFace("probe", 'local("DejaVu Sans"), local("DejaVuSans")');
    return face.load().then(
      () => true,
      () => false,
    );
  });
}

for (const [path, budget] of THROTTLED) {
  test(`شبكة بطيئة: لا انزياح ظاهر حين يصل الخط العربي (${path})`, async ({ page }) => {
    test.setTimeout(THROTTLED_TIMEOUT_MS);
    test.skip(!(await hasMeasuredFallback(page)), "لا DejaVu Sans على هذا الجهاز");
    await observeVitals(page);
    const session = await page.context().newCDPSession(page);
    await session.send("Network.enable");
    await session.send("Network.emulateNetworkConditions", SLOW_4G);
    await page.goto(path, { waitUntil: "load", timeout: THROTTLED_TIMEOUT_MS });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.waitForTimeout(SETTLE_MS);
    const cls = await page.evaluate(() => window.__vitals?.cls);
    test.info().annotations.push({ type: "throttled-cls", description: `${path} ${String(cls)}` });
    expect(cls).toBeLessThanOrEqual(budget);
  });
}

test("فيديو الواجهة برابط مجزّأ وتخزين دائم، والمدى الجزئي يعمل (Safari يشترطه)", async ({
  page,
  request,
}) => {
  await page.goto("/");
  // الفيديو يُركَّب بعد الترطيب عمدًا (لا يؤخر الصورة): القراءة قبل ذلك سباق لا خلل
  await expect(page.locator("#top video")).toBeAttached();
  const sources = await page
    .locator("#top video source")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("src") ?? ""));
  expect(new Set(sources).size).toBe(3);
  for (const src of new Set(sources)) {
    expect(src).toMatch(/^\/_next\/static\/media\/hero-\d+\.[\w-]+\.mp4$/);
    const part = await request.get(src, { headers: { Range: "bytes=0-99" } });
    expect(part.status()).toBe(206);
    expect(part.headers()["content-type"]).toBe("video/mp4");
    expect(part.headers()["cache-control"]).toBe(
      `public, max-age=${String(YEAR_SECONDS)}, immutable`,
    );
  }
});

test("صور public تُخزَّن عند الزائر، ولا تُخزَّن صفحة تشبه صورة", async ({ request }) => {
  for (const photo of ["/online/training.webp", "/online/member-row.png", "/store/perk-labs.jpg"]) {
    const response = await request.get(photo);
    expect(response.status(), photo).toBe(200);
    expect(response.headers()["content-type"], photo).toMatch(/^image\//);
    expect(response.headers()["cache-control"], photo).toBe(
      "public, max-age=86400, stale-while-revalidate=604800",
    );
    expect(response.headers()["set-cookie"], photo).toBeUndefined();
  }
  const page = await request.get("/online/no-such-photo.webp", { maxRedirects: 0 });
  expect(page.headers()["cache-control"]).toBe("private, no-store");
});

test("صورة أول شاشة بأولوية عالية، وعلى الهاتف قصٌّ طولي بدقة شاشته", async ({
  page,
  viewport,
}) => {
  await page.goto("/");
  const poster = page.locator("#top picture img");
  await expect(poster).toHaveAttribute("fetchpriority", "high");
  const current = await poster.evaluate((image: HTMLImageElement) => image.currentSrc);
  expect(current.includes("hero-poster-portrait")).toBe((viewport?.width ?? 0) < 481);
  await page.goto("/memberships");
  await expect(page.locator("main img").first()).toHaveAttribute("fetchpriority", "high");
});
