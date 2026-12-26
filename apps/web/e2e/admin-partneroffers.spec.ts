import type { Db } from "@masar/db";
import { expect, test, type Page } from "@playwright/test";
import { expectNotice, field } from "./admin-catalog-support";
import { statValue } from "./admin-pages-support";
import {
  cell,
  offerRow,
  PARTNER_PATHS,
  partnerBadge,
  partnerCard,
  PARTNERS,
  seedOffer,
  seedPartner,
} from "./admin-partners-support";
import { formAlert, newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * عروض الشركاء ورموز الخصم في اللوحة: نشر عرض من بطاقة شريكه، وإيقاف العرض والشريك وتفعيلهما، وإضافة
 * الرموز بالنص الملصق وبالملف مع عدّاد «المضاف من المجموع». الشريك نفسه في `admin-partners.spec.ts`.
 */
const ERRORS = TEXT.errors;
const offers = PARTNERS.offers;
const form = PARTNERS.newOffer;
const codes = PARTNERS.codes;
const OFFER = { title: "خصم على الوجبات اليومية", badge: "خصم 25%" };
const SHARED = { title: "قهوة الصباح", badge: "كوب مجاني", typed: "masar10", stored: "MASAR10" };
const FIRST_BATCH = ["MSR-001", "MSR-002"];

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

function label(template: string, offer: string): string {
  return template.replace("{offer}", offer);
}

function importedNotice(added: number, total: number): string {
  return codes.imported.replace("{added}", String(added)).replace("{total}", String(total));
}

async function fillOffer(page: Page, title: string, badge: string): Promise<void> {
  await field(page, form.offerTitle).fill(title);
  await field(page, form.badge).fill(badge);
}

function poolOf(offerId: string): Promise<string[]> {
  return db.partnerCodePool
    .findMany({ where: { offerId }, orderBy: { code: "asc" } })
    .then((rows) => rows.map((row) => row.code));
}

test("نشر عرض من بطاقة الشريك: الشريك مختار، والناقص يُرفض، والعرض يظهر في جدوله", async ({
  page,
}) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  // الشريك المقصود ليس الخيار الأول في القائمة: يثبت أن `?partner=` هو ما اختاره
  const partner = await seedPartner(db, club, owner, "وعاء صحي");
  await seedPartner(db, club, owner, "محمصة الفجر");
  await signIn(page, owner);

  await page.goto(PARTNER_PATHS.list);
  const card = partnerCard(page, partner.name);
  await card.getByRole("link", { name: PARTNERS.partner.addOffer }).click();
  await expect(page).toHaveURL(new RegExp(`\\?partner=${partner.id}$`));
  await expect(field(page, form.partner)).toHaveValue(partner.id);

  await fillOffer(page, "خ", OFFER.badge);
  await page.getByRole("button", { name: form.submit }).click();
  await expect(formAlert(page)).toHaveText(ERRORS["partners.invalid_offer"]);
  expect(await db.partnerOffer.count({ where: { partnerId: partner.id } })).toBe(0);

  await fillOffer(page, OFFER.title, OFFER.badge);
  await field(page, form.kind).selectOption({ label: PARTNERS.benefitKinds.percentage_discount });
  await field(page, form.mode).selectOption({ label: PARTNERS.modes.unique_code });
  await field(page, form.tier).selectOption({ label: PARTNERS.tiers.vip_annual });
  await field(page, form.quota).selectOption({ label: PARTNERS.quotas.once });
  await page.getByRole("button", { name: form.submit }).click();

  await expect(page).toHaveURL(/\/admin\/partners\?done=partner_offer_created$/);
  await expectNotice(page, TEXT.notices.partner_offer_created);
  const row = partnerCard(page, partner.name).locator("tbody tr");
  await expect(row).toHaveCount(1);
  for (const part of [
    OFFER.title,
    OFFER.badge,
    PARTNERS.modes.unique_code,
    PARTNERS.tiers.vip_annual,
    PARTNERS.quotas.once,
    offers.active,
  ]) {
    await expect(row).toContainText(part);
  }
  await expect(statValue(page, PARTNERS.statsLabel, PARTNERS.stats.offers)).toHaveText("1");
  expect(await db.partnerOffer.findMany({ where: { partnerId: partner.id } })).toMatchObject([
    {
      titleAr: OFFER.title,
      benefitLabelAr: OFFER.badge,
      // الوصف القصير الفارغ يأخذ العنوان
      subtitleAr: OFFER.title,
      benefitKind: "percentage_discount",
      redemptionMode: "unique_code",
      eligibilityTier: "vip_annual",
      quotaPeriod: "once",
      sharedCode: null,
      active: true,
    },
  ]);
});

