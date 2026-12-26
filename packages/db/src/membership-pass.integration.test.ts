import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  activateScheduledMemberships,
  createDb,
  createOrder,
  listMembershipPasses,
  listMembershipPlans,
  loadMembershipStandings,
  markOrderPaid,
  type Db,
} from "./index";
import { readCrmPayload } from "./crm/payload";
import {
  createPass,
  createPlan,
  createTestClub,
  insertRawOrder,
  type TestProduct,
} from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  orderInput,
  testBuyer,
  testPhone,
  testDatabaseUrl,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";

/** تذكرة اليوم والأسبوع (القرار 174). الأوقات بتوقيت الرياض: 21:00Z بداية اليوم التالي. */
const DAY_PRICE = 11_500;
const WEEK_PRICE = 22_700;
const YEAR_PRICE = 399_900;
const PAID = new Date("2026-06-15T09:00:00Z");
const LATER = new Date("2026-06-20T09:00:00Z");

let db: Db;
let clubId: string;
let day: TestProduct;
let week: TestProduct;
let year: TestProduct;
let month: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  day = await createPass(db, clubId, { priceMinor: DAY_PRICE, durationDays: 1 });
  week = await createPass(db, clubId, { priceMinor: WEEK_PRICE, durationDays: 7 });
  year = await createPlan(db, clubId, { priceMinor: YEAR_PRICE, durationMonths: 12 });
  month = await createPlan(db, clubId, { priceMinor: 43_000, durationMonths: 1 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE audit_logs, memberships, payment_incidents, order_discounts, order_items, orders,
      customers CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function input(product: TestProduct, now: Date, phone = 1, verifiedCustomerId?: string) {
  return orderInput(product.slug, product.priceMinor, {
    now,
    buyer: testBuyer(testPhone(phone)),
    ...(verifiedCustomerId === undefined ? {} : { verifiedCustomerId }),
  });
}

async function order(product: TestProduct, now: Date, phone = 1): Promise<string> {
  return unwrap(await createOrder(db, input(product, now, phone))).orderId;
}

async function pay(orderId: string, product: TestProduct, now: Date, client = db): Promise<string> {
  const payment = {
    provider: "test_pay",
    providerPaymentId: randomUUID(),
    amountMinor: product.priceMinor,
    currency: "SAR",
  };
  const paid = unwrap(await markOrderPaid(client, { orderId, payment, actor: "provider", now }));
  return paid.membershipId ?? "";
}

const buy = async (product: TestProduct, now: Date, phone = 1) =>
  pay(await order(product, now, phone), product, now);

async function stored(id: string) {
  const rows = await db.$queryRaw<{ row: string }[]>`
    SELECT concat_ws(' ', status, paid_months, paid_days, starts_on, ends_on, carried_days, closed_on)
      AS row FROM memberships WHERE id = ${id}::uuid`;
  return rows[0]?.row;
}

async function customerId(phone = 1): Promise<string> {
  const row = await db.customer.findFirstOrThrow({ where: { phoneE164: testPhone(phone) } });
  return row.id;
}

describe("تفعيل التذكرة", () => {
  it.each([
    ["يوم: يبدأ اليوم وحدّه غير المشمول الغد", () => day, PAID, "2026-06-15 2026-06-16"],
    ["أسبوع", () => week, PAID, "2026-06-15 2026-06-22"],
    [
      "حدّ يوم الرياض: 21:00Z هو اليوم التالي",
      () => day,
      new Date("2026-06-15T21:00:00Z"),
      "2026-06-16 2026-06-17",
    ],
    [
      "آخر لحظة من يوم الرياض",
      () => day,
      new Date("2026-06-15T20:59:59.999Z"),
      "2026-06-15 2026-06-16",
    ],
    ["أسبوع يعبر آخر الشهر", () => week, new Date("2026-06-28T09:00:00Z"), "2026-06-28 2026-07-05"],
  ])("%s", async (_label, product, now, period) => {
    const item = product();
    const id = await buy(item, now);
    const days = item === day ? 1 : 7;
    expect(await stored(id)).toBe(`active 0 ${String(days)} ${period} 0`);
  });

  it("سطر الطلب يختم الأيام بلا أشهر، والقاعدة ترفض ما يخالف النسخة أو بلا مدة أو بمدتين", async () => {
    const orderId = await order(week, PAID);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId } });
    expect([item.durationMonths, item.durationDays, item.bonusMonths]).toEqual([null, 7, 0]);
    const set = (sql: string) =>
      db.$executeRawUnsafe(`UPDATE order_items SET ${sql} WHERE id = '${item.id}'::uuid`);
    await expect(set("duration_days = 8")).rejects.toThrow();
    await expect(set("duration_days = NULL")).rejects.toThrow();
    await expect(set("duration_months = 1")).rejects.toThrow();
  });
});

