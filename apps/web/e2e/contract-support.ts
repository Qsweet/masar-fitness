import AxeBuilder from "@axe-core/playwright";
import { oldestClubId, type Db } from "@masar/db";
import { createTestStaff } from "@masar/db/test-support";
import { expect, type Browser, type Page } from "@playwright/test";
import { contractAr } from "../src/i18n/dictionaries/contract-ar";
import { legalPage, publishLegalPages, type LegalAuthor } from "../src/test/legal-publisher";
import { expectNoOverflow, shot } from "./settings-support";

/** عدّة اختباري توقيع العقد (القرار 183): النشر على نادي الموقع وإخفاؤه، والتوقيع، والفحص. نصوص اختبار. */
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
export const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;
export const CLUB_TEXT = "بند اختبار للنادي لا قيمة قانونية له.";
export const SIGNATURE = "سارة العتيبي";
const { form } = contractAr;

export async function contractAuthor(db: Db): Promise<LegalAuthor> {
  const clubId = (await oldestClubId(db)) ?? "";
  return { db, clubId, staffId: (await createTestStaff(db, clubId, { role: "owner" })).id };
}

export function hideContracts(author: LegalAuthor): Promise<void> {
  return publishLegalPages(author, {
    "legal.contract": legalPage("", false),
    "legal.yallaContract": legalPage("", false),
  });
}

export async function expectClean(page: Page, name: string): Promise<void> {
  await expectNoOverflow(page, name);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  const found = violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
  expect(found, name).toEqual([]);
  await shot(page, name);
}

export const contractText = (page: Page) => page.getByTestId("contract-text");
export const signature = (page: Page) => page.getByLabel(form.signature);
export const consent = (page: Page) => page.getByRole("checkbox", { name: form.consent });
export async function sign(page: Page): Promise<void> {
  await signature(page).fill(SIGNATURE);
  await consent(page).check();
}

/** زائر آخر بلا كوكي هذا المتصفح. */
export async function stranger(browser: Browser, url: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const response = await page.goto(url);
  return { page, status: response?.status(), close: () => context.close() };
}
