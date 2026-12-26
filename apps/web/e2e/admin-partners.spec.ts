import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { expectNotice, field } from "./admin-catalog-support";
import { expectNotFound, statValue } from "./admin-pages-support";
import {
  offerRow,
  PARTNER_PATHS,
  partnerCard,
  PARTNERS,
  partnersOf,
  partnerValues,
  seedOffer,
  seedPartner,
  submitPartner,
  type PartnerFormValues,
} from "./admin-partners-support";
import { formAlert, newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * «شركاء المتجر» في اللوحة (`server/admin/actions/partners.ts`): إنشاء شريك من النموذج حتى ظهوره في
 * القائمة، ورفض كل حقل بسببه من القاموس دون كتابة، وتكرار الاسم في الرابط، وما يراه كل دور. العروض
 * والرموز في `admin-partneroffers.spec.ts`.
 */
const ERRORS = TEXT.errors;
const text = PARTNERS.newPartner;
const COMMISSION_BPS = 1250;
const NOT_FOUND = 404;
const EXPORT_ACTION = "partners.exported_csv";

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("إنشاء شريك: من الحالة الفارغة إلى بطاقته في القائمة بتنبيه النجاح", async ({ page }) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const values = partnerValues();
  await signIn(page, owner);

  await page.goto(PARTNER_PATHS.list);
  await expect(page.getByText(PARTNERS.empty.title)).toBeVisible();
  await page.getByRole("link", { name: PARTNERS.add }).click();
  await expect(page).toHaveURL(new RegExp(`${PARTNER_PATHS.create}$`));
  await submitPartner(page, values);

  await expect(page).toHaveURL(/\/admin\/partners\?done=partner_created$/);
  await expectNotice(page, TEXT.notices.partner_created);
  const card = partnerCard(page, values.name);
  for (const part of [
    PARTNERS.categories.coffee,
    values.city,
    PARTNERS.partner.pinStates.strong,
    PARTNERS.partner.commission.replace("{percent}", values.commission),
  ]) {
    await expect(card).toContainText(part);
  }
  await expect(card).toContainText(PARTNERS.partner.noOffers);
  await expect(statValue(page, PARTNERS.statsLabel, PARTNERS.stats.partners)).toHaveText("1");

  const rows = await partnersOf(db, club);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    slug: values.slug,
    nameAr: values.name,
    category: "coffee",
    cityAr: values.city,
    websiteUrl: values.website,
    commissionBps: COMMISSION_BPS,
    active: true,
  });
  // رمز البوابة يُخزَّن بصمة كلمة مرور مملّحة لا نصًا، ولا بصمة قديمة بلا تمليح
  expect(rows[0]?.portalPinHash).toEqual(expect.any(String));
  expect(rows[0]?.portalPinHash).not.toContain(values.pin);
  expect(rows[0]?.portalPinDigest).toBeNull();
  const audit = await db.auditLog.findMany({ where: { entityId: rows[0]?.id ?? "" } });
  expect(audit.map((row) => [row.action, row.actor])).toEqual([
    ["partner.created", `staff:${owner.id}`],
  ]);
});

test("شريك بلا رمز بوابة ولا عمولة ولا موقع: يُحفظ، وبطاقته تقول «بلا رمز بوابة»", async ({
  page,
}) => {
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { role: "manager", withTotp: true }));
  const values = partnerValues({ website: "", pin: "", commission: "" });
  await page.goto(PARTNER_PATHS.create);
  await submitPartner(page, values);
  await expectNotice(page, TEXT.notices.partner_created);
  await expect(partnerCard(page, values.name)).toContainText(PARTNERS.partner.pinStates.none);
  expect((await partnersOf(db, club))[0]).toMatchObject({
    websiteUrl: null,
    portalPinDigest: null,
    portalPinHash: null,
    commissionBps: 0,
  });
});

const REJECTED: readonly {
  readonly name: string;
  readonly change: Partial<PartnerFormValues>;
  readonly error: keyof typeof ERRORS;
}[] = [
  { name: "اسم من حرف واحد", change: { name: "و" }, error: "partners.invalid_partner" },
  { name: "مدينة من حرف واحد", change: { city: "ب" }, error: "partners.invalid_partner" },
  { name: "عمولة فوق 100", change: { commission: "150" }, error: "partners.invalid_commission" },
  {
    name: "موقع ليس https",
    change: { website: "http://bowl.example/menu" },
    error: "partners.invalid_website",
  },
];

