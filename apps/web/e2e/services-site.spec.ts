import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import { placeServiceOrder } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { servicesAr } from "../src/i18n/dictionaries/services-ar";
import { servicesEn } from "../src/i18n/dictionaries/services-en";
import { DEMO_URL, fillBuyer, randomIp, randomMobile, testDb } from "./payments-support";
import {
  afternoon,
  buy,
  closeServicesClub,
  LIST_RIYALS,
  MEMBER_RIYALS,
  newClubMember,
  newMember,
  openServicesClub,
  openSlot,
  orderPath,
  signInCustomer,
  SWIM_NAME,
  takeSeat,
  type ServicesClub,
} from "./services-site-support";
import { expectNoOverflow, shot } from "./settings-support";

/**
 * شراء الخدمات وحجزها كما يفعلها العميل (القرار 181): صفحة البرنامج ← صفحة الشراء الواحدة ← مزوّد الاختبار
 * ← صفحة الطلب يحجز منها، و«حسابي» لصاحب الجلسة. بيانات اختبار، ولا مال ولا شبكة خارجية.
 */
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SIZES = [
  { width: 390, height: 844, lastDay: 4 },
  { width: 1440, height: 900, lastDay: 5 },
] as const;
const { booking, checkout, offer } = servicesAr;
const SESSIONS = "my-services";

let db: Db;
let club: ServicesClub;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = testDb();
  club = await openServicesClub(db);
});

test.afterAll(async () => {
  await closeServicesClub(club);
  await db.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

async function expectClean(page: Page, name: string): Promise<void> {
  await expect(page).toHaveTitle(/\S/);
  await expectNoOverflow(page, name);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  const found = violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
  expect(found, name).toEqual([]);
  await shot(page, name);
}

/** من صفحة الشراء المفتوحة إلى صفحة الطلب المدفوع، بمزوّد الاختبار. */
async function pay(page: Page, prefix: "" | "/en", mobile: string): Promise<void> {
  await fillBuyer(page, prefix, mobile);
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: prefix === "" ? /^ادفع / : /^Pay / })
    .first()
    .click();
  await expect(page).toHaveURL(DEMO_URL);
  await page
    .getByRole("button", { name: prefix === "" ? "دفع ناجح" : "Successful payment" })
    .click();
  await expect(page.getByTestId(SESSIONS)).toBeVisible();
}

const allowance = (page: Page) => page.getByTestId("service-allowance");
const pick = (page: Page) => page.getByTestId("slot-picker").getByRole("link", { name: /^احجز/ });

test("باقة بلا موعد يُحجز لا تُعرض: الصفحة بزر واتساب، ورابط شرائها يقول إنها غير متاحة", async ({
  page,
}) => {
  await page.goto("/programs/adult-swimming");
  await expect(page.getByTestId("service-packages")).toHaveCount(0);
  await expect(page.getByRole("main").locator('a[href*="wa.me"]').first()).toBeVisible();
  await page.goto(`/checkout/${club.swim.slug}`);
  await expect(page.getByRole("heading", { name: checkout.closedTitle })).toBeVisible();
  await expect(page.getByRole("button", { name: /^ادفع / })).toHaveCount(0);

  await openSlot(club, "swimming", afternoon(2));
  await openSlot(club, "swimming", afternoon(2, 1));
  await openSlot(club, "swimming", afternoon(3));
  await openSlot(club, "personal_training", afternoon(2));
  await openSlot(club, "rehab", afternoon(2));
  // بطاقة الرئيسية تتبع البيع نفسه: السعر المعلن لا «السعر عند التواصل»
  await page.goto("/");
  const homeCard = page.locator("#services li").filter({ hasText: "تعليم السباحة" });
  await expect(homeCard).toContainText(String(LIST_RIYALS));
});

