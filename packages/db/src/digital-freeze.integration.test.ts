import {
  canOpenDigitalProgram,
  isDigitalEnrollmentActive,
  type DigitalFreezeDays,
} from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  activeDigitalEnrollmentWhere,
  createDb,
  createOrder,
  endDigitalEnrollmentFreeze,
  markOrderPaid,
  startDigitalEnrollmentFreeze,
  type Db,
} from "./index";
import {
  createApprovedDigitalProgram,
  createDbClients,
  createTestClub,
  disconnectAll,
  failure,
  orderInput,
  refusalReasons,
  resetCommerceTables,
  TEST_DIGITAL_ACCESS_DAYS,
  TEST_NOW,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type ApprovedDigitalProgram,
} from "./test-support";

/** تجميد يلا ستارت على PostgreSQL حقيقي (EA-006، القرار 138). */
const PRICE = 49_900;
const DAY = 86_400_000;
const RACERS = 6;
const at = (days: number, ms = 0) => new Date(TEST_NOW.getTime() + days * DAY + ms);
const ORIGINAL_END = at(TEST_DIGITAL_ACCESS_DAYS);

let db: Db;
let offer: ApprovedDigitalProgram;
let phone = 700;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const club = await createTestClub(db, { membershipStartRule: null });
  offer = await createApprovedDigitalProgram(db, club, PRICE);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function enroll(paid = true): Promise<string> {
  phone += 1;
  const { orderId } = unwrap(
    await createOrder(
      db,
      orderInput(offer.program.slug, PRICE, {
        buyer: testBuyer(testPhone(phone)),
        digital: offer.checkout,
      }),
    ),
  );
  if (paid) {
    const payment = {
      provider: "test",
      providerPaymentId: orderId,
      amountMinor: PRICE,
      currency: "SAR",
    };
    unwrap(await markOrderPaid(db, { orderId, payment, now: TEST_NOW, actor: "provider" }));
  }
  return orderId;
}

const freeze = (orderId: string, requestedDays: DigitalFreezeDays, now: Date, client = db) =>
  startDigitalEnrollmentFreeze(client, { orderId, requestedDays, now });
const resume = (orderId: string, now: Date, client = db) =>
  endDigitalEnrollmentFreeze(client, { orderId, now });

async function facts(orderId: string) {
  const row = await db.digitalEnrollment.findUniqueOrThrow({
    where: { orderId },
    include: { freeze: true, order: true },
  });
  return { ...row, orderStatus: row.order.status };
}

function audits(orderId: string) {
  return db.auditLog.findMany({
    where: { entityType: "digital_enrollment", entityId: orderId },
    orderBy: { createdAt: "asc" },
  });
}

describe("التمديد بما انقضى فعلًا", () => {
  it("تجميد 7 أيام ثم استئناف بعد 3 يمدّد 3 أيام بالضبط، مع سطري تدقيق", async () => {
    const orderId = await enroll();
    expect(unwrap(await freeze(orderId, 7, at(10)))).toEqual({ replayed: false });
    expect((await facts(orderId)).expiresAt).toEqual(ORIGINAL_END);
    const ended = unwrap(await resume(orderId, at(13)));
    expect(ended).toMatchObject({ replayed: false, expiresAt: at(TEST_DIGITAL_ACCESS_DAYS + 3) });
    expect((await facts(orderId)).expiresAt).toEqual(at(TEST_DIGITAL_ACCESS_DAYS + 3));
    expect(await audits(orderId)).toMatchObject([
      { action: "online.freeze.started", actor: "customer", data: { requestedDays: 7 } },
      { action: "online.freeze.ended", actor: "customer", data: { creditedMs: 3 * DAY } },
    ]);
  });

  it("المدة بالمللي ثانية لا بأيام مقرّبة", async () => {
    const orderId = await enroll();
    unwrap(await freeze(orderId, 7, at(1, 123)));
    unwrap(await resume(orderId, at(1, 123 + 3_600_457)));
    expect((await facts(orderId)).expiresAt).toEqual(at(TEST_DIGITAL_ACCESS_DAYS, 3_600_457));
  });

  it.each([7, 14] as const)(
    "انقضاء %s يومًا كاملة يمدّدها بالضبط مهما تأخر الإغلاق",
    async (days) => {
      const orderId = await enroll();
      unwrap(await freeze(orderId, days, at(40)));
      const end = at(TEST_DIGITAL_ACCESS_DAYS + days);
      expect(unwrap(await resume(orderId, at(200)))).toMatchObject({
        expiresAt: end,
        freeze: { endedAt: at(40 + days) },
      });
      expect((await audits(orderId)).at(-1)).toMatchObject({ actor: "system" });
    },
  );

  it("بقية كتابات الاشتراك تنجح بعد التمديد", async () => {
    const orderId = await enroll();
    unwrap(await freeze(orderId, 7, at(1)));
    unwrap(await resume(orderId, at(2)));
    await db.digitalEnrollment.update({ where: { orderId }, data: { reminderTime: "07:00" } });
    expect((await facts(orderId)).expiresAt).toEqual(at(TEST_DIGITAL_ACCESS_DAYS + 1));
  });
});

