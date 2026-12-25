import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { oldestClubId, type Db } from "@masar/db";
import { SLIDE_TEXT_LIMITS } from "@masar/domain";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { SLIDE_KIT } from "../src/content/slider-kit/kit";
import { ar } from "../src/i18n/dictionaries/ar";
import { en } from "../src/i18n/dictionaries/en";
import { KIT_MESSAGES } from "../src/server/slider-kit/messages";
import { mediaEnv } from "./admin-env";
import {
  createSlide,
  publishAll,
  SLIDER,
  SLIDER_SHOTS_DIR,
  type SlideInput,
} from "./admin-slider-support";
import { newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * عدّة إطلاق الشريط من أولها إلى الزائر (docs/SLIDER_KIT.md §4): الأمر نفسه الذي يشغّله المالك على
 * الخادم بقاعدة خادم اللوحة ومجلد صوره، ثم المعاينة، ثم النشر من اللوحة، ثم الشرائح الخمس في الرئيسية
 * باللغتين ولقطاتها. مشروع بعد `content-slider`، ويزيل شرائحه وينشر في آخره.
 */
const run = promisify(execFile);
const TOTAL = SLIDE_KIT.length;
const REMOVE_TIMEOUT = 120_000;
const [FIRST] = SLIDE_KIT;
let db: Db;
let clubId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = testDb();
  clubId = (await oldestClubId(db)) ?? "";
});

async function manager(page: Page): Promise<void> {
  await signIn(page, await newStaff(db, { id: clubId }, { role: "manager", withTotp: true }));
}

/** الأمر كما على الخادم، ببيئة خادم اللوحة (القاعدة ومجلد الصور)، ورمز خروجه ونصه. */
async function launchKit(uploads: boolean) {
  const baseURL = test.info().project.use.baseURL ?? "";
  const media = mediaEnv(Number(new URL(baseURL).port));
  const env = {
    ...process.env,
    SITE_URL: baseURL,
    MEDIA_DIR: media.MEDIA_DIR,
    MEDIA_UPLOADS: uploads ? media.MEDIA_UPLOADS : "",
  };
  return run("pnpm", ["slider:launch-kit"], { env }).then(
    ({ stdout }) => ({ code: 0, stdout }),
    (error: unknown) => {
      const failed = error as { code?: number; stdout?: string };
      return { code: failed.code ?? -1, stdout: failed.stdout ?? "" };
    },
  );
}

async function removeKit(browser: Browser): Promise<void> {
  const page = await browser.newPage();
  await manager(page);
  await page.goto("/admin/content/slider");
  const edit = page.getByTestId("slide-list").getByRole("link", { name: SLIDER.list.edit });
  while ((await edit.count()) > 0) {
    await edit.first().click();
    await page.getByRole("link", { name: SLIDER.form.remove }).click();
    await page.getByRole("button", { name: SLIDER.remove.submit }).click();
    await expect(page.getByText(TEXT.notices.content_slide_removed)).toBeVisible();
  }
  await page.goto("/admin/content/publish");
  const publish = page.getByRole("button", { name: TEXT.content.publish.submit });
  if ((await publish.count()) > 0) {
    await publish.click();
    await expect(page.getByText(TEXT.notices.content_published)).toBeVisible();
  }
  await page.close();
}

test.afterAll(async ({ browser }) => {
  // خمس إزالات ثم نشر: أطول من مهلة الخطاف الافتراضية
  test.setTimeout(REMOVE_TIMEOUT);
  await removeKit(browser);
  await db.$disconnect();
});

const region = (page: Page, label: string) => page.getByRole("region", { name: label });

test("الأمر يرفض بلا علم الرفع، ثم ينشئ المسودة وحدها، وتكراره لا يضيف شيئًا", async () => {
  test.slow();
  await newStaff(db, { id: clubId }, { role: "owner" });
  const refused = await launchKit(false);
  expect(refused.code).toBe(1);
  expect(refused.stdout).toContain(KIT_MESSAGES.uploadsOff);
  const before = await db.contentRelease.count({ where: { clubId } });
  const first = await launchKit(true);
  expect(first.code).toBe(0);
  expect(first.stdout).toContain(KIT_MESSAGES.done);
  const again = await launchKit(true);
  expect(again.stdout.match(/لم تُكرر/g)).toHaveLength(TOTAL);
  expect(await db.contentSlide.count({ where: { clubId } })).toBe(TOTAL);
  expect(await db.contentRelease.count({ where: { clubId } })).toBe(before);
});

