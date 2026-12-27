import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  claimTrialMail,
  countDigitalTrials,
  createOrder,
  finishTrialMail,
  hasGrantedEnrollment,
  markOrderPaid,
  startDigitalTrial,
  sweepTrialMails,
  type Db,
  type TrialMailClaim,
} from "../index";
import { createTestClub } from "../test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  orderInput,
  testBuyer,
  testPhone,
  unwrap,
} from "../test-support/commerce-orders";
import {
  createApprovedDigitalProgram,
  type ApprovedDigitalProgram,
} from "../test-support/digital-fixtures";
import { resetCommerceTables, truncateSalesState } from "../test-support/reset-database";

/** التجربة المجانية (القرار 184): تجربة واحدة لكل بريد يحكمها القيد، وطابور رسالتيها، وأعدادها. */
const NOW = new Date("2027-02-01T08:00:00Z");
const HOUR = 3_600_000;
const DAYS = 3;
const PRICE = 49_900;
const WORKERS = 4;
const later = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

let clients: Db[];
let db: Db;
let clubId = "";
let offer: ApprovedDigitalProgram;
let phone = 700;

beforeAll(async () => {
  clients = createDbClients(WORKERS);
  const [first] = clients;
  if (first === undefined) throw new Error("no client");
  db = first;
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  offer = await createApprovedDigitalProgram(db, clubId, PRICE, { sessions: [] });
});
beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE digital_trials CASCADE`;
});
afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll(clients);
});

const start = (client: Db, email: string, now = NOW, offersConsent = false) =>
  client.$transaction((tx) =>
    startDigitalTrial(tx, {
      email,
      versionId: offer.program.versionId,
      days: DAYS,
      offersConsent,
      now,
    }),
  );

async function buy(email: string, now: Date): Promise<string> {
  phone += 1;
  const input = orderInput(offer.program.slug, PRICE, {
    buyer: testBuyer(testPhone(phone)),
    digital: { ...offer.checkout, email },
    now,
  });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now, actor: "provider" }));
  return orderId;
}

describe("تجربة واحدة لكل بريد", () => {
  it("بدء متزامن من أربعة اتصالات: صف واحد ورسالتان، والكل يعود به", async () => {
    const all = await Promise.all(clients.map((client) => start(client, "one@example.test")));
    expect(new Set(all.map(({ id }) => id)).size).toBe(1);
    expect(all.filter(({ created }) => created)).toHaveLength(1);
    expect(await db.digitalTrialMail.count()).toBe(2);
  });

  it("البدء من جديد لا يغيّر المدة، ويضيف الموافقة ولا يسحبها", async () => {
    const { id } = await start(db, "again@example.test");
    await start(db, "again@example.test", later(100), true);
    await start(db, "again@example.test", later(101), false);
    const trial = await db.digitalTrial.findUniqueOrThrow({ where: { id } });
    expect(trial.expiresAt).toEqual(later(DAYS * 24));
    expect(trial.offersConsentedAt).toEqual(later(100));
  });

  it("القاعدة ترفض مدة أو بريدًا جديدًا على الصف، وبريدًا غير مطبّع، ومدة خارج الحد", async () => {
    const { id } = await start(db, "fixed@example.test");
    const change = (data: object) => db.digitalTrial.update({ where: { id }, data });
    await expect(change({ expiresAt: later(999) })).rejects.toThrow();
    await expect(change({ email: "other@example.test" })).rejects.toThrow();
    await expect(start(db, "Upper@Example.test")).rejects.toThrow();
    const long = { email: "long@example.test", versionId: offer.program.versionId, now: NOW };
    await expect(
      db.$transaction((tx) => startDigitalTrial(tx, { ...long, days: 8, offersConsent: false })),
    ).rejects.toThrow();
  });
});

describe("الأعداد", () => {
  it("تعد من بدأ ومن تجربته قائمة ومن اشترك بعدها، ولا تعد نادي غيره", async () => {
    await start(db, "old@example.test", later(-200));
    await start(db, "now@example.test");
    await start(db, "buyer@example.test", later(-1));
    await buy("buyer@example.test", NOW);
    await buy("stranger@example.test", NOW);
    expect(await countDigitalTrials(db, clubId, later(1))).toMatchObject({
      started: 3,
      active: 1,
      trained: 0,
      converted: 1,
      heldMails: 0,
    });
    const other = await createTestClub(db);
    expect((await countDigitalTrials(db, other, NOW)).started).toBe(0);
    expect(await hasGrantedEnrollment(db, "buyer@example.test")).toBe(true);
    expect(await hasGrantedEnrollment(db, "now@example.test")).toBe(false);
  });
});

describe("طابور الرسالتين", () => {
  const finish = (claim: TrialMailClaim, now: Date) =>
    finishTrialMail(db, claim, { decision: { kind: "sent" }, status: 200 }, now);

  it("كل رسالة تُحجز مرة عند موعدها: الترحيب الآن والنهاية قبلها بيوم", async () => {
    await start(db, "mail@example.test");
    const first = await Promise.all(clients.map((client) => claimTrialMail(client, NOW)));
    const [welcome, ...rest] = first.filter((claim) => claim !== null);
    expect([welcome?.kind, rest.length]).toEqual(["welcome", 0]);
    if (welcome) expect(await finish(welcome, NOW)).toBe(true);
    expect(await claimTrialMail(db, later(47))).toBeNull();
    expect((await claimTrialMail(db, later(48)))?.kind).toBe("ending");
  });

  it("حجز انقطع يذهب إلى المراجعة ولا يُعاد، ونتيجته المتأخرة لا تُكتب", async () => {
    await start(db, "stuck@example.test");
    const claim = await claimTrialMail(db, NOW);
    expect(await sweepTrialMails(db, later(2))).toBe(1);
    expect(claim && (await finish(claim, later(2)))).toBe(false);
    expect(await claimTrialMail(db, later(3))).toBeNull();
    expect((await countDigitalTrials(db, clubId, NOW)).heldMails).toBe(1);
  });
});
