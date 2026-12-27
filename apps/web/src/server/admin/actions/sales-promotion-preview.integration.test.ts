import { randomUUID } from "node:crypto";
import {
  createDb,
  createPromotion,
  getPromotionDetail,
  quoteCart,
  setPromotionStatus,
  staffActor,
  type Db,
} from "@masar/db";
import {
  createPlan,
  createTestClub,
  createTestStaff,
  promotionDraft,
  testDatabaseUrl,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { hasPermission, money, type Permission, type StaffRole } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { moneyText } from "@/i18n/format";

/**
 * معاينة «ماذا سيدفع العميل» على قاعدة حقيقية: أرقامها هي أرقام عرض سعر الشراء (`quoteCart`) بعد
 * حفظ العرض نفسه وتفعيله، ولا تكتب شيئًا.
 */
const PRICE = 64_900;
const FORBIDDEN = "forbidden";
let db: Db;
let staff: { id: string; clubId: string; role: StaffRole };
let plan: TestProduct;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/admin/guard", () => ({
  requireStaff: (permission: Permission) =>
    hasPermission(staff.role, permission)
      ? Promise.resolve({ staff })
      : Promise.reject(new Error(FORBIDDEN)),
}));

const { previewPromotionAction } = await import("./sales-promotion-preview");

const riyals = (minor: number) => moneyText(money(minor, "SAR"), "ar");

function values(change: Record<string, string> = {}): Record<string, string> {
  return {
    promotionId: randomUUID(),
    type: "automatic",
    code: "",
    nameAr: "",
    nameEn: "",
    discountKind: "fixed_amount",
    percent: "",
    amount: "",
    finalPrice: "",
    scope: "listed_products",
    productIds: plan.productId,
    startsAt: "2026-01-01T00:00",
    endsAt: "",
    audience: "anyone",
    ...change,
  };
}

async function preview(form: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(form)) {
    data.append(name, value);
  }
  const view = await previewPromotionAction(data);
  if (view === null) {
    throw new Error("طلب معاينة مرفوض");
  }
  return view;
}

/** يحفظ قيم النموذج نفسها ويفعّلها. */
async function activate(form: Record<string, string>): Promise<void> {
  const promotionId = form.promotionId ?? "";
  const draft = promotionDraft({
    ...form,
    nameAr: form.nameAr === "" ? "عرض الاختبار" : (form.nameAr ?? ""),
    nameEn: "Test offer",
    productIds: [form.productIds ?? ""],
    maxRedemptions: "",
    maxPerCustomer: "",
    stackable: form.stackable === "on",
  });
  const actor = staffActor(staff.id);
  const now = new Date();
  const { clubId } = staff;
  unwrap(await createPromotion(db, { promotionId, clubId, draft, actor, now }));
  const detail = await getPromotionDetail(db, clubId, promotionId, now);
  const lockToken = detail?.lockToken ?? "";
  unwrap(
    await setPromotionStatus(db, {
      promotionId,
      clubId,
      lockToken,
      action: "activate",
      actor,
      now,
    }),
  );
}

async function checkoutTotal(coupon: string | null = null): Promise<number> {
  const couponCode = coupon === null ? null : (promotionDraft({ code: coupon }).code ?? null);
  const quoted = await quoteCart(
    db,
    { planSlug: plan.slug, addonSlugs: [], couponCode },
    new Date(),
  );
  return unwrap(quoted).total.amountMinor;
}

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

afterAll(async () => {
  await db.$disconnect();
});

beforeEach(async () => {
  const clubId = await createTestClub(db);
  const owner = await createTestStaff(db, clubId, { role: "owner" });
  staff = { id: owner.id, clubId, role: "owner" };
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
});

