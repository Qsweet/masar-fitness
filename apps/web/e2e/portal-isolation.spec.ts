import type { Db } from "@masar/db";
import { expect, type APIResponse, type Page } from "@playwright/test";
import { MAN, WOMAN } from "../src/test/health-screening-fixtures";
import { main, test } from "./portal-checks";
import {
  freshIp,
  newMember,
  newSession,
  openSession,
  SESSION_COOKIE,
  signedInMember,
} from "./portal-support";

/**
 * عزل المشتركين، وعزل المضيفين كما في `brand-journey.integration.test.ts` (القرار 144): جلسة يلا ستارت
 * تُكتب وتُقبل على مضيفها وحده، وتبويب على مضيف النادي لا يستهلك رابط الدخول.
 */
const HTTP_SEE_OTHER = 303;

/** أصل النادي على الخادم نفسه (`SITE_URL`). */
function clubOf(origin: string): string {
  return `http://localhost:${new URL(origin).port}`;
}

test("مشترك لا يصل بيانات غيره بتغيير الرابط أو حقول النموذج", async ({ page, db, origin }) => {
  const other = await newMember(db, { name: "نورة", profile: WOMAN, weightKg: 61.5 });
  const mine = await signedInMember(page, db, origin, { name: "سالم", profile: MAN });
  const query = new URLSearchParams({
    orderId: other.orderId,
    order: other.reference,
    email: other.email,
    member: other.orderId,
  });
  for (const screen of ["today", "plan", "week", "account"]) {
    await page.goto(`/online/${screen}?${query.toString()}`);
    await expect(main(page)).toBeVisible();
    const text = await main(page).innerText();
    for (const secret of ["نورة", "61.5", other.reference, other.email]) {
      expect(text, screen).not.toContain(secret);
    }
    if (screen === "account") expect(text).toContain(mine.reference);
  }
  for (const path of [`today/${other.orderId}`, `account/${other.reference}`]) {
    expect((await page.goto(`/online/${path}`))?.status(), path).toBe(404);
  }

  await page.goto("/online/week");
  await page.locator("form", { has: page.locator('[name="weight"]') }).evaluate((form, id) => {
    const field = document.createElement("input");
    Object.assign(field, { type: "hidden", name: "orderId", value: id });
    form.append(field);
  }, other.orderId);
  await page.locator('[name="weight"]').fill("90");
  await page.locator('[name="consent"]').check();
  await page.getByRole("button", { name: /حفظ قياس اليوم/u }).click();
  await expect(page).toHaveURL(/notice=saved$/);
  expect(await db.digitalMeasure.count({ where: { orderId: mine.orderId } })).toBe(1);
  await openSession(page, origin, await newSession(db, other.orderId));
  await page.goto("/online/week");
  await expect(main(page)).toContainText("61.5 kg");
  await expect(main(page)).not.toContainText("90 kg");
});

/**
 * يرسل النموذج كما يرسله متصفح بلا JavaScript إلى الخادم نفسه بمضيف يختاره الاختبار: الوسيط يحوّل القراءة
 * إلى مضيف يلا ستارت ويمرر الإرسال، فالحارس المختبَر هنا هو حارس الجلسة نفسه.
 */
async function postForm(
  page: Page,
  target: { readonly origin: string; readonly path: string; readonly cookie?: string },
  fields: Readonly<Record<string, string>>,
): Promise<APIResponse> {
  const action = await page.locator('form input[name^="$ACTION_ID_"]').first().getAttribute("name");
  return page.request.post(`http://127.0.0.1:${new URL(target.origin).port}${target.path}`, {
    multipart: { [action ?? ""]: "", ...fields },
    maxRedirects: 0,
    headers: {
      host: new URL(target.origin).host,
      origin: target.origin,
      ...(target.cookie ? { cookie: `${SESSION_COOKIE}=${target.cookie}` } : {}),
    },
  });
}

function measures(db: Db, orderId: string): Promise<number> {
  return db.digitalMeasure.count({ where: { orderId } });
}

test("جلسة يلا ستارت لا تُقبل على مضيف النادي", async ({ page, db, origin }) => {
  const club = clubOf(origin);
  const { orderId } = await newMember(db, { profile: MAN });
  const token = await newSession(db, orderId);
  await freshIp(page.context());
  await openSession(page, club, token);
  // القراءة تنتقل إلى مضيف يلا ستارت، والكوكي لا تنتقل معها
  await page.goto(`${club}/online/today`);
  await expect(page).toHaveURL(`${origin}/online/sign-in`);

  await openSession(page, origin, token);
  await page.goto("/online/week");
  const path = "/online/week";
  const fields = { weight: "90", consent: "yes" };
  const refused = await postForm(page, { origin: club, path, cookie: token }, fields);
  expect(refused.status()).toBe(HTTP_SEE_OTHER);
  expect(refused.headers().location).toMatch(/\/online\/sign-in$/);
  expect(await measures(db, orderId)).toBe(0);
  // الطلب نفسه على مضيفها يُحفظ: الرفض سببه المضيف لا شكل الطلب
  const saved = await postForm(page, { origin, path, cookie: token }, fields);
  expect(saved.headers().location).toMatch(/\/online\/week\?notice=saved$/);
  expect(await measures(db, orderId)).toBe(1);
});