test("الزائر لا يرى شيئًا قبل النشر، والمعاينة تعرض العدّة، ثم النشر يظهرها باللغتين", async ({
  page,
  browser,
}) => {
  const visitor = await browser.newPage();
  await visitor.goto("/");
  await expect(region(visitor, ar.slider.label)).toHaveCount(0);
  await manager(page);
  await page.goto("/admin/content/slider");
  await page.getByRole("link", { name: SLIDER.list.preview }).click();
  await expect(page.getByTestId("preview-bar")).toBeVisible();
  await expect(region(page, ar.slider.label)).toContainText(FIRST?.texts.ar.title ?? "");
  await page.getByRole("link", { name: TEXT.content.previewBar.exit }).click();
  await publishAll(page);

  await visitor.goto("/");
  const slides = region(visitor, ar.slider.label).getByRole("group", { name: /الشريحة \d من 5/ });
  await expect(slides).toHaveCount(TOTAL);
  for (const [index, slide] of SLIDE_KIT.entries()) {
    await expect(slides.nth(index)).toContainText(slide.texts.ar.title);
  }
  await visitor.goto("/en");
  const english = region(visitor, en.slider.label);
  await expect(english.getByRole("group", { name: /Slide \d of 5/ })).toHaveCount(TOTAL);
  await expect(english).toContainText(FIRST?.texts.en.title ?? "");
  await expect(english.getByRole("link").first()).toHaveAttribute("href", "/en#services");
  await visitor.close();
});

