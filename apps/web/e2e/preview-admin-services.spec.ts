import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import {
  SERVICE_ROUTES,
  serviceClosePath,
  serviceSlotCancelPath,
  serviceSlotPath,
} from "../src/config/admin-services";
import { fill } from "../src/i18n/fill";
import { navLinks, newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";
import {
  buyPackage,
  enterCoach,
  enterPackage,
  enterSlots,
  startedBooking,
} from "./services-support";

/** شاشات الخدمات (القرار 179) على الخادم الذي علمها فيه مفتوح، بمقاس الهاتف. */
const { services, serviceDesk, notices } = TEXT;
const CUSTOMER_OPTION = 1;

let db: Db;

test.use({ viewport: { width: 390, height: 844 } });

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("المالك يدخل مدربًا وباقة وموعدين، ويحجز، ويسجل الحضور، ويلغي", async ({ page }) => {
  test.slow();
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  expect(await navLinks(page)).toEqual(expect.arrayContaining(Object.values(services.nav)));

  const coachId = await enterCoach(page, "مدرب المتصفح");
  const productId = await enterPackage(page, "باقة المتصفح");
  await page.goto(SERVICE_ROUTES.packages);
  await expect(page.getByText("3 جلسات + جلسة واحدة مجانًا، الإجمالي 4")).toBeVisible();
  await enterSlots(page, coachId);
  await expect(page.getByText(fill(serviceDesk.schedule.created, { count: "2" }))).toBeVisible();

  const { entitlementId, orderId } = await buyPackage(db, productId);
  const slot = await db.serviceSlot.findFirstOrThrow({
    where: { coachId },
    orderBy: { startsAt: "asc" },
  });
  await page.goto(serviceSlotPath(slot.id));
  await page.getByLabel(serviceDesk.slot.bookField).selectOption({ index: CUSTOMER_OPTION });
  await page.getByRole("button", { name: serviceDesk.slot.bookSubmit }).click();
  await expect(page.getByText(notices.service_booked)).toBeVisible();

  const started = await startedBooking(db, { clubId: club.id, coachId, entitlementId });
  await page.goto(serviceSlotPath(started));
  await page.getByRole("button", { name: serviceDesk.bookings.attended, exact: true }).click();
  await expect(page.getByText(notices.service_attendance_saved)).toBeVisible();
  const marked = await db.serviceBooking.findFirstOrThrow({ where: { slotId: started } });
  expect(marked.status).toBe("attended");

  await page.goto(serviceSlotCancelPath(slot.id));
  await expect(page.getByText(fill(serviceDesk.cancelSlot.affected, { count: "1" }))).toBeVisible();
  await page.getByLabel(serviceDesk.cancelSlot.reason).selectOption("coach_unavailable");
  await page.getByRole("button", { name: serviceDesk.cancelSlot.submit }).click();
  await expect(page.getByText(notices.service_slot_cancelled)).toBeVisible();

  await page.goto(serviceClosePath(orderId));
  await expect(page.getByText("3 جلسات + جلسة واحدة مجانًا، الإجمالي 4")).toBeVisible();
  await page.getByLabel(serviceDesk.close.reason).selectOption("refunded");
  await page.getByRole("button", { name: serviceDesk.close.submit }).click();
  await expect(page.getByText(notices.service_closed)).toBeVisible();
});

test("الشاشات كلها بلا تمرير أفقي على الهاتف، والمدير يرى الترخيص ولا يؤكده", async ({ page }) => {
  await signIn(page, await newStaff(db, await newClub(db), { withTotp: true, role: "manager" }));
  for (const path of [
    ...Object.values(SERVICE_ROUTES),
    `${SERVICE_ROUTES.packagesNew}?service=rehab`,
  ]) {
    expect((await page.goto(path))?.status(), path).toBe(200);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await page.goto(SERVICE_ROUTES.settings);
  await expect(page.getByText(serviceDesk.settings.licenceOwnerOnly)).toBeVisible();
  await expect(
    page.getByRole("button", { name: serviceDesk.settings.licenceConfirm, exact: true }),
  ).toHaveCount(0);
});