for (const { lastDay, ...viewport } of SIZES) {
  const size = String(viewport.width);
  test.describe(`مقاس ${size}`, () => {
    test.use({ viewport });

    test("ضيف: يختار باقة السباحة ويقرأ القواعد ويدفع ويحجز من صفحة طلبه", async ({ page }) => {
      test.slow();
      const full = await openSlot(club, "swimming", afternoon(lastDay), 1);
      await page.goto("/programs/adult-swimming");
      const card = page.locator(`[data-package="${club.swim.slug}"]`);
      await expect(card).toContainText("6 حصص");
      await expect(card).toContainText("مدة الحصة: 45 دقيقة");
      await expect(card).toContainText("14 يومًا");
      await expect(card).toContainText(offer.vat);
      await expect(card).toContainText(offer.member.condition);
      // سعر المشترك معلن للزائر بشرطه (القرار 218)، والزائر يدفع السعر المعلن أدناه
      await expect(card.getByTestId("member-price")).toContainText(String(MEMBER_RIYALS));
      await expect(page.getByTestId("service-coaches")).toContainText("مدرب اختبار");
      await expect(page.getByTestId("service-coaches")).toContainText(offer.nextSlot);
      await expectClean(page, `services-1-program-${size}`);

      await card.getByRole("button", { name: offer.choose }).click();
      await expect(page).toHaveURL(new RegExp(`/checkout/${club.swim.slug}\\?added=`));
      await expect(page.getByTestId("order-total")).toContainText(String(LIST_RIYALS));
      await expect(page.getByTestId("member-hint").getByRole("link")).toHaveAttribute(
        "href",
        `/account?buy=${club.swim.slug}`,
      );
      const rules = page.getByTestId("service-rules");
      for (const rule of [
        checkout.rules.noCancel,
        checkout.rules.missed,
        checkout.rules.substitute,
      ]) {
        await expect(rules).toContainText(rule);
      }
      await expect(page.getByTestId("package-terms")).toContainText("6 حصص");
      await expectClean(page, `services-2-checkout-${size}`);

      await pay(page, "", randomMobile());
      await expect(allowance(page)).toHaveText("6 من 6");
      await expect(page.getByText(booking.noUpcoming)).toBeVisible();
      await expectClean(page, `services-3-order-${size}`);

      await pick(page).first().click();
      const confirm = page.getByTestId("confirm-booking");
      await expect(confirm).toBeFocused();
      await expect(confirm).toContainText(booking.confirm.rule);
      await expectClean(page, `services-4-confirm-${size}`);
      await confirm.getByRole("button", { name: booking.confirm.submit }).click();
      const result = page.getByTestId("booking-result");
      await expect(result).toContainText("تم حجز موعدك");
      await expect(result).toBeFocused();
      await expect(allowance(page)).toHaveText("5 من 6");
      await expectClean(page, `services-5-booked-${size}`);
      await expect(page.getByTestId("slot-picker")).toContainText(booking.yours);
      // تحديث الصفحة لا يحجز مرة ثانية
      await page.reload();
      await expect(allowance(page)).toHaveText("5 من 6");

      // آخر مقعد يأخذه غيره وصفحة التأكيد مفتوحة
      const days = page.getByTestId("slot-picker").getByRole("navigation").getByRole("link");
      await days.last().click();
      await page.locator(`[data-slot="${full}"]`).getByRole("link").click();
      await expect(confirm).toBeFocused();
      await takeSeat(club, full);
      await confirm.getByRole("button", { name: booking.confirm.submit }).click();
      await expect(result).toHaveText(booking.problems.slot_full);
      await expect(page.locator(`[data-slot="${full}"]`)).toContainText(booking.full);
      await expect(allowance(page)).toHaveText("5 من 6");
      await expectClean(page, `services-6-full-${size}`);
    });

    test("EN بلوحة المفاتيح: التدريب الشخصي من البطاقة إلى الحجز", async ({ page }) => {
      test.slow();
      await page.goto("/en/programs/personal-training");
      const bought = "6 sessions + 2 free sessions, 8 in total";
      const card = page.locator(`[data-package="${club.training.slug}"]`);
      await expect(card).toContainText(bought);
      const choose = card.getByRole("button", { name: servicesEn.offer.choose });
      await choose.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/en\/checkout\/personal-training-/);
      await expect(page.getByTestId("service-rules")).toContainText(
        servicesEn.checkout.rules.noCancel,
      );
      await expect(page.getByTestId("package-terms")).toContainText(bought);
      await expectClean(page, `services-en-checkout-${size}`);
      await pay(page, "/en", randomMobile());
      await expect(allowance(page)).toHaveText("8 of 8");
      await expect(page.getByTestId("service-bought")).toHaveText(bought);
      const slot = page.getByTestId("slot-picker").getByRole("link", { name: /^Book/ }).first();
      await slot.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("confirm-booking")).toBeFocused();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("booking-result")).toContainText("Your session is booked");
      await expect(allowance(page)).toHaveText("7 of 8");
      await expectClean(page, `services-en-booked-${size}`);
    });

    test("التدريب الشخصي بالعربية: المدفوعة والمجانية والإجمالي في البطاقة والشراء والطلب", async ({
      page,
    }) => {
      const bought = "6 حصص + حصتان مجانًا، الإجمالي 8";
      await page.goto("/programs/personal-training");
      const card = page.locator(`[data-package="${club.training.slug}"]`);
      await expect(card).toContainText(bought);
      await expect(card).toContainText("مدة الحصة: 45 دقيقة");
      await expectClean(page, `services-pt-program-${size}`);
      await card.getByRole("button", { name: offer.choose }).click();
      await expect(page.getByTestId("package-terms")).toContainText(bought);
      await expect(page.getByTestId("service-rules")).toContainText("احجز حصصك خلالها");
      await expectClean(page, `services-pt-checkout-${size}`);

      const pending = await placeServiceOrder(db, club.training, randomMobile(), new Date());
      await page.goto(await orderPath(db, pending));
      await expect(page.getByTestId("service-bought")).toContainText(bought);
      await expectClean(page, `services-pt-pending-${size}`);

      const owner = await buy(club, club.training);
      await page.goto(await orderPath(db, owner.orderId));
      await expect(page.getByRole("heading", { name: "حصصك ومواعيدك" })).toBeVisible();
      await expect(page.getByTestId("service-bought")).toHaveText(bought);
      await expect(allowance(page)).toHaveText("8 من 8");
      await expectClean(page, `services-pt-order-${size}`);
    });

    test("التأهيل: ليس علاجًا، ولا سؤال صحي، ولا وسوم ولا مسار في المرجع", async ({ page }) => {
      const response = await page.goto("/programs/rehab");
      expect(response?.headers()["referrer-policy"]).toBe("strict-origin");
      await expectClean(page, `services-rehab-program-${size}`);
      await page
        .locator(`[data-package="${club.rehab.slug}"]`)
        .getByRole("button", { name: offer.choose })
        .click();
      await expect(page.getByTestId("service-rules")).toContainText(checkout.rules.rehab);
      await expect(page.getByTestId("package-terms")).toContainText("3 أيام في الأسبوع");
      await expect(page.locator("form textarea, form select")).toHaveCount(0);
      await expectClean(page, `services-rehab-checkout-${size}`);
      const direct = await page.request.get(`/checkout/${club.rehab.slug}`);
      expect(direct.headers()["cache-control"]).toContain("no-store");
    });

    test("عضو بجلسته: سعر الأعضاء له وحده، ثم يحجز من «حسابي»", async ({
      page,
      context,
      baseURL,
    }) => {
      test.slow();
      const member = await newMember(club);
      await signInCustomer(context, club, member.customerId, baseURL ?? "");
      await page.goto("/programs/adult-swimming");
      const card = page.locator(`[data-package="${club.swim.slug}"]`);
      await expect(card.getByTestId("member-price")).toContainText(String(MEMBER_RIYALS));
      await expectClean(page, `services-member-program-${size}`);
      await card.getByRole("button", { name: offer.choose }).click();
      await expect(page.getByTestId("order-total")).toContainText(String(MEMBER_RIYALS));

      await fillBuyer(page, "", randomMobile());
      await page.getByRole("checkbox").check();
      await page
        .getByRole("button", { name: /^ادفع / })
        .first()
        .click();
      // نص الرفض وحده: «سعر الأعضاء لجوال حسابك» في الملخص قبل الإرسال أيضًا
      await expect(page.getByText(/اكتب جوال الحساب نفسه/).first()).toBeVisible();
      await shot(page, `services-member-phone-${size}`);
      await pay(page, "", member.mobile);

      await page.goto("/account");
      await expect(page.getByTestId(SESSIONS)).toContainText(SWIM_NAME.ar);
      await pick(page).first().click();
      const confirm = page.getByTestId("confirm-booking");
      await confirm.getByRole("button", { name: booking.confirm.submit }).click();
      await expect(page).toHaveURL(/\/account\?service=.*booked=/);
      await expect(page.getByTestId("booking-result")).toContainText("تم حجز موعدك");
      await expectNoOverflow(page, "حسابي");
      await shot(page, `services-account-${size}`);

      // الخروج يخفي الجلسات معه
      await page.getByRole("button", { name: "تسجيل الخروج" }).click();
      await expect(page.getByTestId(SESSIONS)).toHaveCount(0);
    });

    test("مشترك المقر كما أكده نادارو: سعر المشتركين واشتراكه في حسابه", async ({
      page,
      context,
      baseURL,
    }) => {
      const customerId = await newClubMember(club);
      await signInCustomer(context, club, customerId, baseURL ?? "");
      await page.goto(`/checkout/${club.swim.slug}`);
      await expect(page.getByTestId("order-total")).toContainText(String(MEMBER_RIYALS));
      await expect(page.getByTestId("member-hint")).toHaveCount(0);
      await page.goto("/account");
      await expect(page.getByText("اشتراكك في النادي")).toBeVisible();
      await expectClean(page, `services-club-account-${size}`);
    });

    test("باقة انتهت صلاحيتها، ورمز طلب لا يفتح حق غيره", async ({ page }) => {
      const expired = await buy(club, club.swim, 30);
      await page.goto(await orderPath(db, expired.orderId));
      await expect(page.getByTestId("service-state")).toHaveText(booking.state.expired);
      await expect(page.getByTestId("slot-picker")).toHaveCount(0);
      await expectClean(page, `services-expired-${size}`);

      const other = await buy(club, club.swim);
      const path = await orderPath(db, expired.orderId);
      await page.goto(`${path}?service=${other.entitlementId}`);
      await expect(page.locator(`[data-service="${other.entitlementId}"]`)).toHaveCount(0);
    });
  });
}

test.describe("بلا JavaScript", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test("اختيار الموعد وتأكيده بروابط ونموذج عاديين", async ({ page }) => {
    const owner = await buy(club, club.swim);
    await page.goto(await orderPath(db, owner.orderId));
    await pick(page).first().click();
    await page
      .getByTestId("confirm-booking")
      .getByRole("button", { name: booking.confirm.submit })
      // فحص الثبات قبل النقر لا يعمل بلا JavaScript
      .press("Enter");
    await expect(page.getByTestId("booking-result")).toContainText("تم حجز موعدك");
    expect(await db.serviceBooking.count({ where: { entitlementId: owner.entitlementId } })).toBe(
      1,
    );
  });
});
