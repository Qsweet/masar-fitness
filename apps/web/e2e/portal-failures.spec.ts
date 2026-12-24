import { mkdirSync } from "node:fs";
import type { Db } from "@masar/db";
import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { ONLINE_PURCHASE_COOKIES } from "../src/config/brand-hosts";
import { THEME_COOKIE, type ThemeMode } from "../src/config/theme";
import { saveText } from "../src/features/online/save-text";
import { checkoutAr } from "../src/i18n/dictionaries/checkout-ar";
import { online as t, orderStateText } from "../src/i18n/dictionaries/online-ar";
import { paymentAr } from "../src/i18n/dictionaries/payment-ar";
import { MAX_SETS } from "../src/features/online/workout-limits";
import { MAN } from "../src/test/health-screening-fixtures";
import { axeViolations, horizontalOverflow, main, test } from "./portal-checks";
import { freshIp, newOrder, openAttempt, payOrder, signedInMember } from "./portal-support";

/**
 * EA-063: صفحة الطلب تقول حالته ولا تعرض الدفع إلا على ما يُدفع. EA-064: حفظ لم يصل يبقى على الشاشة
 * بعلامة وتنبيه وإعادة. الإخفاق حقيقي: طلب مقطوع في المتصفح، أو جلسة أُنهيت في القاعدة فيرفض الخادم.
 */
const THEMES: readonly ThemeMode[] = ["dark", "light"];
const { review } = checkoutAr;
const SHOTS = "screens/portal-failures";

async function useTheme(page: Page, origin: string, theme: ThemeMode): Promise<void> {
  await page.context().addCookies([{ name: THEME_COOKIE, value: theme, url: origin }]);
}

async function expectClean(page: Page, name: string): Promise<void> {
  expect.soft(await axeViolations(page)).toEqual([]);
  expect.soft(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  mkdirSync(SHOTS, { recursive: true });
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: `${SHOTS}/${name}-${String(width)}.png`, fullPage: true });
}

const setStatus = {
  cancelled: (db: Db, id: string) =>
    db.$executeRaw`UPDATE orders SET status = 'cancelled', cancelled_at = now() WHERE id = ${id}::uuid`,
  expired: (db: Db, id: string) =>
    db.$executeRaw`UPDATE orders SET status = 'expired', expired_at = expires_at WHERE id = ${id}::uuid`,
  refunded: async (db: Db, id: string) => {
    await payOrder(db, id);
    return db.$executeRaw`UPDATE orders SET status = 'refunded' WHERE id = ${id}::uuid`;
  },
};
const STATES = {
  cancelled: { ...orderStateText.cancelled, action: review.startAgain },
  expired: { title: review.expiredTitle, body: review.expiredLead, action: review.startAgain },
  refunded: { ...orderStateText.refunded, action: review.startAgain },
} as const;

for (const theme of THEMES) {
  for (const state of ["cancelled", "expired", "refunded"] as const) {
    test(`طلب لا يُدفع: ${state} (${theme})`, async ({ page, db, origin }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const { orderId, publicToken, reference } = await newOrder(db);
      await setStatus[state](db, orderId);
      await freshIp(page.context());
      await useTheme(page, origin, theme);
      await page
        .context()
        .addCookies([{ name: ONLINE_PURCHASE_COOKIES.local, value: publicToken, url: origin }]);
      const { title, body, action } = STATES[state];
      for (const path of ["status?notice=failed", "payment"]) {
        await page.goto(`/online/${path}`);
        await expect(main(page).getByRole("heading", { name: title })).toBeVisible();
        await expect(main(page).getByText(body)).toBeVisible();
        await expect(main(page).getByText(reference)).toBeVisible();
        await expect(main(page).getByRole("button")).toHaveCount(0);
        await expect(main(page).getByText(t.pending)).toHaveCount(0);
        await expect(main(page).getByText(t.failed)).toHaveCount(0);
        await expect(main(page).getByRole("link", { name: t.help })).toBeVisible();
      }
      await expectClean(page, `order-${state}-${theme}`);
      await main(page).getByRole("link", { name: action }).click();
      await expect(page).toHaveURL(/\/online#subscribe$/u);
    });
  }
}

for (const theme of THEMES) {
  test(`فاتت المهلة وجلسة الدفع مفتوحة: «نتحقق»، ثم يصل الدفع (${theme})`, async ({
    page,
    db,
    origin,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const placedAt = new Date(Date.now() - 24 * 3_600_000);
    const { orderId, publicToken } = await newOrder(db, {}, placedAt);
    await openAttempt(db, orderId, placedAt);
    await freshIp(page.context());
    await useTheme(page, origin, theme);
    await page
      .context()
      .addCookies([{ name: ONLINE_PURCHASE_COOKIES.local, value: publicToken, url: origin }]);
    const { verifyingTitle, verifyingLead } = paymentAr.headline;
    for (const path of ["payment", "status?notice=failed"]) {
      await page.goto(`/online/${path}`);
      await expect(main(page).getByRole("heading", { name: verifyingTitle })).toBeVisible();
      await expect(main(page).getByText(verifyingLead)).toBeVisible();
      await expect(main(page).getByRole("button")).toHaveCount(0);
      await expect(main(page).getByRole("link", { name: review.startAgain })).toHaveCount(0);
      await expect(main(page).getByRole("link", { name: t.help })).toBeVisible();
    }
    await expectClean(page, `order-verifying-${theme}`);
    await payOrder(db, orderId);
    await main(page).getByRole("link", { name: t.check }).click();
    await page.reload();
    await expect(main(page).getByRole("heading", { name: t.accepted })).toBeVisible();
  });
}

/** يقطع إرسالات الصفحة إلى الخادم حتى يُستدعى الناتج. */
async function cutSaves(page: Page): Promise<() => Promise<void>> {
  const cut = (route: Route) =>
    route.request().method() === "POST" ? route.abort("connectionfailed") : route.fallback();
  await page.route("**/online/**", cut);
  return () => page.unroute("**/online/**", cut);
}

/** تباين نص العنصر مع خلفيته بعد مزج الطبقات الشفافة. axe يترك بعض هذه الحالات «غير محسومة» فتمر. */
function contrast(target: Locator): Promise<number> {
  return target.evaluate((element) => {
    const rgba = (value: string) => {
      const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/gu) ?? []).map(Number);
      return { rgb: [r, g, b], a };
    };
    const luminance = (rgb: readonly number[]) => {
      const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const layers = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const layer = rgba(getComputedStyle(node).backgroundColor);
      layers.unshift(layer);
      if (layer.a === 1) break;
    }
    const back = layers.reduce<readonly number[]>(
      (under, { rgb, a }) => rgb.map((c, i) => c * a + (under[i] ?? 0) * (1 - a)),
      [255, 255, 255],
    );
    const pair = [luminance(rgba(getComputedStyle(element).color).rgb), luminance(back)];
    return (Math.max(...pair) + 0.05) / (Math.min(...pair) + 0.05);
  });
}