describe("مرة واحدة لكل اشتراك", () => {
  it("التجميد الثاني مرفوض بعد انتهاء الأول، ومن القاعدة نفسها", async () => {
    const orderId = await enroll();
    unwrap(await freeze(orderId, 7, at(1)));
    unwrap(await resume(orderId, at(2)));
    for (const days of [7, 14] as const) {
      expect(failure(await freeze(orderId, days, at(3)))).toMatchObject({
        reason: "digital_freeze.already_used",
      });
    }
    await expect(
      db.digitalEnrollmentFreeze.create({ data: { orderId, requestedDays: 7, startedAt: at(3) } }),
    ).rejects.toThrow();
  });

  it("طلبات تجميد متزامنة تكتب صفًا واحدًا وسطر تدقيق واحدًا", async () => {
    const orderId = await enroll();
    const clients = createDbClients(RACERS);
    try {
      const same = await Promise.all(clients.map((client) => freeze(orderId, 7, at(1), client)));
      expect(same.map(unwrap).filter((result) => !result.replayed)).toHaveLength(1);
      const other = await enroll();
      const mixed = await Promise.all(
        clients.map((client, index) => freeze(other, index % 2 === 0 ? 7 : 14, at(1), client)),
      );
      expect(refusalReasons(mixed)).toEqual(
        Array.from({ length: RACERS / 2 }, () => "digital_freeze.already_used"),
      );
      for (const id of [orderId, other]) {
        expect(await db.digitalEnrollmentFreeze.count({ where: { orderId: id } })).toBe(1);
        expect(await audits(id)).toHaveLength(1);
      }
    } finally {
      await disconnectAll(clients);
    }
  });

  it("استئناف متزامن يضيف الرصيد مرة واحدة", async () => {
    const orderId = await enroll();
    unwrap(await freeze(orderId, 14, at(1)));
    const clients = createDbClients(RACERS);
    try {
      const results = await Promise.all(
        clients.map((client, index) => resume(orderId, at(5, index), client)),
      );
      const written = results.map(unwrap);
      expect(written.filter((result) => !result.replayed)).toHaveLength(1);
      expect(new Set(written.map((result) => result.expiresAt.getTime())).size).toBe(1);
      expect(await audits(orderId)).toHaveLength(2);
    } finally {
      await disconnectAll(clients);
    }
  });

  it("لا تجميد لطلب غير مفعَّل ولا لاشتراك منتهٍ، ولا استئناف بلا تجميد", async () => {
    const unpaid = await enroll(false);
    const paid = await enroll();
    const inactive = { reason: "digital_freeze.enrollment_inactive" };
    expect(failure(await freeze(unpaid, 7, at(1)))).toMatchObject(inactive);
    expect(failure(await freeze(paid, 7, ORIGINAL_END))).toMatchObject(inactive);
    expect(failure(await resume(paid, at(1)))).toMatchObject({
      reason: "digital_freeze.not_found",
    });
  });
});

