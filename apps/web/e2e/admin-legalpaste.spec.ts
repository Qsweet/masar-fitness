import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";
import { field, openSetting, saveSetting, SETTINGS } from "./settings-support";

/** لصق النص القانوني من Word (القرار 177): يُحوَّل عند الحفظ ما يُحوَّل بأمان، والرمز المرفوض يُسمّى. */
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("شروط يلا ستارت: الرمز يُرفض باسمه، والملصوق من Word يُحفظ كما يظهر بعد الحفظ", async ({
  page,
}) => {
  await signIn(page, await newStaff(db, await newClub(db), { role: "manager", withTotp: true }));
  await openSetting(page, "legal.yallaTerms");
  await page.getByRole("button", { name: SETTINGS.form.add }).click();
  await field(page, "sections.0.heading.ar").fill("القسم\u00a0١");
  const body = field(page, "sections.0.body.ar");
  await body.fill("مدة <العينة> ٣٠ يومًا");
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  await expect(page.getByText(SETTINGS.markupNames["<"])).toBeVisible();
  // الرفض لا يفقد ما كُتب ولا يغيّره
  await expect(body).toHaveValue("مدة <العينة> ٣٠ يومًا");

  await body.fill("١-\tمدة\u00a0العينة ٣٠ يومًا.\r\n\r\n۲- سطر\u200b ثانٍ.");
  await saveSetting(page);
  await expect(field(page, "sections.0.heading.ar")).toHaveValue("القسم 1");
  await expect(body).toHaveValue("1- مدة العينة 30 يومًا.\n2- سطر ثانٍ.");
  await page.reload();
  await expect(body).toHaveValue("1- مدة العينة 30 يومًا.\n2- سطر ثانٍ.");
  await expect(page.getByText(TEXT.errors["form.fix_fields"])).toHaveCount(0);
});