test("الشريحة كلها رابط من اللوحي فأعلى: نقرة فأرة حقيقية على الصورة تنتقل، باللغتين", async ({
  browser,
}) => {
  for (const width of [768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const tab = await context.newPage();
    for (const [home, label] of [
      ["/", ar.slider.label],
      ["/en", en.slider.label],
    ] as const) {
      await tab.goto(home);
      const slide = region(tab, label).locator('[data-slide="0"]');
      await slide.scrollIntoViewIfNeeded();
      // تحويم ثم نقر كما يفعل الزائر: التحويم كان يُسقط غطاء الرابط تحت المؤشر
      const point = await slide.locator("img").evaluate((image) => {
        const box = image.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      });
      await tab.mouse.move(point.x, point.y);
      await tab.mouse.click(point.x, point.y);
      await expect(tab).toHaveURL(/#services$/);
    }
    await context.close();
  }
});

/** نص بطول الحد تمامًا (نقاط ترميز)، بلا مسافة في آخره. */
function fit(phrase: string, length: number): string {
  const text = Array.from(phrase.repeat(Math.ceil(length / phrase.length)))
    .slice(0, length)
    .join("");
  return text.endsWith(" ") ? `${text.slice(0, -1)}م` : text;
}

const LIMITS = SLIDE_TEXT_LIMITS;
const pair = (ar: string, en: string, length: number) => ({
  ar: fit(ar, length),
  en: fit(en, length).replace(/م$/, "s"),
});
const LONGEST: SlideInput = {
  photo: "coaches-desktop.jpg",
  eyebrow: pair("سطر صغير فوق العنوان ", "A small line above ", LIMITS.eyebrow),
  title: pair("عنوان طويل يبلغ حد الحقل ", "A long title at the limit ", LIMITS.title),
  subtitle: pair(
    "سطر شارح طويل يبلغ حد الحقل كاملًا ",
    "A long line that explains ",
    LIMITS.subtitle,
  ),
  cta: pair("زر بتسمية طويلة جدًا ", "A long button label ", LIMITS.cta),
  internal: "/memberships",
  wholeSlide: true,
};

/**
 * هل كل عناصر نص الشريحة داخل حدودها، وزواياها الأربع فوق لوحة النص لا فوق الصورة (لا سطر يعبر
 * الحافة المائلة)، والعدّاد فوق أول سطر لا عليه؟
 */
function fitsInside(slide: Element): boolean {
  const frame = slide.getBoundingClientRect();
  const panel = slide.querySelector('div[aria-hidden="true"]');
  const parts = [...slide.querySelectorAll("p, h3, a")].map((part) => part.getBoundingClientRect());
  const onPanel = (x: number, y: number) =>
    panel !== null && document.elementsFromPoint(x, y).includes(panel);
  const inside = parts.every(
    (box) =>
      box.top >= frame.top &&
      box.bottom <= frame.bottom &&
      [box.left + 1, box.right - 1].every(
        (x) => onPanel(x, box.top + 1) && onPanel(x, box.bottom - 1),
      ),
  );
  const [counter, first] = parts;
  return inside && counter !== undefined && first !== undefined && counter.bottom <= first.top;
}

/** هل كل شرائح المسار بارتفاعه (شريحة بلا نص تتمدد مع أطول شريحة، فلا شريط فارغ تحتها)؟ */
function slidesFillTrack(slide: Element): boolean {
  const track = slide.parentElement?.getBoundingClientRect().height ?? 0;
  const slides = [...(slide.parentElement?.children ?? [])];
  return slides.every((item) => Math.abs(item.getBoundingClientRect().height - track) <= 1);
}

/** الشريحة الأولى بالمظهر النهاري: لوحة النص سطح داكن في المظهرين، وما حولها يتبع المظهر. */
async function shootLight(tab: Page, carousel: Locator, name: string): Promise<void> {
  const setTheme = (theme: string) =>
    tab.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
  await setTheme("light");
  await carousel.screenshot({ path: `${SLIDER_SHOTS_DIR}/${name}-light.png` });
  await setTheme("dark");
}

test("لقطات العدّة في الرئيسية: 390 و768 و1440 باللغتين، وكل شريحة بتخطيطاتها الثلاثة", async ({
  browser,
}) => {
  test.slow();
  for (const width of [390, 768, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const tab = await context.newPage();
    for (const [locale, label] of [
      ["ar", ar.slider.label],
      ["en", en.slider.label],
    ] as const) {
      await tab.goto(locale === "ar" ? "/" : "/en");
      const carousel = region(tab, label);
      await carousel.scrollIntoViewIfNeeded();
      for (let index = 0; index < TOTAL; index += 1) {
        await carousel.getByRole("button", { name: new RegExp(` ${String(index + 1)}$`) }).click();
        const slide = carousel.locator(`[data-slide="${String(index)}"]`);
        await slide.scrollIntoViewIfNeeded();
        await expect(slide.locator("img")).toHaveJSProperty("complete", true);
        const name = `kit-${locale}-${String(width)}-${String(index + 1)}`;
        await carousel.screenshot({ path: `${SLIDER_SHOTS_DIR}/${name}.png` });
        if (index === 0) {
          await shootLight(tab, carousel, name);
        }
      }
    }
    await context.close();
  }
});

test("نص بحدود الحقول القصوى يمدّ الشريحة ولا يُقص ولا يعبر الحافة: 768 إلى 1920 باللغتين", async ({
  page,
  browser,
}) => {
  test.slow();
  await manager(page);
  await createSlide(page, LONGEST);
  await createSlide(page, { photo: LONGEST.photo });
  await publishAll(page);
  const last = TOTAL + 1;
  for (const width of [768, 1024, 1440, 1920]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const tab = await context.newPage();
    for (const [locale, label] of [
      ["ar", ar.slider.label],
      ["en", en.slider.label],
    ] as const) {
      await tab.goto(locale === "ar" ? "/" : "/en");
      const carousel = region(tab, label);
      await carousel.getByRole("button", { name: new RegExp(` ${String(last)}$`) }).click();
      const slide = carousel.locator(`[data-slide="${String(TOTAL)}"]`);
      await slide.scrollIntoViewIfNeeded();
      await expect(slide.getByRole("link")).toBeVisible();
      await carousel.screenshot({
        path: `${SLIDER_SHOTS_DIR}/longest-${locale}-${String(width)}.png`,
      });
      expect(await slide.evaluate(fitsInside)).toBe(true);
      expect(await slide.evaluate(slidesFillTrack)).toBe(true);
    }
    await context.close();
  }
});