describe("التذكرة لا تمس اشتراكًا حيًّا", () => {
  it("عضو أثبت جواله: يُرفض الطلب تحت القفل ولا يُكتب شيء", async () => {
    const annual = await buy(year, PAID);
    const before = await stored(annual);
    const member = await customerId();
    const refused = await createOrder(db, input(day, LATER, 1, member));
    expect(refused).toMatchObject({ ok: false, error: { reason: "pass.live_membership" } });
    expect(await db.order.count()).toBe(1);
    expect(await stored(annual)).toBe(before);
  });

  it("الجوال المكتوب وحده لا يكشف شيئًا: طلب العضو وغير العضو يُنشآن بالنتيجة نفسها", async () => {
    await buy(year, PAID);
    const member = await createOrder(db, input(day, LATER, 1));
    const stranger = await createOrder(db, input(day, LATER, 2));
    expect([member.ok, stranger.ok]).toEqual([true, true]);
    const other = await customerId(2);
    expect((await createOrder(db, input(week, LATER, 1, other))).ok).toBe(true);
  });

  it("غير العضو بجلسته يشتري، ومن انتهى اشتراكه كذلك", async () => {
    await buy(month, PAID);
    const id = await customerId();
    const afterEnd = new Date("2026-07-15T09:00:00Z");
    expect((await createOrder(db, input(day, afterEnd, 1, id))).ok).toBe(true);
    const lastDay = new Date("2026-07-14T09:00:00Z");
    expect(await createOrder(db, input(week, lastDay, 1, id))).toMatchObject({
      ok: false,
      error: { reason: "pass.live_membership" },
    });
  });

  it("دُفعت تذكرة لصاحب سنوي ساري: السنوي كما هو، والتذكرة مجدولة تبدأ بعده كاملة", async () => {
    const annual = await buy(year, PAID);
    const before = await stored(annual);
    const pass = await buy(week, LATER);
    expect(await stored(annual)).toBe(before);
    expect(await stored(pass)).toBe("scheduled 0 7 0");
    const audit = await db.auditLog.findFirstOrThrow({
      where: { entityId: pass, action: "membership_created" },
    });
    expect(audit.data).toMatchObject({ reason: "pass_waits_for_membership" });
    expect(await db.auditLog.count({ where: { action: "membership_closed_by_renewal" } })).toBe(0);

    // العامل لا يفعّلها والسنوي ساري، ويفعّلها يوم انتهائه بأيامها كاملة
    await activateScheduledMemberships(db, { now: new Date("2027-01-10T09:00:00Z") });
    expect(await stored(pass)).toBe("scheduled 0 7 0");
    await activateScheduledMemberships(db, { now: new Date("2027-06-15T09:00:00Z") });
    expect(await stored(pass)).toBe("active 0 7 2027-06-15 2027-06-22 0");
    expect(await stored(annual)).toBe(before);
  });

  it("تذكرة ثانية وتذكرة سارية: الثانية تنتظر، والأولى لا تُغلق", async () => {
    const first = await buy(week, PAID);
    const second = await buy(day, LATER);
    expect(await stored(first)).toBe("active 0 7 2026-06-15 2026-06-22 0");
    expect(await stored(second)).toBe("scheduled 0 1 0");
  });

  it("دفعتان متزامنتان (سنوي وتذكرة): السنوي ساري بمدته كاملة أيًّا كان الترتيب", async () => {
    const orders = [
      [await order(year, PAID), year],
      [await order(day, PAID), day],
    ] as const;
    const clients = createDbClients(2);
    try {
      await Promise.all(
        clients.map((client, index) => {
          const [orderId, product] = orders[index] ?? orders[0];
          return pay(orderId, product, PAID, client);
        }),
      );
    } finally {
      await disconnectAll(clients);
    }
    const rows = await db.membership.findMany({ orderBy: { paidMonths: "desc" } });
    const [annual, pass] = rows;
    expect(annual).toMatchObject({ status: "active", paidMonths: 12, closedOn: null });
    // التذكرة سبقت فأغلقها السنوي وحمل يومها (القرار 143)، أو تأخرت فبقيت مجدولة: لا ثالث
    expect(["expired", "scheduled"]).toContain(pass?.status);
    const carried = pass?.status === "expired" ? 1 : 0;
    expect(annual?.carriedDays).toBe(carried);
    expect(annual?.endsOn?.toISOString().slice(0, 10)).toBe(`2027-06-${String(15 + carried)}`);
  });
});

