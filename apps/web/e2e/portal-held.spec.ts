import { expect, type Page } from "@playwright/test";
import { online as t } from "../src/i18n/dictionaries/online-ar";
import { saveText } from "../src/features/online/save-text";
import { MAN } from "../src/test/health-screening-fixtures";
import { axeViolations, main, test } from "./portal-checks";
import { signedInMember } from "./portal-support";
import { setRow, startWorkout } from "./portal-workout";

/**
 * EA-064: طلب حفظ معلّق بلا رد. Next يرسل إجراءات الخادم واحدًا بعد الآخر فيحجز ما بعده، ولا يظهر هذا في اختبار
 * مكوّن بإجراء وهمي. المهلة 15 ثانية حقيقية هنا، لا ساعة وهمية.
 */
const TEST_TIMEOUT_MS = 90_000;
const REPLY = { timeout: 20_000 };

/** يحجز أول إرسال، ويمرّر ما بعده. `sent`: ما أرسله المتصفح فعلًا. */
async function holdFirstSave(page: Page) {
  let sent = 0;
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/online/**", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    sent += 1;
    if (sent === 1) await held;
    return route.continue();
  });
  return {
    release: () => {
      release();
    },
    sent: () => sent,
  };
}

const saveSet = (page: Page, set: number) =>
  page.getByRole("button", { name: `حفظ الجولة ${String(set)} وبدء الراحة` });

test.beforeEach(() => {
  test.setTimeout(TEST_TIMEOUT_MS);
});

test("طلب معلّق: التسجيل يستمر وما بعده «لم تُحفظ»، والكل يُحفظ مرة متى أُفرج عنه", async ({
  page,
  db,
  origin,
}) => {
  const { orderId } = await signedInMember(page, db, origin, { profile: MAN });
  await startWorkout(page);
  const held = await holdFirstSave(page);
  await saveSet(page, 1).click();
  await expect(setRow(page, 1)).toContainText(saveText.saving);
  await expect(setRow(page, 1)).toContainText(saveText.unsaved, REPLY);
  await expect(saveSet(page, 2)).toHaveAttribute("aria-disabled", "false");

  await saveSet(page, 2).click();
  await expect(setRow(page, 2)).toContainText(saveText.unsaved);
  await expect(main(page).getByRole("alert")).toContainText("الجولة 2 من");
  await expect(saveSet(page, 3)).toHaveAttribute("aria-disabled", "false");
  expect(held.sent()).toBe(1);
  expect(await db.digitalWorkoutSet.count({ where: { orderId } })).toBe(0);
  expect(await axeViolations(page)).toEqual([]);

  held.release();
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  await expect(main(page).getByText(saveText.unsaved)).toHaveCount(0);
  expect(await db.digitalWorkoutSet.count({ where: { orderId } })).toBe(2);
  expect(held.sent()).toBe(2);
});

test("إنهاء التمرين خلف طلب معلّق: يقول إنه لم يكتمل، ثم ينتهي متى أُفرج عنه", async ({
  page,
  db,
  origin,
}) => {
  const { orderId } = await signedInMember(page, db, origin, { profile: MAN });
  await startWorkout(page);
  const held = await holdFirstSave(page);
  await saveSet(page, 1).click();
  await page.getByRole("button", { name: t.finish }).click();
  await page.getByRole("button", { name: saveText.finishAnyway }).click();
  await expect(main(page).getByRole("status").filter({ hasText: saveText.saving })).toBeVisible();
  await expect(main(page).getByText(saveText.unavailable)).toBeVisible(REPLY);
  await expect(page).toHaveURL(/\/online\/workout$/u);

  held.release();
  await expect(page).toHaveURL(/\/online\/today\?notice=saved$/u);
  expect(await db.digitalWorkoutSet.count({ where: { orderId } })).toBe(1);
  expect(await db.digitalActivity.count({ where: { orderId, completedAt: null } })).toBe(0);
});

test("انتهت الجلسة أثناء التمرين: حفظ الجولة ينقل إلى الدخول", async ({ page, db, origin }) => {
  const { orderId } = await signedInMember(page, db, origin, { profile: MAN });
  await startWorkout(page);
  await db.digitalAuthProof.deleteMany({ where: { orderId } });
  await saveSet(page, 1).click();
  await expect(page).toHaveURL(/\/online\/sign-in$/u);
});
