import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { formatPlainDate } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  activateScheduledMemberships,
  createDb,
  createOrder,
  getCustomerDetail,
  getOrderDetail,
  loadMembershipStandings,
  markOrderPaid,
  reportScheduledMemberships,
  type Db,
} from "./index";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { legacyRenewal } from "./test-support/legacy-renewal";
import { resetCommerceTables } from "./test-support/reset-database";

/** تفعيل التجديدات العالقة من قبل القرار 143 (EA-046) على قاعدة حقيقية. التجديد الجديد في membership-renewal، وما حجزته حادثة في orders-admin-incident-renewal. */
const PRICE = 90_000;
const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
/** الاشتراك الأول من 16 يونيو إلى 16 أكتوبر 2026 (حدّ غير مشمول) بتوقيت الرياض. */
const FIRST_PAID = new Date("2026-06-15T21:30:00Z");
const RENEWED = new Date("2026-10-01T09:00:00Z");
/** آخر لحظة من 15 أكتوبر، ثم أول لحظة من 16 أكتوبر، بتوقيت الرياض. */
const BEFORE_END = new Date("2026-10-15T20:59:59.999Z");
const AT_END = new Date("2026-10-15T21:00:00Z");
const WEEK_LATE = new Date("2026-10-23T09:00:00Z");

let db: Db;
let clubId: string;
let plan: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3, bonusMonths: 1 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE audit_logs, memberships, order_discounts, order_items, orders, customers CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

interface Bought {
  readonly orderId: string;
  readonly customerId: string;
  readonly membershipId: string;
}

async function buy(now: Date, phone = 1, slug = plan.slug): Promise<Bought> {
  const input = orderInput(slug, PRICE, { now, buyer: testBuyer(testPhone(phone)) });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test_pay",
    providerPaymentId: randomUUID(),
    amountMinor: PRICE,
    currency: "SAR",
  };
  const paid = unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  return { orderId, customerId: order.customerId, membershipId: paid.membershipId ?? "" };
}

/** تجديد مخزَّن كما كان قبل القرار 143: مجدول بلا تواريخ والسابق ساري. */
const renew = (now: Date, phone = 1): Promise<Bought> => legacyRenewal(db, () => buy(now, phone));

function stored(id: string) {
  return db.$queryRaw<{ status: string; starts_on: string | null; ends_on: string | null }[]>`
    SELECT status::text, starts_on::text, ends_on::text FROM memberships WHERE id = ${id}::uuid`;
}

function activations(entityId?: string) {
  const entity = entityId === undefined ? {} : { entityId };
  return db.auditLog.findMany({ where: { action: "membership_activated", ...entity } });
}

const SCHEDULED = [{ status: "scheduled", starts_on: null, ends_on: null }];

