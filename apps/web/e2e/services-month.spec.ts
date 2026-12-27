import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import { expect, test, type Page } from "@playwright/test";
import { servicesAr } from "../src/i18n/dictionaries/services-ar";
import { importCoaches } from "./coaches-month-support";
import { randomIp, testDb } from "./payments-support";
import {
  buy,
  closeServicesClub,
  openServicesClub,
  orderPath,
  type ServicesClub,
} from "./services-site-support";
import { expectNoOverflow, shot } from "./settings-support";

/** حجز العميل وأمامه أربعة مدربين بمواعيد تلقائية (القرار 189): المدرب ثم اليوم ثم الموعد. */
const { booking } = servicesAr;
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

let db: Db;
let club: ServicesClub;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = testDb();
  club = await openServicesClub(db);
  const { clubId, staffId } = club.author;
  const { email } = await db.staffUser.findUniqueOrThrow({ where: { id: staffId } });
  await importCoaches(db, clubId, email);
});

test.afterAll(async () => {
  await closeServicesClub(club);
  await db.serviceCoach.updateMany({
    where: { clubId: club.author.clubId, autoSlots: true },
    data: { active: false, autoSlots: false },
  });
  await db.$disconnect();
});

async function expectClean(page: Page, name: string): Promise<void> {
  await expectNoOverflow(page, name);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(
    violations.map(({ id }) => id),
    name,
  ).toEqual([]);
  await shot(page, name);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  const size = String(viewport.width);
  test.describe(`مقاس ${size}`, () => {
    test.use({ viewport });

    test("يختار مدربًا ويومًا من أيام أخرى ويحجز", async ({ page }) => {
      await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
      const { orderId, entitlementId } = await buy(club, club.training);
      await page.goto(await orderPath(db, orderId));
      const picker = page.getByTestId("slot-picker");
      const coaches = picker.getByRole("navigation", { name: booking.coaches });
      await expect(coaches.getByRole("link")).toHaveCount(5);
      await expectClean(page, `booking-month-all-${size}`);

      await coaches.getByRole("link", { name: "مدرب باء" }).click();
      await expect(coaches.getByRole("link", { name: "مدرب باء" })).toHaveAttribute(
        "aria-current",
        "true",
      );
      const days = picker.getByRole("navigation", { name: booking.days });
      await days.getByText(booking.laterDays).click();
      await days.getByRole("link").nth(8).click();
      await expect(days.getByRole("link").nth(8)).toHaveAttribute("aria-current", "true");
      await expect(picker.locator("[data-slot]").filter({ hasText: "مدرب ألف" })).toHaveCount(0);
      await expectClean(page, `booking-month-coach-${size}`);

      await picker.getByRole("link", { name: /^احجز/ }).nth(3).click();
      const confirm = page.getByTestId("confirm-booking");
      await expect(confirm).toContainText("مدرب باء");
      await confirm.getByRole("button", { name: booking.confirm.submit }).click();
      await expect(page.getByTestId("booking-result")).toContainText("تم حجز موعدك");
      expect(await db.serviceBooking.count({ where: { entitlementId } })).toBe(1);
    });
  });
}