describe("باقات الأشهر والتجديد كما كانت", () => {
  it("باقة بعد تذكرة سارية: تُغلق التذكرة وتُحمل أيامها الباقية (القرار 143)", async () => {
    const pass = await buy(week, PAID);
    const renewal = await buy(month, new Date("2026-06-18T09:00:00Z"));
    expect(await stored(pass)).toBe("expired 0 7 2026-06-15 2026-06-22 0 2026-06-18");
    expect(await stored(renewal)).toBe("active 1 0 2026-06-18 2026-07-22 4");
  });

  it("تجديد شهر بعد شهر: الأيام المرحَّلة وآخر الشهر كما قبل التذاكر", async () => {
    const first = await buy(month, new Date("2026-01-31T09:00:00Z"));
    expect(await stored(first)).toBe("active 1 0 2026-01-31 2026-02-28 0");
    const renewal = await buy(month, new Date("2026-02-18T09:00:00Z"));
    expect(await stored(first)).toBe("expired 1 0 2026-01-31 2026-02-28 0 2026-02-18");
    expect(await stored(renewal)).toBe("active 1 0 2026-02-18 2026-03-28 10");
  });

  it("صورة قديمة لا تعرف الأعمدة الجديدة: سطر واشتراك بالأشهر يُكتبان كما كانا", async () => {
    const raw = await insertRawOrder(db, { clubId, lines: [{ product: month }] });
    const item = await db.orderItem.findUniqueOrThrow({ where: { id: raw.itemIds[0] ?? "" } });
    expect([item.durationMonths, item.durationDays]).toEqual([1, null]);
    const id = await pay(raw.orderId, month, PAID);
    expect(await stored(id)).toBe("active 1 0 2026-06-15 2026-07-15 0");
  });
});

