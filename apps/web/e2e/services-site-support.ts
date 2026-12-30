import { randomUUID } from "node:crypto";
import {
  bookServiceSlot,
  confirmRehabLicence,
  createCustomerSession,
  createOrder,
  ensureVerifiedCustomer,
  recordClubMember,
  markOrderPaid,
  oldestClubId,
  type Db,
} from "@masar/db";
import {
  buyService,
  createPlan,
  createPromotion,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  createTestStaff,
  orderInput,
  servicePayment,
  testBuyer,
  TEST_OPEN_HOURS,
  unwrap,
  type PaidService,
  type TestProduct,
} from "@masar/db/test-support";
import type { ServiceOfferTerms, ServicePackage } from "@masar/domain";
import type { BrowserContext } from "@playwright/test";
import { legalPage, publishLegalPages, type LegalAuthor } from "../src/test/legal-publisher";
import { randomMobile } from "./payments-support";

/**
 * بيانات شراء الخدمات وحجزها على نادي الموقع العام: باقات ومدربون ومواعيد اختبار، والشروط منشورة ما دام
 * الاختبار يعمل. كل اسم وسعر قيمة اختبار، لا قيمة من الكتالوج.
 */
const DAY_MS = 86_400_000;
export const LIST_RIYALS = 700;
export const MEMBER_RIYALS = 400;
const HALALAS = 100;
const PLAN_PRICE = 30_000;

export const SWIM_NAME = { ar: "باقة سباحة تجريبية", en: "Test swim package" };
const NAMES = {
  swimming: SWIM_NAME,
  personal_training: { ar: "باقة تدريب تجريبية", en: "Test training package" },
  rehab: { ar: "باقة تأهيل تجريبية", en: "Test conditioning package" },
} as const;
type Category = keyof typeof NAMES;
const SLUGS = {
  swimming: "swimming",
  personal_training: "personal-training",
  rehab: "rehab",
} as const satisfies Record<Category, string>;

export interface ServicesClub {
  readonly author: LegalAuthor;
  readonly swim: TestProduct;
  readonly training: TestProduct;
  readonly rehab: TestProduct;
  readonly plan: TestProduct;
  readonly coaches: Readonly<Record<Category, string>>;
}

async function createPackage(
  db: Db,
  clubId: string,
  terms: ServiceOfferTerms,
): Promise<TestProduct> {
  const slug = `${SLUGS[terms.category]}-${randomUUID().slice(0, "xxxxxxxx".length)}`;
  const product = await createServiceProduct(db, clubId, LIST_RIYALS * HALALAS, terms, slug);
  const { ar: nameAr, en: nameEn } = NAMES[terms.category];
  await db.product.update({
    where: { id: product.productId },
    data: { nameAr, nameEn, summaryAr: "وصف تجريبي للباقة.", summaryEn: "Test summary." },
  });
  return product;
}

/** التدريب الشخصي بحصص مجانية (القرار 187)، والسباحة بلا مجاني. */
const PACKAGES: Readonly<Record<Category, ServicePackage>> = {
  swimming: { kind: "sessions", sessions: 6 },
  personal_training: { kind: "sessions", sessions: 8, freeSessions: 2 },
  rehab: { kind: "period", daysPerWeek: 3 },
};

const terms = (category: Category): ServiceOfferTerms => ({
  category,
  package: PACKAGES[category],
  validityDays: 14,
  sessionMinutes: 45,
  private: category === "rehab",
});

/** تأكيد ترخيص التأهيل باسم مالك الاختبار؛ يُسحب في آخر الاختبار. */
const licence = ({ clubId, staffId }: LegalAuthor, confirmed: boolean) => ({
  clubId,
  staffId,
  confirmed,
  now: new Date(),
});

/**
 * اختبارات اللوحة تعمل قبله على القاعدة نفسها وتترك في نادٍ من صنعها باقة معروضة ومدربًا بمواعيد مفتوحة،
 * والموقع لا يفرز خدماته بالنادي (قاعدة الإنتاج لنادٍ واحد)، فتظهر باقتها هنا. تُؤرشف الباقات ويُوقف
 * المدربون في كل النوادي؛ هذا آخر مشروع في السلسلة فلا اختبار يحتاجهم بعده.
 */
async function retireEarlierServices(db: Db): Promise<void> {
  await db.serviceCoach.updateMany({ where: { active: true }, data: { active: false } });
  await db.product.updateMany({
    where: { kind: "service", status: { not: "archived" } },
    data: { status: "archived" },
  });
}

