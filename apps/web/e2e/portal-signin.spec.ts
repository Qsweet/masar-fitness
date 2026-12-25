import { existsSync, readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { online as t } from "../src/i18n/dictionaries/online-ar";
import { MAN } from "../src/test/health-screening-fixtures";
import { mailboxFile } from "./portal-env";
import { main, test } from "./portal-checks";
import {
  freshIp,
  newMember,
  openSession,
  SESSION_COOKIE,
  signedInMember,
  type Member,
} from "./portal-support";

/** الدخول برابط البريد، والخروج، وما يُرفض. الرسالة يكتبها الخادم في صندوق وهمي (`portal-mail-sink.mjs`). */
const SIGN_IN = /\/online\/sign-in$/;
const MEMBER_SCREENS = ["today", "plan", "workout", "scan", "week", "account", "survey"];

function linksFor(origin: string, email: string): string[] {
  const file = mailboxFile(Number(new URL(origin).port));
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as { readonly email: string; readonly url: string })
    .filter((mail) => mail.email === email)
    .map((mail) => mail.url);
}

/** يطلب الرابط من الصفحة ويرجع نص ما يراه الزائر بعدها. */
async function requestLink(page: Page, email: string): Promise<string> {
  await page.goto("/online/sign-in");
  await page.getByLabel(t.email).fill(email);
  await page.getByRole("button", { name: t.linkRequest }).click();
  await expect(page).toHaveURL(/\/online\/sign-in\?notice=sent$/);
  await expect(page.getByText(t.linkSent)).toBeVisible();
  return main(page).innerText();
}

async function mailedLink(page: Page, origin: string, member: Member): Promise<string> {
  await requestLink(page, member.email);
  await expect.poll(() => linksFor(origin, member.email).length).toBe(1);
  return linksFor(origin, member.email)[0] ?? "";
}

async function activate(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await page.getByRole("button", { name: t.enter }).click();
}

async function sessionCookies(page: Page) {
  return (await page.context().cookies()).filter(({ name }) => name === SESSION_COOKIE);
}

test.beforeEach(async ({ context }) => {
  await freshIp(context);
});

test("صفحتا الدخول والتفعيل لكلٍّ عنوان رئيسي واحد", async ({ page }) => {
  for (const path of ["/online/sign-in", "/online/activate"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1, name: t.authHeading })).toBeVisible();
  }
});

test("رابط البريد يدخل المشترك مرة واحدة، والاستعمال الثاني مرفوض", async ({
  page,
  browser,
  db,
  origin,
}) => {
  const member = await newMember(db, { profile: MAN, name: "سالم" });
  const link = await mailedLink(page, origin, member);
  expect(link).toMatch(new RegExp(`^${origin}/online/activate#[\\w-]{43}$`, "u"));

  await activate(page, link);
  await expect(page).toHaveURL(`${origin}/online/today`);
  await expect(main(page).getByText("سالم").filter({ visible: true }).first()).toBeVisible();
  const [cookie] = await sessionCookies(page);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", domain: "yalla.localhost" });

  const other = await browser.newContext();
  await freshIp(other);
  const second = await other.newPage();
  await activate(second, link);
  await expect(second).toHaveURL(/\/online\/sign-in\?notice=expired$/);
  await expect(second.getByText(t.linkExpired)).toBeVisible();
  expect(await sessionCookies(second)).toEqual([]);
  await other.close();
});

test("رابط انتهت مدته مرفوض ولا يفتح جلسة", async ({ page, db, origin }) => {
  const member = await newMember(db, { profile: MAN });
  const link = await mailedLink(page, origin, member);
  const { orderId } = member;
  await db.digitalAuthProof.updateMany({
    where: { orderId, purpose: "claim" },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await activate(page, link);
  await expect(page.getByText(t.linkExpired)).toBeVisible();
  expect(await sessionCookies(page)).toEqual([]);
  expect(await db.digitalAuthProof.count({ where: { orderId, purpose: "session" } })).toBe(0);
});

test("بريد غير مشترك يرى الرسالة نفسها، بلا رسالة ولا رابط ولا جلسة", async ({
  page,
  db,
  origin,
}) => {
  const unknown = `nobody-${crypto.randomUUID()}@example.test`;
  const forUnknown = await requestLink(page, unknown);
  expect(await sessionCookies(page)).toEqual([]);

  const member = await newMember(db);
  const forMember = await requestLink(page, member.email);
  expect(forUnknown).toBe(forMember);
  // رسالة المشترك طُلبت بعده ووصلت: لو كان لغيره رسالة لكانت سبقتها
  await expect.poll(() => linksFor(origin, member.email).length).toBe(1);
  expect(linksFor(origin, unknown)).toEqual([]);
  await page.goto("/online/today");
  await expect(page).toHaveURL(SIGN_IN);
});

test("الخروج يبطل الجلسة نفسها لا الكوكي وحدها", async ({ page, db, origin }) => {
  await signedInMember(page, db, origin, { profile: MAN });
  await page.goto("/online/account");
  const [before] = await sessionCookies(page);
  await page.getByRole("button", { name: t.signOut }).click();
  await expect(page).toHaveURL(`${origin}/online`);
  expect(await sessionCookies(page)).toEqual([]);

  await openSession(page, origin, before?.value ?? "");
  await page.goto("/online/today");
  await expect(page).toHaveURL(SIGN_IN);
});

test("بلا جلسة: كل شاشة مشترك تحوّل إلى الدخول", async ({ page }) => {
  for (const screen of MEMBER_SCREENS) {
    await page.goto(`/online/${screen}`);
    await expect(page, screen).toHaveURL(SIGN_IN);
    await expect(page.getByLabel(t.email)).toBeVisible();
  }
});

test("البوابة عربية وحدها: الرابط الإنجليزي يفتح الشاشة العربية نفسها", async ({
  page,
  db,
  origin,
}) => {
  await signedInMember(page, db, origin, { profile: MAN });
  for (const screen of ["today", "plan"]) {
    await page.goto(`/en/online/${screen}`);
    await expect(page).toHaveURL(new RegExp(`^${origin}(?:/ar)?/online/${screen}$`, "u"));
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(main(page)).toBeVisible();
  }
});