describe("المعاينة تساوي عرض السعر عند الشراء", () => {
  it.each([
    ["مبلغ ثابت", { discountKind: "fixed_amount", amount: "399" }, 25_000],
    ["نسبة", { discountKind: "percentage", percent: "12.5" }, 56_787],
    ["سعر العرض النهائي", { discountKind: "final_price", finalPrice: "399" }, 39_900],
  ])("%s: لا تكتب شيئًا، ورقمها هو رقم السلة بعد التفعيل", async (_name, change, expected) => {
    const form = values(change);
    const view = await preview(form);
    expect(await db.promotion.count({ where: { clubId: staff.clubId } })).toBe(0);
    expect(view.lines).toHaveLength(1);
    expect(view.lines[0]?.text).toContain(
      `العميل سيدفع ${riyals(expected)} بدل ${riyals(PRICE)} (خصم ${riyals(PRICE - expected)})`,
    );
    await activate(form);
    expect(await checkoutTotal()).toBe(expected);
    // تعديل المحفوظ: لا ينافس نفسه
    expect((await preview(form)).lines[0]?.text).toContain(riyals(expected));
  });

  it("خصم يتجاوز النصف يُنبَّه عليه ولا يُمنع", async () => {
    const view = await preview(values({ amount: "399" }));
    expect(view.lines[0]?.warning).toContain("61%");
  });

  it("عرض تلقائي أكبر يغلب العرض الجديد، والرقم المعلن هو رقم السلة", async () => {
    await activate(values({ nameAr: "عرض العيد", discountKind: "percentage", percent: "40" }));
    const total = await checkoutTotal();
    const form = values({ amount: "100" });
    const view = await preview(form);
    expect(view.lines[0]?.text).toContain("«عرض العيد» يُقدَّم عليه");
    expect(view.lines[0]?.text).toContain(`العميل سيدفع ${riyals(total)}`);
    await activate(form);
    expect(await checkoutTotal()).toBe(total);
  });

  it("الكوبون: عند استعماله، ويغلبه التلقائي الأكبر، أو يُجمع معه", async () => {
    const code = "PREV20";
    const coupon = values({ type: "coupon", code, discountKind: "percentage", percent: "20" });
    expect((await preview(coupon)).lines[0]?.text).toContain("عند استعمال الكوبون، ");
    await activate(values({ nameAr: "عرض تلقائي", amount: "200", stackable: "on" }));
    const beaten = await preview(coupon);
    expect(beaten.lines[0]?.text).toContain("يُقدَّم على الكوبون");
    expect(beaten.lines[0]?.text).toContain(riyals(PRICE - 20_000));
    const stacked = { ...coupon, stackable: "on" };
    const view = await preview(stacked);
    await activate(stacked);
    const total = await checkoutTotal(code);
    expect(view.lines[0]?.text).toContain(`العميل سيدفع ${riyals(total)}`);
    expect(view.lines[0]?.text).toContain("مجموعًا مع العرض التلقائي");
  });

  it("سعر نهائي لا ينزل عن الأساس، وخصم يصفّر السعر، وبداية مجدولة", async () => {
    const high = await preview(values({ discountKind: "final_price", finalPrice: "649" }));
    expect(high.lines[0]?.text).toContain("لن يحصل أي خصم");
    const free = await preview(values({ amount: "649" }));
    expect(free.lines[0]?.text).toContain("صفر");
    expect(free.lines[0]?.warning).toContain("مجانيًا");
    const coupon = { type: "coupon", discountKind: "percentage", percent: "100" };
    expect((await preview(values(coupon))).lines[0]?.warning).toContain("لا يُباع بصفر");
    const later = await preview(values({ amount: "50", startsAt: "2099-01-01T00:00" }));
    expect(later.lines[0]?.text).toContain("من ");
    expect(later.lines[0]?.text).toContain(riyals(PRICE - 5_000));
  });

  it("قيمة فارغة تدعو لكتابتها، وكل المنتجات تُختصر، وبلا صلاحية لا قراءة", async () => {
    expect((await preview(values())).message).toContain("أدخل قيمة الخصم");
    for (let index = 0; index < 7; index += 1) {
      await createPlan(db, staff.clubId, { priceMinor: PRICE, durationMonths: 3 });
    }
    const all = await preview(values({ scope: "all_products", amount: "50" }));
    expect(all.lines).toHaveLength(6);
    expect(all.more).toContain("2");
    staff = { ...staff, role: "sales" };
    await expect(preview(values({ amount: "50" }))).rejects.toThrow(FORBIDDEN);
  });
});