/** باقة لكل فئة ومدربها، بلا مواعيد بعد، وسعر أعضاء للسباحة، والشروط وسياسة الاسترجاع منشورتان. */
export async function openServicesClub(db: Db): Promise<ServicesClub> {
  const clubId = (await oldestClubId(db)) ?? "";
  await retireEarlierServices(db);
  const author = { db, clubId, staffId: (await createTestStaff(db, clubId, { role: "owner" })).id };
  const [swim, training, rehab] = [
    await createPackage(db, clubId, terms("swimming")),
    await createPackage(db, clubId, terms("personal_training")),
    await createPackage(db, clubId, terms("rehab")),
  ];
  unwrap(await confirmRehabLicence(db, licence(author, true)));
  const coach = (category: Category) => createTestCoach(db, clubId, category, new Date());
  const coaches = {
    swimming: await coach("swimming"),
    personal_training: await coach("personal_training"),
    rehab: await coach("rehab"),
  };
  await createPromotion(db, clubId, {
    nameAr: "سعر الأعضاء",
    nameEn: "Member price",
    audience: "active_member",
    scope: "listed_products",
    discountKind: "fixed_amount",
    percentBps: null,
    amountMinor: (LIST_RIYALS - MEMBER_RIYALS) * HALALAS,
    finalPriceMinor: MEMBER_RIYALS * HALALAS,
    currency: "SAR",
    products: { create: [{ productId: swim.productId }] },
  });
  const plan = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 });
  await publishLegalPages(author, {
    "legal.terms": legalPage("نص اختبار لا قيمة قانونية له."),
    "legal.returns": legalPage("نص اختبار لا قيمة قانونية له."),
  });
  return { author, swim, training, rehab, plan, coaches };
}

export async function closeServicesClub(club: ServicesClub): Promise<void> {
  const { db } = club.author;
  await publishLegalPages(club.author, {
    "legal.terms": legalPage("", false),
    "legal.returns": legalPage("", false),
  });
  unwrap(await confirmRehabLicence(db, licence(club.author, false)));
  const products = [club.swim, club.training, club.rehab, club.plan];
  await db.product.updateMany({
    where: { id: { in: products.map((product) => product.productId) } },
    data: { status: "archived" },
  });
  await db.promotion.updateMany({
    where: { products: { some: { productId: club.swim.productId } } },
    data: { status: "archived" },
  });
  await db.serviceCoach.updateMany({
    where: { id: { in: Object.values(club.coaches) } },
    data: { active: false },
  });
}

const FOUR_PM_UTC = 13;
const SEATS = 6;
const SESSION_MINUTES = 45;
/** الرابعة عصرًا في الرياض بعد هذه الأيام، مزاحة بساعات: داخل ساعات المسبح والصالة في كل يوم. */
export function afternoon(days: number, extraHours = 0): Date {
  const day = new Date(Date.now() + days * DAY_MS).toISOString().slice(0, "YYYY-MM-DD".length);
  return new Date(`${day}T${String(FOUR_PM_UTC + extraHours)}:00:00Z`);
}

export function openSlot(
  club: ServicesClub,
  category: Category,
  startsAt: Date,
  capacity = SEATS,
): Promise<string> {
  return createTestSlot(club.author.db, {
    clubId: club.author.clubId,
    coachId: club.coaches[category],
    startsAt,
    minutes: SESSION_MINUTES,
    capacity,
    now: new Date(),
  });
}

export function buy(club: ServicesClub, product: TestProduct, daysAgo = 0): Promise<PaidService> {
  const paidAt = new Date(Date.now() - daysAgo * DAY_MS);
  return buyService(club.author.db, product, randomMobile(), paidAt);
}

/** مشترٍ آخر يأخذ مقعدًا في الموعد. */
export async function takeSeat(club: ServicesClub, slotId: string): Promise<void> {
  const { db, clubId } = club.author;
  const { entitlementId, customerId } = await buy(club, club.swim);
  unwrap(
    await bookServiceSlot(db, {
      clubId,
      entitlementId,
      slotId,
      by: { kind: "customer", customerId },
      facilityHours: TEST_OPEN_HOURS,
      now: new Date(),
    }),
  );
}

export async function orderPath(db: Db, orderId: string): Promise<string> {
  const { publicToken } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  return `/checkout/orders/${publicToken}`;
}

export interface Member {
  readonly customerId: string;
  readonly mobile: string;
}

/** عميل اشترى اشتراكًا من الموقع وهو ساري الآن. */
export async function newMember(club: ServicesClub): Promise<Member> {
  const { db } = club.author;
  const mobile = randomMobile();
  const now = new Date();
  const input = orderInput(club.plan.slug, club.plan.priceMinor, { buyer: testBuyer(mobile), now });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = servicePayment(club.plan.priceMinor);
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
  const { customerId } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  return { customerId, mobile };
}

/** مشترك من مقر النادي بلا أي طلب في الموقع، وجواب نادارو عنه حديث (القرار 219). */
export async function newClubMember(club: ServicesClub): Promise<string> {
  const { db, clubId } = club.author;
  const id = await ensureVerifiedCustomer(db, clubId, testBuyer(randomMobile()).mobile);
  await recordClubMember(
    db,
    id,
    { year: new Date().getFullYear() + 1, month: 6, day: 1 },
    new Date(),
  );
  return id;
}

/** جلسة كالتي ينشئها رمز الجوال الصحيح. الكوكي بلا `Secure` لأن الاختبار على http محلي. */
export async function signInCustomer(
  context: BrowserContext,
  club: ServicesClub,
  customerId: string,
  url: string,
): Promise<void> {
  const { db, clubId } = club.author;
  const { token } = await createCustomerSession(db, clubId, customerId);
  await context.addCookies([
    { name: "masar_customer_session", value: token, url, httpOnly: true, sameSite: "Lax" },
  ]);
}