describe("محفّزات القاعدة وقيودها", () => {
  const setEnd = (orderId: string, expiresAt: Date) =>
    db.digitalEnrollment.update({ where: { orderId }, data: { expiresAt } });

  it("يرفض تغيير النهاية بلا تجميد وأثناء تجميد مفتوح", async () => {
    const orderId = await enroll();
    await expect(setEnd(orderId, at(100))).rejects.toThrow(/Granted dates are immutable/u);
    unwrap(await freeze(orderId, 7, at(1)));
    await expect(setEnd(orderId, at(TEST_DIGITAL_ACCESS_DAYS + 7))).rejects.toThrow(
      /Granted dates are immutable/u,
    );
  });

  it("بعد الإغلاق لا يقبل أكثر من الرصيد ولا أقل، ولا تغيير بداية المنح", async () => {
    const orderId = await enroll();
    unwrap(await freeze(orderId, 7, at(1)));
    unwrap(await resume(orderId, at(4)));
    const end = TEST_DIGITAL_ACCESS_DAYS + 3;
    for (const wrong of [at(end, 1), at(end, -1), at(end + 4), ORIGINAL_END]) {
      await expect(setEnd(orderId, wrong)).rejects.toThrow(/must match verified order/u);
    }
    await expect(
      db.digitalEnrollment.update({ where: { orderId }, data: { grantedAt: at(1) } }),
    ).rejects.toThrow(/Granted dates are immutable/u);
  });

  it("إغلاق التجميد بلا تمديد الاشتراك يُرفض عند الاعتماد", async () => {
    const orderId = await enroll();
    unwrap(await freeze(orderId, 7, at(1)));
    const close = (endedAt: Date, creditedMs: number) =>
      db.digitalEnrollmentFreeze.update({ where: { orderId }, data: { endedAt, creditedMs } });
    await expect(close(at(3), 2 * DAY)).rejects.toThrow();
    // الرصيد لا يخالف المنقضي ولا يتجاوز المدة المطلوبة
    await expect(close(at(3), 3 * DAY)).rejects.toThrow(/digital_freeze_credit/u);
    await expect(close(at(9), 8 * DAY)).rejects.toThrow(/digital_freeze_credit/u);
    expect((await facts(orderId)).freeze).toMatchObject({ endedAt: null, creditedMs: null });
  });

  it("سجل التجميد لا يُعدَّل بعد إغلاقه ولا يُحذف، والمدة 7 أو 14 فقط", async () => {
    const orderId = await enroll();
    const create = (requestedDays: number, startedAt: Date) =>
      db.digitalEnrollmentFreeze.create({ data: { orderId, requestedDays, startedAt } });
    await expect(create(30, at(1))).rejects.toThrow(/digital_freeze_requested_days/u);
    await expect(create(7, at(-1))).rejects.toThrow(/within granted access/u);
    await expect(create(7, ORIGINAL_END)).rejects.toThrow(/within granted access/u);
    unwrap(await freeze(orderId, 7, at(1)));
    const where = { orderId };
    const patch = (data: object) => db.digitalEnrollmentFreeze.update({ where, data });
    await expect(patch({ requestedDays: 14 })).rejects.toThrow(/immutable/u);
    unwrap(await resume(orderId, at(2)));
    await expect(patch({ endedAt: null, creditedMs: null })).rejects.toThrow(/immutable/u);
    await expect(db.digitalEnrollmentFreeze.delete({ where })).rejects.toThrow(/immutable/u);
  });
});

describe("الوصول", () => {
  it("شرط القاعدة يطابق دالة المجال قبل التجميد وأثناءه وبعد انقضائه بلا إغلاق", async () => {
    // بقي يومان لحظة التجميد، فالنهاية المخزَّنة تمر والتجميد قائم
    const startedAt = TEST_DIGITAL_ACCESS_DAYS - 2;
    const orderId = await enroll();
    const plain = await enroll();
    unwrap(await freeze(orderId, 7, at(startedAt)));
    const end = startedAt + 9;
    const instants = [
      at(startedAt),
      at(startedAt + 3),
      at(startedAt + 7, -1),
      at(startedAt + 7),
      at(end, -1),
      at(end),
      at(end + 30),
    ];
    const open: boolean[] = [];
    for (const now of instants) {
      const rows = await db.digitalEnrollment.findMany({
        where: { AND: [activeDigitalEnrollmentWhere(now)], orderId: { in: [orderId, plain] } },
        select: { orderId: true },
      });
      const found = rows.map((row) => row.orderId);
      for (const id of [orderId, plain]) {
        expect(found.includes(id)).toBe(isDigitalEnrollmentActive(await facts(id), now));
      }
      open.push(canOpenDigitalProgram(await facts(orderId), now));
    }
    expect(open).toEqual([false, false, false, true, true, false, false]);
  });
});
