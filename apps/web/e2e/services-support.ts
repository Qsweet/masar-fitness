import { bookServiceSlot, createServiceSlot, type Db } from "@masar/db";
import {
  buyService,
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
  unwrap,
  type PaidService,
} from "@masar/db/test-support";
import { expect, type Page } from "@playwright/test";
import { SERVICE_ROUTES } from "../src/config/admin-services";
import { TEXT } from "./admin-support";
import { randomMobile } from "./payments-support";

/** خطوات شاشات الخدمات كما يفعلها المالك، وما لا يُصنع من اللوحة: الشراء، وموعد مضى وقته. */
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const WAIT_DAYS = 3;
const { packages, coaches } = TEXT.services;
const { schedule } = TEXT.serviceDesk;

const PRICE_RIYALS = 100;
const HALALAS = 100;

export async function enterCoach(page: Page, name: string): Promise<string> {
  await page.goto(SERVICE_ROUTES.coachesNew);
  await page.getByLabel(coaches.form.nameAr).fill(name);
  await page.getByLabel(coaches.form.nameEn).fill("Test Coach");
  await page.getByLabel(coaches.form.category).selectOption("swimming");
  await page.getByLabel(coaches.form.certificates).fill("شهادة إنقاذ (تجربة)");
  await page.getByRole("button", { name: coaches.form.create }).click();
  await page.getByText(TEXT.notices.service_coach_created).waitFor();
  const all = page.getByRole("group", { name: coaches.hours.all });
  await all.getByLabel(coaches.hours.from).fill("08:00");
  await all.getByLabel(coaches.hours.to).fill("01:00");
  await page.getByRole("button", { name: coaches.hours.save }).click();
  await page.getByText(TEXT.notices.service_hours_saved).waitFor();
  return idFromUrl(page);
}

function idFromUrl(page: Page): string {
  return new URL(page.url()).pathname.split("/").at(-1) ?? "";
}

/** باقة سباحة: تُحفظ مخفية ثم تُعرض للبيع من صفحة التأكيد. */
export async function enterPackage(page: Page, name: string): Promise<string> {
  const { form } = packages;
  await page.goto(`${SERVICE_ROUTES.packagesNew}?service=swimming`);
  await page.getByLabel(form.nameAr).fill(name);
  await page.getByLabel(form.nameEn).fill("Swim package");
  await page.getByLabel(form.summaryAr).fill("وصف تجربة");
  await page.getByLabel(form.summaryEn).fill("Test summary");
  await page.getByLabel(form.packageKind).selectOption("sessions");
  await page.getByLabel(packages.units.session.paid).fill("3");
  await page.getByLabel(packages.units.session.free).fill("1");
  await page.getByLabel(form.validityDays).fill("30");
  await page.getByLabel(packages.units.session.length).fill("60");
  await page.getByLabel(form.price).fill(String(PRICE_RIYALS));
  await page.getByRole("button", { name: form.create }).click();
  await page.getByText(TEXT.notices.service_package_created).waitFor();
  const id = idFromUrl(page);
  await expect(page.getByLabel(packages.units.session.paid)).toHaveValue("3");
  await expect(page.getByLabel(packages.units.session.free)).toHaveValue("1");
  await page.getByRole("link", { name: packages.actions.publish }).click();
  await page.getByRole("button", { name: packages.actions.publish }).click();
  await page.getByText(TEXT.notices.service_package_published).waitFor();
  return id;
}

/** الرابعة عصرًا بعد ثلاثة أيام (ومعه الأسبوع التالي): داخل ساعات المسبح والسباحة في كل يوم. */
export async function enterSlots(page: Page, coachId: string): Promise<void> {
  const day = new Date(Date.now() + WAIT_DAYS * DAY_MS).toISOString().slice(0, "YYYY-MM-DD".length);
  await page.goto(SERVICE_ROUTES.slotsNew);
  await page.getByLabel(schedule.form.coach).selectOption(coachId);
  await page.getByLabel(schedule.form.startsAt).fill(`${day}T16:00`);
  await page.getByLabel(schedule.form.minutes).fill("60");
  await page.getByLabel(schedule.form.capacity).fill("6");
  await page.getByLabel(schedule.form.weeks).fill("2");
  await page.getByRole("button", { name: schedule.form.submit }).click();
}

export async function buyPackage(db: Db, productId: string): Promise<PaidService> {
  const product = await db.product.findUniqueOrThrow({
    where: { id: productId },
    include: { versions: true },
  });
  const [version] = product.versions;
  if (version === undefined) {
    throw new Error("باقة بلا نسخة");
  }
  const service = {
    productId,
    slug: product.slug,
    versionId: version.id,
    kind: "service" as const,
    priceMinor: PRICE_RIYALS * HALALAS,
    durationMonths: null,
    bonusMonths: 0,
  };
  return buyService(db, service, randomMobile(), new Date());
}

/** موعد بدأ قبل ساعة ومعه حجز العميل: الحضور لا يُسجَّل قبل البداية، والمتصفح لا يقدّم الساعة. */
export async function startedBooking(
  db: Db,
  input: { clubId: string; coachId: string; entitlementId: string },
): Promise<string> {
  const { clubId, coachId, entitlementId } = input;
  const startsAt = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS - HOUR_MS);
  const now = new Date(startsAt.getTime() - DAY_MS);
  await db.serviceLessonWindow.create({
    data: { clubId, category: "swimming", startMinute: 0, endMinute: 1440, updatedAt: now },
  });
  await db.serviceCoachHours.deleteMany({ where: { coachId } });
  await db.serviceCoachHours.createMany({
    data: Array.from({ length: 7 }, (_, weekday) => ({
      coachId,
      weekday,
      startMinute: 0,
      endMinute: 1440,
    })),
  });
  const common = { clubId, facilityHours: TEST_OPEN_HOURS, now };
  const { slotId } = unwrap(
    await createServiceSlot(db, {
      ...common,
      coachId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR_MS),
      capacity: 6,
      actor: TEST_STAFF_ACTOR,
    }),
  );
  const by = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
  unwrap(await bookServiceSlot(db, { ...common, entitlementId, slotId, by }));
  return slotId;
}