describe("activateScheduledMemberships", () => {
  it("لا يفعّل قبل منتصف ليل الرياض، ويفعّل عنده من نهاية السابق بسطر تدقيق واحد", async () => {
    await buy(FIRST_PAID);
    const { membershipId } = await renew(RENEWED);
    expect(await activateScheduledMemberships(db, { now: BEFORE_END })).toEqual({
      activated: 0,
      failed: 0,
    });
    expect(await stored(membershipId)).toEqual(SCHEDULED);
    expect(await activateScheduledMemberships(db, { now: AT_END })).toEqual({
      activated: 1,
      failed: 0,
    });
    const active = [{ status: "active", starts_on: "2026-10-16", ends_on: "2027-02-16" }];
    expect(await stored(membershipId)).toEqual(active);
    // الإعادة، ولو في يوم لاحق، بلا أثر
    expect((await activateScheduledMemberships(db, { now: WEEK_LATE })).activated).toBe(0);
    expect(await stored(membershipId)).toEqual(active);
    expect(await activations(membershipId)).toMatchObject([
      {
        clubId,
        entityType: "membership",
        actor: "system",
        fromState: "scheduled",
        toState: "active",
        data: { startsOn: "2026-10-16", endsOn: "2027-02-16" },
        createdAt: AT_END,
      },
    ]);
  });

  it("المتأخر يبدأ يوم التفعيل فلا يخسر العميل يومًا من مدته", async () => {
    await buy(FIRST_PAID);
    const { membershipId } = await renew(RENEWED);
    await activateScheduledMemberships(db, { now: WEEK_LATE });
    expect(await stored(membershipId)).toEqual([
      { status: "active", starts_on: "2026-10-23", ends_on: "2027-02-23" },
    ]);
  });

  it("تجديدان: الأسبق دفعًا وحده، والثاني يبقى حتى نهاية الأول", async () => {
    await buy(FIRST_PAID);
    const second = await renew(RENEWED);
    const third = await renew(new Date(RENEWED.getTime() + 1000));
    await activateScheduledMemberships(db, { now: AT_END });
    await activateScheduledMemberships(db, { now: AT_END });
    expect(await stored(second.membershipId)).toMatchObject([{ status: "active" }]);
    expect(await stored(third.membershipId)).toEqual(SCHEDULED);
    await activateScheduledMemberships(db, { now: new Date("2027-02-15T21:00:00Z") });
    expect(await stored(third.membershipId)).toEqual([
      { status: "active", starts_on: "2027-02-16", ends_on: "2027-06-16" },
    ]);
  });

  it("السابق المجمَّد يؤخر التجديد، وon_first_visit لا يُفعَّل بالساعة", async () => {
    const first = await buy(FIRST_PAID);
    const renewal = await renew(RENEWED);
    await db.$executeRaw`UPDATE memberships SET status = 'frozen' WHERE id = ${first.membershipId}::uuid`;
    const visitClub = await createTestClub(db, { membershipStartRule: "on_first_visit" });
    const visitPlan = await createPlan(db, visitClub, { priceMinor: PRICE, durationMonths: 1 });
    const visit = await buy(FIRST_PAID, 2, visitPlan.slug);
    expect((await activateScheduledMemberships(db, { now: WEEK_LATE })).activated).toBe(0);
    expect(await stored(renewal.membershipId)).toEqual(SCHEDULED);
    expect(await stored(visit.membershipId)).toEqual(SCHEDULED);
  });

  it("دورات متزامنة على عملاء كثيرين وصفحات صغيرة: كل تجديد مرة واحدة", async () => {
    const renewals: string[] = [];
    for (let phone = 1; phone <= 7; phone += 1) {
      await buy(FIRST_PAID, phone);
      renewals.push((await renew(RENEWED, phone)).membershipId);
    }
    const clients = createDbClients(3);
    try {
      const runs = await Promise.all(
        clients.map((client) => activateScheduledMemberships(client, { now: AT_END, pageSize: 2 })),
      );
      expect(runs.reduce((sum, run) => sum + run.activated, 0)).toBe(renewals.length);
      expect(runs.every((run) => run.failed === 0)).toBe(true);
    } finally {
      await disconnectAll(clients);
    }
    const rows = await activations();
    expect(rows.map((row) => row.entityId).sort()).toEqual([...renewals].sort());
  });

  it("عميل مقفول (دفعته تُسوّى الآن) يُتخطى بلا انتظار وتأخذه الدورة التالية", async () => {
    await buy(FIRST_PAID);
    const { customerId } = await renew(RENEWED);
    const [other] = createDbClients(1);
    if (other === undefined) throw new Error("no client");
    try {
      await other.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id::text FROM customers WHERE id = ${customerId}::uuid FOR UPDATE`;
        expect((await activateScheduledMemberships(db, { now: AT_END })).activated).toBe(0);
      });
    } finally {
      await other.$disconnect();
    }
    expect((await activateScheduledMemberships(db, { now: AT_END })).activated).toBe(1);
  });

  it("عطل عميل واحد يُبلَّغ ولا يوقف غيره", async () => {
    await buy(FIRST_PAID, 1);
    const broken = await renew(RENEWED, 1);
    await buy(FIRST_PAID, 2);
    const healthy = await renew(RENEWED, 2);
    await db.$executeRawUnsafe(`
      CREATE FUNCTION test_block_activation() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.id = '${broken.membershipId}' THEN RAISE EXCEPTION 'test_blocked'; END IF;
        RETURN NEW;
      END $$`);
    await db.$executeRawUnsafe(`
      CREATE TRIGGER test_block_activation BEFORE UPDATE ON memberships
      FOR EACH ROW EXECUTE FUNCTION test_block_activation()`);
    const failures: string[] = [];
    try {
      const summary = await activateScheduledMemberships(db, {
        now: AT_END,
        onError: (id) => failures.push(id),
      });
      expect(summary).toEqual({ activated: 1, failed: 1 });
    } finally {
      await db.$executeRawUnsafe("DROP TRIGGER test_block_activation ON memberships");
      await db.$executeRawUnsafe("DROP FUNCTION test_block_activation()");
    }
    expect(failures).toEqual([broken.customerId]);
    expect(await stored(healthy.membershipId)).toMatchObject([{ status: "active" }]);
    expect(await activations(broken.membershipId)).toEqual([]);
  });
});

describe("القراءة بلا أي تشغيل للعامل", () => {
  it("اشتراك اليوم وصفحتا العميل والطلب في اللوحة ترى التجديد ساريًا من لحظة بدئه", async () => {
    const first = await buy(FIRST_PAID);
    const renewal = await renew(RENEWED);
    const current = async (now: Date) => {
      const entries = await loadMembershipStandings(db, first.customerId, now);
      return entries.find(({ standing }) => standing.status === "active")?.record.id;
    };
    expect(await current(BEFORE_END)).toBe(first.membershipId);
    expect(await current(AT_END)).toBe(renewal.membershipId);

    const statuses = async (now: Date) => {
      const detail = await getCustomerDetail(db, clubId, first.customerId, now);
      const order = await getOrderDetail(db, clubId, renewal.orderId, now);
      const own = detail?.memberships.find((item) => item.id === renewal.membershipId);
      expect(order?.membership).toMatchObject({
        status: own?.status,
        startsOn: null,
        endsOn: null,
      });
      return own?.status;
    };
    expect(await statuses(BEFORE_END)).toBe("scheduled");
    expect(await statuses(AT_END)).toBe("active");
    expect(await stored(renewal.membershipId)).toEqual(SCHEDULED);
  });
});

describe("حصر العالق والأوامر", () => {
  it("يميّز العالق ممن ينتظر دوره وممن ينتظر أول زيارة، ولا يكتب", async () => {
    await buy(FIRST_PAID, 1);
    const due = await renew(RENEWED, 1);
    await renew(new Date(RENEWED.getTime() + 1000), 1);
    const visitClub = await createTestClub(db, { membershipStartRule: "on_first_visit" });
    const visitPlan = await createPlan(db, visitClub, { priceMinor: PRICE, durationMonths: 1 });
    await buy(FIRST_PAID, 2, visitPlan.slug);
    const audits = await db.auditLog.count();
    const rows = await reportScheduledMemberships(db, WEEK_LATE);
    expect(rows.map((row) => row.state).sort()).toEqual(["due", "first_visit", "waiting"]);
    const row = rows.find((item) => item.state === "due");
    const order = await db.order.findUniqueOrThrow({ where: { id: due.orderId } });
    expect(row).toMatchObject({ orderReference: order.reference, months: 4, daysLate: 7 });
    expect(row?.previousEndsOn && formatPlainDate(row.previousEndsOn)).toBe("2026-10-16");
    expect(await db.auditLog.count()).toBe(audits);
    expect(await stored(due.membershipId)).toEqual(SCHEDULED);
  });

  it("الأمران يعملان: الحصر يطبع بلا جوال، والتفعيل يطبع العدد ويخرج بصفر", async () => {
    await buy(FIRST_PAID);
    const { membershipId } = await renew(RENEWED);
    // الأمر يقرأ ساعة الجهاز: السابق يُكتب ملغى فيحين دور التجديد أيًّا كان تاريخ التشغيل
    await db.$executeRaw`
      UPDATE memberships SET status = 'cancelled', cancelled_at = now() WHERE status = 'active'`;
    const run = (script: string) =>
      spawnSync("pnpm", ["--silent", script], { cwd: PACKAGE_ROOT, encoding: "utf8" });
    const report = run("memberships:scheduled");
    expect(report.status, report.stderr).toBe(0);
    expect(report.stdout).toContain("عالق (due): 1");
    expect(report.stdout).not.toContain(testPhone(1).slice(1));
    const activate = run("memberships:activate-scheduled");
    expect(activate.status, activate.stderr).toBe(0);
    expect(activate.stdout).toContain("Activated 1 memberships, failed 0.");
    expect(await stored(membershipId)).toMatchObject([{ status: "active" }]);
  });
});
