import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { bookServiceSlot, type Db } from "@masar/db";
import {
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
  unwrap,
} from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { serviceSlotCancelPath, serviceSlotPath } from "../src/config/admin-services";
import { fill } from "../src/i18n/fill";
import { newClub, newStaff, signIn, TEXT } from "./admin-support";
import { randomMobile, testDb } from "./payments-support";
import { mailboxFile } from "./portal-env";

/** رسالة إلغاء النادي (القرار 182) من اللوحة إلى صندوق بريد وهمي، بالمقاسين. كل البيانات مصنوعة. */
const { serviceDesk, notices } = TEXT;
const { mail } = serviceDesk.bookings;
const DAY_MS = 86_400_000;
const PRICE = 10_000;
const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

interface Mail {
  readonly email: string;
  readonly subject: string;
  readonly text: string;
}

async function mailsTo(origin: string, email: string): Promise<Mail[]> {
  const lines = await readFile(mailboxFile(Number(new URL(origin).port)), "utf8").catch(() => "");
  return lines
    .split("\n")
    .filter((line) => line.includes(email))
    .map((line) => JSON.parse(line) as Mail);
}

/** موعد تأهيل بعد ثلاثة أيام حجزه ثلاثة: عربي، وإنجليزي، ومن لا بريد له. */
async function bookedRehabSlot(clubId: string) {
  const now = new Date();
  const service = await createServiceProduct(db, clubId, PRICE, {
    category: "rehab",
    package: { kind: "sessions", sessions: 3 },
    validityDays: 30,
    sessionMinutes: 60,
    private: true,
  });
  const coachId = await createTestCoach(db, clubId, "rehab", now);
  const startsAt = new Date(
    `${new Date(now.getTime() + 3 * DAY_MS).toISOString().slice(0, 10)}T13:00:00Z`,
  );
  const slotId = await createTestSlot(db, { clubId, coachId, startsAt, capacity: 3, now });
  const id = randomUUID().slice(0, 8);
  const [arabic, english] = [`ar-${id}@example.test`, `en-${id}@example.test`];
  const contacts = [
    { customerEmail: arabic },
    { customerEmail: english, locale: "en" as const },
    {},
  ];
  for (const contact of contacts) {
    const { entitlementId } = await buyService(db, service, randomMobile(), now, contact);
    const by = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
    const booking = { clubId, entitlementId, slotId, by, now };
    unwrap(await bookServiceSlot(db, { ...booking, facilityHours: TEST_OPEN_HOURS }));
  }
  return { slotId, arabic, english };
}

/** الإرسال بعد رد الصفحة: تُحدَّث حتى تظهر الحالة. */
async function expectStates(page: Page, states: readonly string[]): Promise<void> {
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId("cancellation-mail")).toHaveText(states, { timeout: 1_000 });
  }).toPass();
}

for (const size of SIZES) {
  test(`إلغاء حجز ثم الموعد: رسالة واحدة لكل عميل، وحالتها بجانب اسمه (${String(size.width)})`, async ({
    page,
    baseURL,
  }) => {
    test.slow();
    await page.setViewportSize(size);
    const origin = baseURL ?? "";
    const club = await newClub(db);
    const { slotId, arabic, english } = await bookedRehabSlot(club.id);
    await signIn(page, await newStaff(db, club, { withTotp: true }));

    await page.goto(serviceSlotPath(slotId));
    const first = page
      .getByRole("group")
      .filter({ hasText: serviceDesk.bookings.cancelTitle })
      .first();
    await first.getByText(serviceDesk.bookings.cancelTitle, { exact: true }).click();
    await first.getByRole("button", { name: serviceDesk.bookings.cancelSubmit }).click();
    await expect(page.getByText(notices.service_booking_cancelled)).toBeVisible();
    await expectStates(page, [mail.states.sent]);

    await page.goto(serviceSlotCancelPath(slotId));
    const affected = fill(serviceDesk.cancelSlot.affected, { count: "2" });
    await expect(page.getByText(affected)).toBeVisible();
    await expect(page.getByText(serviceDesk.cancelSlot.mailed)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("cancel.png"), fullPage: true });
    await page.getByLabel(serviceDesk.cancelSlot.reason).selectOption("coach_unavailable");
    await page.getByRole("button", { name: serviceDesk.cancelSlot.submit }).click();
    await expect(page.getByText(notices.service_slot_cancelled)).toBeVisible();
    await expectStates(page, [
      mail.states.sent,
      mail.states.sent,
      `${mail.states.no_email}${mail.order}`,
    ]);
    await page.screenshot({ path: test.info().outputPath("slot.png"), fullPage: true });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    const [toArabic, toEnglish] = [await mailsTo(origin, arabic), await mailsTo(origin, english)];
    expect([toArabic.length, toEnglish.length]).toEqual([1, 1]);
    expect(toArabic[0]?.text).toContain("عادت الجلسة إلى باقتك");
    expect(toEnglish[0]?.text).toContain("Riyadh time");
    expect(JSON.stringify([toArabic, toEnglish])).not.toMatch(
      /تأهيل|علاج|rehab|coach_unavailable/i,
    );
  });
}