describe("قيود القاعدة", () => {
  const version = (months: number | null, days: number | null, bonus = 0) =>
    db.$executeRaw`
      INSERT INTO product_versions (id, product_id, price_minor, duration_months, duration_days,
        bonus_months, valid_from, valid_until)
      VALUES (${randomUUID()}::uuid, ${day.productId}::uuid, 100, ${months}::integer, ${days}::integer,
        ${bonus}, '2020-01-01', '2020-01-02')`;

  it.each([
    ["أشهر وأيام معًا", 1, 7, 0, "product_versions_duration_single_unit"],
    ["أيام صفر", null, 0, 0, "product_versions_duration_days_positive"],
    ["أيام سالبة", null, -1, 0, "product_versions_duration_days_positive"],
    ["أيام مع أشهر مجانية", null, 7, 1, "product_versions_duration_days_no_bonus"],
  ])("نسخة مرفوضة: %s", async (_label, months, days, bonus, constraint) => {
    await expect(version(months, days, bonus)).rejects.toThrow(constraint);
  });

  it("أيام النسخة لا تتغير بعد إنشائها", async () => {
    await expect(
      db.$executeRaw`UPDATE product_versions SET duration_days = 2 WHERE id = ${day.versionId}::uuid`,
    ).rejects.toThrow("product_version_terms_immutable");
  });

  it("الاشتراك: أيامه لا تتغير، ومدته المكتوبة تطابق أيامه بالضبط", async () => {
    const active = await buy(week, PAID);
    const update = (id: string, set: string) =>
      db.$executeRawUnsafe(`UPDATE memberships SET ${set} WHERE id = '${id}'::uuid`);
    await expect(update(active, "paid_days = 8")).rejects.toThrow("membership_terms_immutable");
    await expect(update(active, "ends_on = ends_on + 1")).rejects.toThrow(
      "membership_terms_immutable",
    );
    // مجدولة خلف الساري: كتابة تفعيلها بمدة تخالف أيامها مرفوضة، وبمدتها مقبولة
    const queued = await buy(day, LATER);
    const activate = (ends: string) =>
      update(queued, `status = 'active', starts_on = '2026-07-01', ends_on = '${ends}'`);
    await expect(activate("2026-07-03")).rejects.toThrow("memberships_period_length");
    await expect(activate("2026-08-01")).rejects.toThrow("memberships_period_length");
    expect(await activate("2026-07-02")).toBe(1);
  });
});

describe("القراءة: القوائم وحمولة الـCRM", () => {
  it("التذاكر قائمة مستقلة، وباقات الأشهر لا تتغير بها", async () => {
    const passes = await listMembershipPasses(db, PAID);
    expect(passes.map((pass) => [pass.slug, pass.paidDays, pass.price.amountMinor])).toEqual(
      expect.arrayContaining([
        [day.slug, 1, DAY_PRICE],
        [week.slug, 7, WEEK_PRICE],
      ]),
    );
    // قاعدة بدء النادي مع التذكرة: منها تقول البطاقة آخر يوم صالح
    const startRuleOf = async () =>
      (await listMembershipPasses(db, PAID)).find((pass) => pass.slug === day.slug)?.startRule;
    expect(await startRuleOf()).toBe("on_payment");
    await db.club.update({
      where: { id: clubId },
      data: { membershipStartRule: "on_first_visit" },
    });
    expect(await startRuleOf()).toBe("on_first_visit");
    await db.club.update({ where: { id: clubId }, data: { membershipStartRule: "on_payment" } });
    const plans = await listMembershipPlans(db, PAID);
    const slugs = plans.map((plan) => plan.slug);
    expect(slugs).toEqual(expect.arrayContaining([year.slug, month.slug]));
    expect(slugs).not.toContain(day.slug);
  });

  it("الحمولة: التواريخ هي الحكم، و paidDays حقل مضاف، و paidMonths صفر للتذكرة", async () => {
    const orderId = await order(week, PAID);
    await pay(orderId, week, PAID);
    const payload = await readCrmPayload(db, { event: "order.paid", entityId: orderId });
    expect(payload).toMatchObject({
      membership: {
        startsOn: "2026-06-15",
        endsOn: "2026-06-21",
        paidMonths: 0,
        bonusMonths: 0,
        paidDays: 7,
        carriedDays: 0,
      },
    });
  });

  it("حالة العميل: التذكرة السارية اشتراك حي ينتهي بنهاية يومها", async () => {
    await buy(day, PAID);
    const id = await customerId();
    const during = await loadMembershipStandings(db, id, new Date("2026-06-15T20:59:00Z"));
    const after = await loadMembershipStandings(db, id, new Date("2026-06-15T21:00:00Z"));
    expect([during[0]?.standing.status, after[0]?.standing.status]).toEqual(["active", "expired"]);
  });
});