for (const rejected of REJECTED) {
  test(`الخادم يرفض ${rejected.name} بسببه من القاموس ولا يكتب شريكًا`, async ({ page }) => {
    const club = await newClub(db);
    await signIn(page, await newStaff(db, club, { withTotp: true }));
    const values = partnerValues(rejected.change);
    await page.goto(PARTNER_PATHS.create);
    await submitPartner(page, values);
    await expect(formAlert(page)).toHaveText(ERRORS[rejected.error]);
    await expect(page).toHaveURL(new RegExp(`${PARTNER_PATHS.create}$`));
    // الرفض يُبقي ما كتبه الموظف
    await expect(field(page, text.slug)).toHaveValue(values.slug);
    await expect(field(page, text.name)).toHaveValue(values.name);
    expect(await partnersOf(db, club)).toEqual([]);
  });
}

test("اسم في الرابط بغير شكله يوقفه المتصفح قبل الإرسال، ولا يُكتب شيء", async ({ page }) => {
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await page.goto(PARTNER_PATHS.create);
  await submitPartner(page, partnerValues({ slug: "Healthy Bowl" }));
  const slug = field(page, text.slug);
  expect(await slug.evaluate((input: HTMLInputElement) => input.validity.patternMismatch)).toBe(
    true,
  );
  await expect(page).toHaveURL(new RegExp(`${PARTNER_PATHS.create}$`));
  await expect(formAlert(page)).toHaveCount(0);
  expect(await partnersOf(db, club)).toEqual([]);
});

test("الاسم في الرابط المستعمل لشريك آخر في النادي يُرفض، ولا يُنشأ ثانٍ", async ({ page }) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const existing = await seedPartner(db, club, owner, "الشريك الأول");
  await signIn(page, owner);
  await page.goto(PARTNER_PATHS.create);
  await submitPartner(page, partnerValues({ name: "الشريك الثاني", slug: existing.slug }));
  await expect(formAlert(page)).toHaveText(ERRORS["partners.slug_taken"]);
  expect((await partnersOf(db, club)).map((row) => row.nameAr)).toEqual(["الشريك الأول"]);
});

test("دور المبيعات يقرأ القائمة بلا أفعال كتابة، وصفحات الكتابة 404", async ({ page }) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club);
  const partner = await seedPartner(db, club, owner);
  const offer = await seedOffer(db, partner, owner, { title: "خصم الوجبات", mode: "unique_code" });
  await signIn(page, await newStaff(db, club, { role: "sales", withTotp: true }));

  await page.goto(PARTNER_PATHS.list);
  await expect(partnerCard(page, partner.name)).toBeVisible();
  await expect(offerRow(page, offer.title)).toContainText(PARTNERS.modes.unique_code);
  await expect(page.getByRole("link", { name: PARTNERS.add })).toHaveCount(0);
  await expect(page.getByRole("link", { name: PARTNERS.partner.addOffer })).toHaveCount(0);
  await expect(page.getByRole("link", { name: PARTNERS.offers.addCodes })).toHaveCount(0);
  // لا زر إيقاف أو تفعيل لشريك ولا لعرض، ولا نموذج في الصفحة
  await expect(page.locator("main form")).toHaveCount(0);
  await expect(page.locator("main button")).toHaveCount(0);

  for (const path of [PARTNER_PATHS.create, PARTNER_PATHS.offerCreate, PARTNER_PATHS.codes]) {
    await expectNotFound(page, path);
  }
});

test("المحرر لا يفتح شيئًا من شركاء المتجر: كل مسار 404", async ({ page }) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club);
  const partner = await seedPartner(db, club, owner);
  await signIn(page, await newStaff(db, club, { role: "editor", withTotp: true }));
  const { export: exportPath, ...pages } = PARTNER_PATHS;
  for (const path of Object.values(pages)) {
    await expectNotFound(page, path);
    await expect(page.locator("body")).not.toContainText(partner.name);
  }
  // ملف التسوية معالج مسار لا صفحة: 404 بلا محتوى، ولا يُكتب تصدير في السجل
  const exported = await page.request.get(exportPath);
  expect(exported.status()).toBe(NOT_FOUND);
  expect(await exported.text()).not.toContain(partner.name);
  expect(await db.auditLog.count({ where: { clubId: club.id, action: EXPORT_ACTION } })).toBe(0);
});