async function startWorkout(page: Page): Promise<void> {
  await page.goto("/online/workout");
  await page.getByRole("button", { name: "ابدأ تمرين اليوم الآن" }).click();
  await expect(page.getByRole("button", { name: "حفظ الجولة 1 وبدء الراحة" })).toBeVisible();
}

const setRow = (page: Page, set: number) =>
  main(page)
    .getByRole("listitem")
    .filter({ hasText: `جولة ${String(set)}` })
    .filter({ hasText: "RPE" });

const alert = (page: Page) => main(page).getByRole("alert");
const retry = (page: Page) => main(page).getByRole("button", { name: saveText.retry });
const timerIdle = (page: Page) => main(page).getByRole("button", { name: "بدء المؤقّت" });

for (const theme of THEMES) {
  test(`جولة انقطعت شبكتها: باقية بتنبيه، والإعادة تحفظها مرة واحدة (${theme})`, async ({
    page,
    db,
    origin,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { orderId } = await signedInMember(page, db, origin, { profile: MAN });
    await useTheme(page, origin, theme);
    await startWorkout(page);
    const restore = await cutSaves(page);
    await page.getByRole("spinbutton", { name: "الوزن بالكيلوجرام" }).fill("42.5");
    await page.getByRole("button", { name: "حفظ الجولة 1 وبدء الراحة" }).press("Enter");

    await expect(alert(page)).toContainText("الجولة 1 من");
    await expect(setRow(page, 1)).toContainText(saveText.unsaved);
    await expect(setRow(page, 1)).toContainText("42.5 kg");
    await expect(timerIdle(page)).toHaveCount(0);
    expect(await db.digitalWorkoutSet.count({ where: { orderId } })).toBe(0);
    for (const text of [setRow(page, 1), alert(page), retry(page)]) {
      expect.soft(await contrast(text)).toBeGreaterThanOrEqual(4.5);
    }
    await expectClean(page, `workout-failed-${theme}`);

    await retry(page).focus();
    await page.keyboard.press("Enter");
    await expect(alert(page)).toContainText("الجولة 1 من");
    await expect(retry(page)).toBeFocused();

    await restore();
    await page.keyboard.press("Enter");
    await expect(retry(page)).toHaveCount(0);
    await expect(alert(page)).toHaveCount(0);
    await expect(setRow(page, 1)).not.toContainText(saveText.unsaved);
    await expect(page.getByRole("button", { name: "حفظ الجولة 2 وبدء الراحة" })).toBeFocused();
    await expect(timerIdle(page)).toHaveCount(0);
    expect(await db.digitalWorkoutSet.findMany({ where: { orderId } })).toEqual([
      expect.objectContaining({ setNumber: 1, reps: 12, weightTenths: 425, rpe: 7 }),
    ]);
  });
}

test("جولة رفضها الخادم: باقية بتنبيه حتى يقبلها", async ({ page, db, origin }) => {
  const { orderId } = await signedInMember(page, db, origin, { profile: MAN });
  await startWorkout(page);
  const finishElsewhere = (completedAt: Date | null) =>
    db.digitalActivity.updateMany({ where: { orderId }, data: { completedAt } });
  await finishElsewhere(new Date());
  await page.getByRole("button", { name: "حفظ الجولة 1 وبدء الراحة" }).click();
  await expect(alert(page)).toContainText("الجولة 1 من");
  await expect(setRow(page, 1)).toContainText(saveText.unsaved);
  await finishElsewhere(null);
  await retry(page).click();
  await expect(setRow(page, 1)).not.toContainText(saveText.unsaved);
  await expect(alert(page)).toHaveCount(0);
  await expect.poll(() => db.digitalWorkoutSet.count({ where: { orderId } })).toBe(1);
});

test("إنهاء التمرين وفيه جولة لم تُحفظ: يتوقف ويقول السبب، ولا «تم الحفظ»", async ({
  page,
  db,
  origin,
}) => {
  const { orderId } = await signedInMember(page, db, origin, { profile: MAN });
  await startWorkout(page);
  const restore = await cutSaves(page);
  await page.getByRole("button", { name: "حفظ الجولة 1 وبدء الراحة" }).click();
  await expect(setRow(page, 1)).toContainText(saveText.unsaved);
  await restore();
  const finish = page.getByRole("button", { name: t.finish });
  const blocked = main(page).getByText(saveText.finishBlocked);
  await finish.click();
  await expect(blocked).toBeVisible();
  await expect(blocked).toHaveAttribute("role", "alert");
  await expect(page).toHaveURL(/\/online\/workout$/u);
  const open = { orderId, completedAt: null };
  expect(await db.digitalActivity.count({ where: open })).toBe(1);
  await expectClean(page, "finish-blocked");

  await retry(page).click();
  await expect(setRow(page, 1)).not.toContainText(saveText.unsaved);
  await expect(blocked).toHaveCount(0);
  await finish.click();
  await expect(page).toHaveURL(/\/online\/today\?notice=saved$/u);
  expect(await db.digitalWorkoutSet.count({ where: { orderId } })).toBe(1);
  expect(await db.digitalActivity.count({ where: open })).toBe(0);
});

test("بعد آخر جولة يقبلها الخادم: الزر موقوف بسببه، والجولة المرفوضة تُحذف", async ({
  page,
  db,
  origin,
}) => {
  const { orderId } = await signedInMember(page, db, origin, { profile: MAN });
  await startWorkout(page);
  const { activityKey } = await db.digitalActivity.findFirstOrThrow({ where: { orderId } });
  const set = { orderId, activityKey, blockIndex: 0, reps: 8, weightTenths: 400, rpe: 8 };
  await db.digitalWorkoutSet.create({ data: { ...set, setNumber: MAX_SETS - 1 } });
  await page.reload();
  const saveLast = page.getByRole("button", { name: `حفظ الجولة ${String(MAX_SETS)} وبدء` });
  const restore = await cutSaves(page);
  await saveLast.click();
  await expect(setRow(page, MAX_SETS)).toContainText(saveText.unsaved);
  await expect(main(page).getByText(saveText.setLimit(MAX_SETS))).toBeVisible();
  await expect(saveLast).toHaveAttribute("aria-disabled", "true");
  await expectClean(page, "set-limit");
  await main(page)
    .getByRole("button", { name: saveText.removeSet(MAX_SETS) })
    .click();
  await expect(setRow(page, MAX_SETS)).toHaveCount(0);
  await expect(alert(page)).toHaveCount(0);
  await expect(saveLast).toBeFocused();
  await restore();
  await saveLast.click();
  await expect(setRow(page, MAX_SETS)).not.toContainText(saveText.unsaved);
  await expect.poll(() => db.digitalWorkoutSet.count({ where: { orderId } })).toBe(2);
});

test("نموذج انقطعت شبكته: الوزن باقٍ في مكانه بتنبيه، ثم يُحفظ", async ({ page, db, origin }) => {
  const { orderId } = await signedInMember(page, db, origin, { profile: MAN });
  await page.goto("/online/week");
  const restore = await cutSaves(page);
  const weight = page.getByRole("textbox", { name: t.weight });
  await weight.fill("78.5");
  await page.getByLabel(t.weightConsent).check();
  const save = page.getByRole("button", { name: /حفظ قياس اليوم/u });
  await save.click();
  await expect(alert(page)).toHaveText(t.unavailable);
  await expect(weight).toHaveValue("78.5");
  expect(await db.digitalMeasure.count({ where: { orderId } })).toBe(0);
  await expectClean(page, "weight-failed");
  await restore();
  await save.click();
  await expect(page).toHaveURL(/\/online\/week\?notice=saved$/u);
  expect(await db.digitalMeasure.count({ where: { orderId } })).toBe(1);
});
