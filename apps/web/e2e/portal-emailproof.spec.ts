import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { Db } from "@masar/db";
import { expect, type Browser, type Page } from "@playwright/test";
import { online as t } from "../src/i18n/dictionaries/online-ar";
import { periodText } from "../src/i18n/dictionaries/online-period-ar";
import { MAN } from "../src/test/health-screening-fixtures";
import { mailboxFile } from "./portal-env";
import { main, test } from "./portal-checks";
import { freshIp, newMember, openPurchase, signedInMember } from "./portal-support";

/** كوكي الشراء يثبت الدفع لا البريد، والتجديد والإضافة لمن أثبت بريده وحده (القرار 180). */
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
  // الرسالة تُكتب قبل أن يكتمل تحويل النموذج، وفتح رابطها أثناءه يُلغى
  await page.waitForURL(/notice=sent$/);
  await expect.poll(() => linksFor(origin, email).length).toBe(before + 1);
  await page.goto(linksFor(origin, email).at(-1) ?? "");
  await page.getByRole("button", { name: t.enter }).click();
  await expect(page).toHaveURL(`${origin}/online/today`);
}

/** رابط رسالة التفعيل لهذا الطلب، كما يكتبه الخادم. */
async function openActivationMail(page: Page, db: Db, origin: string, orderId: string) {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const digest = createHash("sha256").update(`email-link:${token}`).digest("hex");
  const expiresAt = new Date(Date.now() + LINK_MS);
  await db.digitalAuthProof.create({ data: { orderId, digest, purpose: "claim", expiresAt } });
  await page.goto(`${origin}/online/activate#${token}`);
  await page.getByRole("button", { name: t.enter }).click();
}

async function otherBrowser(browser: Browser, origin: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: origin });
  await freshIp(context);
  return context.newPage();
}

/** زر التجديد لمن أثبت بريده وحده: مدته تُضاف إلى حسابه (القرار 180، الدفعة 2). */
test("زر التجديد لجلسة أثبتت بريدها، وجلسة كوكي الشراء تفتح رابط بريدها أولًا", async ({
  page,
  db,
  origin,
}) => {
  const renewal = main(page).locator('a[href*="#subscribe"]');
  const { email } = await signedInMember(page, db, origin, { profile: MAN });
  await page.goto("/online/account");
  await expect(main(page).getByText(periodText.prove)).toBeVisible();
  await expect(main(page).getByRole("link", { name: periodText.proveLink })).toBeVisible();
  await expect(renewal).toHaveCount(0);
  await page.goto("/online/today");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(renewal).toHaveCount(0);

  await signInByEmail(page, origin, email);
  await expect(renewal.first()).toHaveText(periodText.renew);
  await page.goto("/online/account");
  await expect(main(page).getByText(periodText.whileActive)).toBeVisible();
  await expect(main(page).getByRole("link", { name: periodText.renew })).toHaveAttribute(
    "href",
    "/online?gender=male#subscribe",
  );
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

test("شراء بالبريد نفسه من خارج الحساب: صاحبه يضيفه بضغطة، فتزيد النهاية ولا يتغير الحساب", async ({
  page,
  db,
  origin,
}) => {
  const first = await newMember(db, { profile: MAN });
  const second = await newMember(db, { email: first.email });
  const expiry = (orderId: string) =>
    db.digitalEnrollment
      .findUniqueOrThrow({ where: { orderId } })
      .then((row) => row.expiresAt?.getTime() ?? 0);
  const [end, other] = [await expiry(first.orderId), await expiry(second.orderId)];
  await freshIp(page.context());
  await signInByEmail(page, origin, first.email);
  await page.goto("/online/account");
  await expect(main(page).getByText(second.reference)).toBeVisible();
  await page.getByRole("button", { name: periodText.addNow }).click();
  await expect(page).toHaveURL(/notice=period_added$/);
  await expect(page.getByRole("status").filter({ hasText: periodText.added })).toBeVisible();
  await expect(page.locator("#invoice").getByText(first.reference)).toBeVisible();
  await expect(page.getByRole("button", { name: periodText.addNow })).toHaveCount(0);
  // النهاية زادت المدة الثانية كاملة: 42 يومًا، لا فرق النهايتين
  const accessMs = 42 * 86_400_000;
  expect(await expiry(first.orderId)).toBe(end + accessMs);
  expect(await expiry(second.orderId)).toBe(other);
});

test("الأقدم لم يُفتح من البريد: رابط الجديد يفتحه وحده، ثم يُجمعان باختيار صريح", async ({
  page,
  browser,
  db,
  origin,
}) => {
  const older = await newMember(db, { profile: { ...MAN, safety: "نعم" } });
  await freshIp(page.context());
  await openPurchase(page, origin, older.publicToken);
  await page.goto("/online/status");
  await page.getByRole("button", { name: t.enter }).click();
  await expect(page).toHaveURL(`${origin}/online/today`);

  const own = await newMember(db, { email: older.email, profile: MAN });
  const owner = await otherBrowser(browser, origin);
  await openActivationMail(owner, db, origin, own.orderId);
  await expect(owner).toHaveURL(`${origin}/online/today`);
  await owner.goto("/online/account");
  await expect(owner.locator("#invoice").getByText(own.reference)).toBeVisible();
  await expect(main(owner).getByText(older.reference)).toBeVisible();
  await expect(main(owner).getByText(periodText.addNote)).toBeVisible();
  // من كتب البريد خطأً ما زال في اشتراكه
  await page.goto("/online/account");
  await expect(page.locator("#invoice").getByText(older.reference)).toBeVisible();

  await owner.getByRole("button", { name: periodText.addNow }).click();
  await expect(owner).toHaveURL(/notice=period_added$/);
  await expect(owner.getByRole("button", { name: periodText.addNow })).toHaveCount(0);
  const joined = await db.digitalEnrollment.findUniqueOrThrow({ where: { orderId: own.orderId } });
  expect(joined.surveyCompletedAt).toBeNull();
  await page.goto("/online/account");
  await expect(page).toHaveURL(SIGN_IN);
  await owner.context().close();
});

test("مشتريات تنتظر موافقة على جمعها: الصفحة تشرح ذلك وترسل الموافقة", async ({ page, origin }) => {
  await page.goto(`${origin}/online/activate?notice=join#${"a".repeat(43)}`);
  await expect(main(page).getByText(periodText.joinNote)).toBeVisible();
  await expect(page.locator('input[name="join"]')).toHaveValue("yes");
  await expect(page.getByRole("button", { name: periodText.joinNow })).toBeEnabled();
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