test("عرض برمز واحد للجميع: الرمز يُحفظ بحروف كبيرة ويظهر تحت طريقته", async ({ page }) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const partner = await seedPartner(db, club, owner);
  await signIn(page, owner);
  await page.goto(`${PARTNER_PATHS.offerCreate}?partner=${partner.id}`);
  await fillOffer(page, SHARED.title, SHARED.badge);
  await field(page, form.mode).selectOption({ label: PARTNERS.modes.shared_code });
  await field(page, form.sharedCode).fill(SHARED.typed);
  await page.getByRole("button", { name: form.submit }).click();
  await expectNotice(page, TEXT.notices.partner_offer_created);
  const row = offerRow(page, SHARED.title);
  await expect(cell(row, offers.columns.mode)).toContainText(SHARED.stored);
  // لا مخزون رموز لهذه الطريقة: شرطة، ولا رابط إضافة
  await expect(cell(row, offers.columns.codes)).toHaveText("—");
  await expect(
    row.getByRole("link", { name: label(offers.addCodesLabel, SHARED.title) }),
  ).toHaveCount(0);
});

test("إيقاف العرض والشريك وتفعيلهما من البطاقة يغيّر الشارة والقاعدة", async ({ page }) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const partner = await seedPartner(db, club, owner);
  const offer = await seedOffer(db, partner, owner, { title: "خصم الوجبات", mode: "qr_voucher" });
  await signIn(page, owner);
  await page.goto(PARTNER_PATHS.list);
  const row = offerRow(page, offer.title);
  const status = cell(row, offers.columns.status);
  const offerActive = () =>
    db.partnerOffer.findUniqueOrThrow({ where: { id: offer.id } }).then((found) => found.active);
  const activeOffers = statValue(page, PARTNERS.statsLabel, PARTNERS.stats.offers);

  await expect(status).toHaveText(offers.active);
  await row.getByRole("button", { name: label(offers.pauseLabel, offer.title) }).click();
  await expect(status).toHaveText(offers.paused);
  await expect(activeOffers).toHaveText("0");
  expect(await offerActive()).toBe(false);
  await row.getByRole("button", { name: label(offers.resumeLabel, offer.title) }).click();
  await expect(status).toHaveText(offers.active);
  await expect(activeOffers).toHaveText("1");
  expect(await offerActive()).toBe(true);

  const card = partnerCard(page, partner.name);
  const partnerActive = () =>
    db.partner.findUniqueOrThrow({ where: { id: partner.id } }).then((found) => found.active);
  await expect(partnerBadge(card)).toHaveText(PARTNERS.partner.active);
  await card.getByRole("button", { name: PARTNERS.partner.pause }).click();
  await expect(partnerBadge(card)).toHaveText(PARTNERS.partner.paused);
  expect(await partnerActive()).toBe(false);
  // إيقاف الشريك لا يوقف عرضه
  expect(await offerActive()).toBe(true);
  await card.getByRole("button", { name: PARTNERS.partner.resume }).click();
  await expect(partnerBadge(card)).toHaveText(PARTNERS.partner.active);
  expect(await partnerActive()).toBe(true);
});

test("رموز الخصم: نص ملصق ثم ملف، والعدّاد «المضاف من المجموع»، والمكرر لا يُضاف مرتين", async ({
  page,
}) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const partner = await seedPartner(db, club, owner);
  // عرضان بمخزون: المقصود ليس الأول في القائمة، فيثبت أن `?offer=` هو ما اختاره
  const offer = await seedOffer(db, partner, owner, { title: "خصم الوجبات", mode: "unique_code" });
  await seedOffer(db, partner, owner, { title: "خصم العصائر", mode: "unique_code" });
  await signIn(page, owner);
  await page.goto(PARTNER_PATHS.list);
  const addCodes = label(offers.addCodesLabel, offer.title);
  await offerRow(page, offer.title).getByRole("link", { name: addCodes }).click();
  await expect(page).toHaveURL(new RegExp(`\\?offer=${offer.id}$`));
  await expect(field(page, codes.offer)).toHaveValue(offer.id);

  await page.getByRole("button", { name: codes.submit }).click();
  await expect(formAlert(page)).toHaveText(ERRORS["partners.codes_out_of_range"]);

  // رأس العمود والقصير يُهملان، والحروف تُكبَّر، والمكرر في النص يُعدّ مرة
  await field(page, codes.text).fill("code\nMSR-001\nmsr-002\nMSR-002\nab\n");
  await page.getByRole("button", { name: codes.submit }).click();
  await expect(page).toHaveURL(/done=partner_codes_imported&added=2&total=2$/);
  await expectNotice(page, importedNotice(2, 2));
  expect(await poolOf(offer.id)).toEqual(FIRST_BATCH);
  await expect(cell(offerRow(page, offer.title), offers.columns.codes)).toHaveText("2");
  await expect(statValue(page, PARTNERS.statsLabel, PARTNERS.stats.codes)).toHaveText("2");

  await page.goto(`${PARTNER_PATHS.codes}?offer=${offer.id}`);
  await field(page, codes.file).setInputFiles({
    name: "codes.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("MSR-002,MSR-003\n"),
  });
  await field(page, codes.text).fill("MSR-004");
  await page.getByRole("button", { name: codes.submit }).click();
  await expectNotice(page, importedNotice(2, 3));
  expect(await poolOf(offer.id)).toEqual([...FIRST_BATCH, "MSR-003", "MSR-004"]);
  await expect(statValue(page, PARTNERS.statsLabel, PARTNERS.stats.codes)).toHaveText("4");
});
