import type { Db } from "@masar/db";
import { buyService, createServiceProduct } from "@masar/db/test-support";
import { expect, test } from "@playwright/test";
import {
  SERVICE_ROUTES,
  serviceCoachPath,
  serviceDayPath,
  serviceWeekPath,
} from "../src/config/admin-services";
import { fill } from "../src/i18n/fill";
import { newClub, newStaff, signIn, TEXT } from "./admin-support";
import { bookEach, importCoaches } from "./coaches-month-support";
import { randomMobile, testDb } from "./payments-support";
import { expectNoOverflow, shot } from "./settings-support";

/** المواعيد التلقائية في اللوحة (القرار 189): أربعة مدربين ونحو 36 موعدًا في اليوم، بمقاسي الهاتف والحاسوب. */
const { coaches } = TEXT.services;
const { schedule } = TEXT.serviceDesk;
const DAY_MS = 86_400_000;
const PRICE = 10_000;
const BOOKINGS = 5;
const TERMS = {
  category: "personal_training",
  package: { kind: "sessions", sessions: 6 },
  validityDays: 60,
  sessionMinutes: 60,
  private: false,
} as const;

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

/** أول اثنين بعد غد على الأقل: يوم عمل كامل وقبله يوم عمل. */
function nextWorkday(): string {
  for (let days = 2; ; days += 1) {
    const day = new Date(Date.now() + days * DAY_MS);
    if (day.getUTCDay() === 1) {
      return day.toISOString().slice(0, "YYYY-MM-DD".length);
    }
  }
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  const size = String(viewport.width);
  test.describe(`مقاس ${size}`, () => {
    test.use({ viewport });

    test("تشغيل الإعداد، وتغيير الساعات، والمحجوز خارجها، والجدول مقروء", async ({ page }) => {
      test.slow();
      const club = await newClub(db);
      const staff = await newStaff(db, club, { withTotp: true });
      const product = await createServiceProduct(db, club.id, PRICE, TERMS);
      const planned = await importCoaches(db, club.id, staff.email);
      expect(planned.map((coach) => coach.weekly)).toEqual([54, 54, 54, 54]);
      const day = nextWorkday();
      const owners = [];
      for (let index = 0; index < BOOKINGS; index += 1) {
        owners.push(await buyService(db, product, randomMobile(), new Date()));
      }
      await bookEach(db, club.id, owners, new Date(`${day}T05:00:00Z`));

      await signIn(page, staff);
      const alpha = await db.serviceCoach.findFirstOrThrow({
        where: { clubId: club.id, nameEn: "Coach Alpha" },
      });
      await page.goto(serviceCoachPath(alpha.id));
      const form = page.getByTestId("auto-slots-form");
      await expect(form.getByLabel(coaches.auto.enabled)).toBeChecked();
      await expect(form.getByLabel(coaches.auto.minutes)).toHaveValue("60");
      await expect(form.getByLabel(coaches.auto.capacity)).toHaveValue("1");
      await expectNoOverflow(page, `coach-${size}`);
      await shot(page, `coach-page-${size}`);

      await page.goto(serviceWeekPath(day));
      const workday = page.getByText(fill(schedule.daySummary, { count: "36", booked: "5" }));
      await expect(workday).toBeVisible();
      await expect(page.getByTestId("free-slots").first()).toBeVisible();
      await expectNoOverflow(page, `schedule-${size}`);
      await shot(page, `schedule-week-${size}`);
      await page.goto(serviceDayPath(day));
      await expect(page.getByText(fill(schedule.free, { count: "31" }))).toBeVisible();
      await expectNoOverflow(page, `bookings-${size}`);
      await shot(page, `bookings-day-${size}`);
      await page.getByTestId("free-slots").locator("summary").click();
      await expectNoOverflow(page, `bookings-open-${size}`);
      await shot(page, `bookings-day-free-open-${size}`);

      // تغيير الخدمة وعليها حجز قادم: يُرفض ويعرض روابط المواعيد التي تمنعه
      await page.goto(serviceCoachPath(alpha.id));
      await page.locator("#coach-category").selectOption("swimming");
      await page.getByRole("button", { name: coaches.form.save, exact: true }).click();
      const links = page.getByTestId("form-links").getByRole("link");
      await expect(links.first()).toHaveAttribute("href", new RegExp(SERVICE_ROUTES.schedule));
      await expect(page.locator("#coach-category")).toHaveValue("swimming");
      await expectNoOverflow(page, `coach-category-${size}`);
      await shot(page, `coach-category-refused-${size}`);

      // ساعات جديدة لا تشمل حجوزات الصباح: تبقى وتظهر للمالك
      await page.goto(serviceCoachPath(alpha.id));
      const all = page.getByRole("group", { name: coaches.hours.all });
      await all.getByLabel(coaches.hours.from).fill("13:00");
      await all.getByLabel(coaches.hours.to).fill("22:00");
      await page.getByRole("button", { name: coaches.hours.save }).click();
      await expect(page.getByText(TEXT.notices.service_hours_saved)).toBeVisible();
      await expect(page.getByTestId("booked-outside").getByRole("link").first()).toBeVisible();
      await shot(page, `coach-booked-outside-${size}`);

      await form.getByLabel(coaches.auto.enabled).uncheck();
      await form.getByRole("button", { name: coaches.auto.save }).click();
      await expect(page.getByText(TEXT.notices.service_auto_slots_saved)).toBeVisible();
      const free = { coachId: alpha.id, status: "open", bookedCount: 0 };
      expect(await db.serviceSlot.count({ where: free })).toBe(0);
      await page.goto(SERVICE_ROUTES.coaches);
      await expect(page.getByText("مدرب ألف")).toBeVisible();
    });
  });
}
