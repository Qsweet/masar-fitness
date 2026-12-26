import { PRICES_2027, type PriceImportData } from "../catalog-admin/price-import-data";
import type { Db } from "../client";
import { createPlan, createTestClub, type TestProduct } from "./commerce-fixtures";
import { createApprovedDigitalProgram, type ApprovedDigitalProgram } from "./digital-fixtures";
import { createTestStaff } from "./staff-fixtures";

/**
 * بيانات الاستيراد الحقيقية بمعرّفات تخص الاختبار: معرّف المنتج فريد في القاعدة كلها، وقاعدة الاختبار قد تحمل
 * كتالوج نادٍ تجريبي من ملفات أخرى (`six-months` مثلًا) لا يفرّغه `resetCommerceTables`.
 */
export const IMPORT_SLUG_PREFIX = "pi-";
const prefixed = <T extends { readonly slug: string }>(line: T): T => ({
  ...line,
  slug: `${IMPORT_SLUG_PREFIX}${line.slug}`,
});
export const TEST_PRICES: PriceImportData = {
  ...PRICES_2027,
  club: PRICES_2027.club.map(prefixed),
  digital: PRICES_2027.digital.map(prefixed),
};

/** كتالوج قبل استيراد الأسعار: 3 و6 و12 شهرًا (السنوية بشهرين مجانيين ونص يذكرهما) وبرنامج شهر. */
export const IMPORT_FREE_TEXT = "شهران مجانًا";
const PROGRAM_PRICE = 49_900;
const MONTH_DAYS = 30;

export interface PriceImportWorld {
  readonly clubId: string;
  readonly clubSlug: string;
  readonly staffId: string;
  readonly staffEmail: string;
  readonly quarter: TestProduct;
  readonly half: TestProduct;
  readonly year: TestProduct;
  readonly program: ApprovedDigitalProgram;
}

/** أيام العرض ثابتة بمحفّز؛ الاختبار يضبطها قبل أي بيع ليطابق البرنامج مدة من القائمة أو يخالفها. */
export async function setOfferDays(db: Db, days: number): Promise<void> {
  await db.$executeRaw`ALTER TABLE digital_offers DISABLE TRIGGER digital_offer_integrity`;
  await db.$executeRaw`UPDATE digital_offers SET access_days = ${days}`;
  await db.$executeRaw`ALTER TABLE digital_offers ENABLE TRIGGER digital_offer_integrity`;
}

export async function seedPriceImportWorld(db: Db): Promise<PriceImportWorld> {
  const clubId = await createTestClub(db);
  const club = await db.club.findUniqueOrThrow({ where: { id: clubId } });
  const staff = await createTestStaff(db, clubId, { role: "owner" });
  const { email } = await db.staffUser.findUniqueOrThrow({ where: { id: staff.id } });
  const quarter = await createPlan(db, clubId, { priceMinor: 154_900, durationMonths: 3 });
  const half = await createPlan(db, clubId, { priceMinor: 224_900, durationMonths: 6 });
  const year = await createPlan(db, clubId, {
    priceMinor: 424_900,
    durationMonths: 12,
    bonusMonths: 2,
    benefits: [IMPORT_FREE_TEXT],
  });
  const program = await createApprovedDigitalProgram(db, clubId, PROGRAM_PRICE, { sessions: [] });
  await setOfferDays(db, MONTH_DAYS);
  return {
    clubId,
    clubSlug: club.slug,
    staffId: staff.id,
    staffEmail: email,
    quarter,
    half,
    year,
    program,
  };
}
