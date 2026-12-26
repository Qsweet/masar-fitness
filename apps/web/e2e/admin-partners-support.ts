import { randomUUID } from "node:crypto";
import { createAdminPartner, createAdminPartnerOffer, type Db } from "@masar/db";
import type { TestStaff } from "@masar/db/test-support";
import type { Locator, Page } from "@playwright/test";
import { field } from "./admin-catalog-support";
import { TEXT, type Club } from "./admin-support";

/**
 * عدّة «شركاء المتجر» في اللوحة: شريك وعرض يُزرعان بدوال الكتابة نفسها التي يستعملها الإجراء (لتجهيز
 * ما لا يختبر الإنشاء)، ومحدِّدات بطاقة الشريك وصف العرض، وتعبئة نموذج الشريك.
 */
export const PARTNERS = TEXT.partners;
export const PARTNER_PATHS = {
  list: "/admin/partners",
  create: "/admin/partners/new",
  offerCreate: "/admin/partners/offers/new",
  codes: "/admin/partners/codes",
  export: "/admin/partners/export",
} as const;
const SLUG_SUFFIX_LENGTH = 8;

/** اسم في الرابط فريد لكل اختبار (القيد لكل نادٍ، والنادي جديد، والتفرد يسهّل قراءة القاعدة). */
export function uniqueSlug(prefix = "bowl"): string {
  return `${prefix}-${randomUUID().slice(0, SLUG_SUFFIX_LENGTH)}`;
}

export interface SeededPartner {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export async function seedPartner(
  db: Db,
  club: Club,
  staff: TestStaff,
  name = "وعاء صحي",
): Promise<SeededPartner> {
  const created = await createAdminPartner(db, {
    clubId: club.id,
    actorStaffId: staff.id,
    slug: uniqueSlug(),
    nameAr: name,
    nameEn: name,
    category: "meals",
    cityAr: "بريدة",
    cityEn: "بريدة",
    websiteUrl: null,
    commissionBps: 0,
    portalPin: null,
  });
  return { ...created, name };
}

export interface SeededOffer {
  readonly id: string;
  readonly title: string;
}

/** عرض نشط تحت شريك؛ الطريقة تحدد هل له مخزون رموز. */
export async function seedOffer(
  db: Db,
  partner: SeededPartner,
  staff: TestStaff,
  seed: { readonly title: string; readonly mode: "unique_code" | "qr_voucher" },
): Promise<SeededOffer> {
  const created = await createAdminPartnerOffer(db, {
    clubId: staff.clubId,
    actorStaffId: staff.id,
    partnerId: partner.id,
    titleAr: seed.title,
    titleEn: seed.title,
    subtitleAr: seed.title,
    subtitleEn: seed.title,
    benefitKind: "percentage_discount",
    benefitLabelAr: "خصم 25%",
    benefitLabelEn: "خصم 25%",
    redemptionMode: seed.mode,
    sharedCode: null,
    eligibilityTier: "any_active_member",
    quotaPeriod: "monthly",
  });
  if (created === null) {
    throw new Error("seedOffer: الشريك ليس من هذا النادي");
  }
  return { id: created.id, title: seed.title };
}

/** بطاقة شريك باسمه. */
export function partnerCard(page: Page, name: string): Locator {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { level: 2, name, exact: true }) });
}

/** شارة حال الشريك بجانب اسمه (شارات العروض بالنص نفسه في جدول البطاقة). */
export function partnerBadge(card: Locator): Locator {
  return card.locator("h2 ~ span");
}

/** صف عرض بعنوانه (يبقى `tr` حين يصير الصف بطاقة على الهاتف). */
export function offerRow(page: Page, title: string): Locator {
  return page.locator("tbody tr").filter({ hasText: title });
}

/** خلية صف بتسمية عمودها. */
export function cell(row: Locator, column: string): Locator {
  return row.locator(`td[data-label="${column}"]`);
}

export interface PartnerFormValues {
  readonly name: string;
  readonly slug: string;
  readonly city: string;
  readonly website: string;
  readonly pin: string;
  readonly commission: string;
}

export function partnerValues(change: Partial<PartnerFormValues> = {}): PartnerFormValues {
  return {
    name: "وعاء صحي",
    slug: uniqueSlug(),
    city: "بريدة",
    website: "https://bowl.example/menu",
    // يوافق قاعدة الرمز الجديد: 8 خانات على الأقل بلا تكرار ولا تتابع
    pin: "48291375",
    commission: "12.5",
    ...change,
  };
}

/** يملأ نموذج «شريك جديد» بتسميات القاموس ويرسله. التصنيف «مقاهٍ مختصة» لا الخيار الأول. */
export async function submitPartner(page: Page, values: PartnerFormValues): Promise<void> {
  const text = PARTNERS.newPartner;
  await field(page, text.name).fill(values.name);
  await field(page, text.slug).fill(values.slug);
  await field(page, text.category).selectOption({ label: PARTNERS.categories.coffee });
  await field(page, text.city).fill(values.city);
  await field(page, text.website).fill(values.website);
  await field(page, text.pin).fill(values.pin);
  await field(page, text.commission).fill(values.commission);
  await page.getByRole("button", { name: text.submit }).click();
}

export function partnersOf(db: Db, club: Club) {
  return db.partner.findMany({ where: { clubId: club.id }, include: { offers: true } });
}
