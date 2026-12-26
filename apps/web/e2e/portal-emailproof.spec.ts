import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { expect, type Browser, type Page } from "@playwright/test";
import { online as t } from "../src/i18n/dictionaries/online-ar";
import { periodText } from "../src/i18n/dictionaries/online-period-ar";
import { MAN } from "../src/test/health-screening-fixtures";
import { mailboxFile } from "./portal-env";
import { main, test } from "./portal-checks";
import { freshIp, newMember, openPurchase, signedInMember } from "./portal-support";

/** كوكي الشراء يثبت الدفع لا البريد، وصفحة الحساب لا تعد بتمديد لا يحدث (القرار 180، الدفعة 1). */
const TOKEN_BYTES = 32;
const LINK_MS = 900_000;
const SIGN_IN = /\/online\/sign-in$/;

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

async function signInByEmail(page: Page, origin: string, email: string): Promise<void> {
  const before = linksFor(origin, email).length;
  await page.goto("/online/sign-in");
  await page.getByLabel(t.email).fill(email);
  await page.getByRole("button", { name: t.linkRequest }).click();
  await expect.poll(() => linksFor(origin, email).length).toBe(before + 1);
  await page.goto(linksFor(origin, email).at(-1) ?? "");
  await page.getByRole("button", { name: t.enter }).click();
  await expect(page).toHaveURL(`${origin}/online/today`);
}

async function otherBrowser(browser: Browser, origin: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: origin });
  await freshIp(context);
  return context.newPage();
}

test("مشترك ساري لا يرى زر تجديد يعد بالتمديد", async ({ page, db, origin }) => {
  await signedInMember(page, db, origin, { profile: MAN });
  await page.goto("/online/account");
  await expect(main(page).getByText(periodText.whileActive)).toBeVisible();
  await expect(main(page).locator('a[href*="#subscribe"]')).toHaveCount(0);
  await page.goto("/online/today");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(main(page).locator('a[href*="#subscribe"]')).toHaveCount(0);
});

test("من كتب بريد غيره يخرج حين يفتحه صاحب البريد، ولا يعود بكوكي الشراء", async ({
  page,
  browser,
  db,
  origin,
}) => {
  const member = await newMember(db, { profile: MAN });
  await freshIp(page.context());
  await openPurchase(page, origin, member.publicToken);
  await page.goto("/online/status");
  await page.getByRole("button", { name: t.enter }).click();
  await expect(page).toHaveURL(`${origin}/online/today`);

  const owner = await otherBrowser(browser, origin);
  await signInByEmail(owner, origin, member.email);
  await page.goto("/online/week");
  await expect(page).toHaveURL(SIGN_IN);
  await page.goto("/online/status");
  await page.getByRole("button", { name: t.enter }).click();
  await expect(page).toHaveURL(SIGN_IN);
  await owner.goto("/online/account");
  await expect(main(owner).getByText(member.reference)).toBeVisible();
  await owner.context().close();
});

test("شراءان بالبريد نفسه: الرابط يفتح الأول، ومنه يصل صاحبه إلى الثاني", async ({
  page,
  db,
  origin,
}) => {
  const first = await newMember(db, { profile: MAN });
  const second = await newMember(db, { email: first.email });
  await freshIp(page.context());
  await signInByEmail(page, origin, first.email);
  await page.goto("/online/account");
  await expect(page.locator("#invoice").getByText(first.reference)).toBeVisible();
  await page.getByRole("button", { name: periodText.otherOpen }).click();
  await expect(page.locator("#invoice").getByText(second.reference)).toBeVisible();
});

test("رابط صدر قبل تحديث الروابط: الصفحة تقول ذلك وتعرض طلب غيره، ولا جلسة", async ({
  page,
  db,
  origin,
}) => {
  const { orderId, email } = await newMember(db, { profile: MAN });
  await freshIp(page.context());
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  await db.digitalAuthProof.create({
    data: {
      digest: createHash("sha256").update(token).digest("hex"),
      orderId,
      purpose: "claim",
      expiresAt: new Date(Date.now() + LINK_MS),
    },
  });
  await page.goto(`${origin}/online/activate#${token}`);
  await page.getByRole("button", { name: t.enter }).click();
  await expect(page).toHaveURL(/\/online\/sign-in\?notice=link_renewed$/);
  await expect(page.getByRole("alert").filter({ hasText: t.linkRenewed })).toBeVisible();
  await signInByEmail(page, origin, email);
});
