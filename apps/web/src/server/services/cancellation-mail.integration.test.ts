import {
  bookServiceSlot,
  cancelServiceBooking,
  cancelServiceSlot,
  closeServiceEntitlement,
  createDb,
  getServiceSlot,
  sweepCancellationEmails,
  type Db,
} from "@masar/db";
import {
  buyService,
  createServiceProduct,
  createTestClub,
  createTestCoach,
  createTestSlot,
  resetCommerceTables,
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
  testDatabaseUrl,
  testPhone,
  truncateSalesState,
  unwrap,
  type OrderContact,
  type PaidService,
} from "@masar/db/test-support";
import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

/**
 * رسالة إلغاء النادي (القرار 182) من الإلغاء إلى المستقبِل على قاعدة حقيقية. `fetch` مستبدل، ولا مزوّد حقيقي.
 * الساعة مثبتة، وكل الأرقام والأسماء قيم اختبار.
 */
const NOW = new Date("2027-01-10T07:00:00Z");
const DAY_MS = 86_400_000;
/** الاثنين 11 يناير 2027، الرابعة عصرًا في الرياض. */
const STARTS_AT = new Date("2027-01-11T13:00:00Z");
const SITE_URL = "https://shop.example.test";
const MAIL_URL = "https://mail.example.test/send";
const RESEND_URL = "https://api.resend.com/emails";
const PRICE = 10_000;
const SENSITIVE = /تأهيل|علاج|إصابة|صح|rehab|injur|health|treat|coach_unavailable|غير متاح/i;
const staff = { actor: TEST_STAFF_ACTOR, now: NOW } as const;

let db: Db;
let clubId: string;
let phone = 700;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL }) }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));

const { runCancellationDispatch } = await import("./cancellation-mail");
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const answer = (status: number) => () => Promise.resolve(new Response(null, { status }));

const mailSchema = z.object({ subject: z.string(), text: z.string(), html: z.string() });
const genericSchema = mailSchema.extend({
  template: z.literal("masar_service_cancelled"),
  email: z.email(),
});

function sent(index = 0) {
  const body = fetchMock.mock.calls[index]?.[1].body;
  return typeof body === "string" ? (JSON.parse(body) as unknown) : undefined;
}

interface Scenario {
  readonly category?: ServiceOfferTerms["category"];
  readonly validityDays?: number;
  readonly contacts?: readonly OrderContact[];
}

/** موعد واحد حجزه مشترٍ لكل جهة اتصال. */
async function bookedSlot({
  category = "swimming",
  validityDays = 30,
  contacts = [{ customerEmail: "a@example.test" }],
}: Scenario = {}): Promise<{ slotId: string; owners: PaidService[] }> {
  const service = await createServiceProduct(db, clubId, PRICE, {
    category,
    package: { kind: "sessions", sessions: 3 },
    validityDays,
    sessionMinutes: 60,
    private: category === "rehab",
  });
  const coachId = await createTestCoach(db, clubId, category, NOW);
  const slotId = await createTestSlot(db, {
    clubId,
    coachId,
    startsAt: STARTS_AT,
    capacity: contacts.length,
    now: NOW,
  });
  const owners: PaidService[] = [];
  for (const contact of contacts) {
    phone += 1;
    const owner = await buyService(db, service, testPhone(phone), NOW, contact);
    const booking = { clubId, entitlementId: owner.entitlementId, slotId, now: NOW };
    const by = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
    unwrap(await bookServiceSlot(db, { ...booking, by, facilityHours: TEST_OPEN_HOURS }));
    owners.push(owner);
  }
  return { slotId, owners };
}

const cancelSlot = (slotId: string, expectedBookings?: number) =>
  cancelServiceSlot(db, {
    clubId,
    slotId,
    reason: "coach_unavailable",
    ...(expectedBookings === undefined ? {} : { expectedBookings }),
    ...staff,
  });
const states = async (slotId: string) =>
  (await getServiceSlot(db, clubId, slotId))?.bookings.map((booking) => booking.email);

beforeAll(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubGlobal("fetch", fetchMock);
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_coaches CASCADE`;
  vi.setSystemTime(NOW);
  vi.stubEnv("ONLINE_MAIL_URL", MAIL_URL);
  vi.stubEnv("ONLINE_MAIL_TOKEN", "test-token");
  vi.stubEnv("ONLINE_MAIL_FROM", "يلا ستارت <mail@example.test>");
  fetchMock.mockReset().mockImplementation(answer(200));
});

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("محتوى الرسالة", () => {
  it("عربي: الباقة واليوم والوقت بتوقيت الرياض، وعودة الجلسة، والصلاحية الجديدة، ورابط الطلب", async () => {
    const { slotId, owners } = await bookedSlot({ validityDays: 3 });
    const [owner] = owners;
    const order = await db.order.findUniqueOrThrow({ where: { id: owner?.orderId ?? "" } });
    unwrap(await cancelSlot(slotId));
    await runCancellationDispatch();
    const mail = genericSchema.parse(sent());
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    expect(mail.email).toBe("a@example.test");
    for (const part of [
      item.nameAr,
      "الاثنين",
      "11 يناير",
      "4:00 م بتوقيت الرياض",
      "عادت الجلسة إلى باقتك",
      "18 يناير 2027",
      order.reference,
      `${SITE_URL}/checkout/orders/${order.publicToken}`,
    ]) {
      expect(mail.text).toContain(part);
    }
    expect(mail.html).toContain(`href="${SITE_URL}/checkout/orders/${order.publicToken}"`);
    expect(mail.html).toContain('dir="rtl"');
    expect(JSON.stringify(mail)).not.toMatch(SENSITIVE);
  });

  it("إنجليزي بلا تمديد: لا ذكر للصلاحية، والمرسِل باسم النادي في Resend", async () => {
    vi.stubEnv("ONLINE_MAIL_URL", RESEND_URL);
    const contact = { customerEmail: "b@example.test", locale: "en" } as const;
    const { slotId } = await bookedSlot({ contacts: [contact] });
    unwrap(await cancelSlot(slotId));
    await runCancellationDispatch();
    const mail = mailSchema
      .extend({ from: z.string(), to: z.array(z.email()) })
      .strict()
      .parse(sent());
    expect(mail.from).toBe("Masar Al-Abtal <mail@example.test>");
    expect(mail.to).toEqual(["b@example.test"]);
    expect(mail.text).toContain("Monday");
    expect(mail.text).toContain("4:00 pm Riyadh time");
    expect(mail.text).toContain(`${SITE_URL}/en/checkout/orders/`);
    expect(mail.text).not.toContain("extended");
  });

  it("التأهيل: لا اسم خدمة ولا باقة، والعنوان هو عنوان السباحة نفسه، في اللغتين", async () => {
    for (const locale of ["ar", "en"] as const) {
      fetchMock.mockClear();
      const contacts = [{ customerEmail: "c@example.test", locale }];
      const swimming = await bookedSlot({ contacts });
      const rehab = await bookedSlot({ category: "rehab", contacts });
      unwrap(await cancelSlot(swimming.slotId));
      await runCancellationDispatch();
      unwrap(await cancelSlot(rehab.slotId));
      await runCancellationDispatch();
      const item = await db.orderItem.findFirstOrThrow({
        where: { orderId: rehab.owners[0]?.orderId ?? "" },
      });
      const mail = genericSchema.parse(sent(1));
      expect(mail.subject).toBe(genericSchema.parse(sent(0)).subject);
      const everything = JSON.stringify(mail);
      expect(everything).not.toMatch(SENSITIVE);
      expect(everything).not.toContain(item.nameAr);
      expect(everything).not.toContain(item.nameEn);
    }
  });
});

describe("مرة واحدة لكل عميل", () => {
  it("موعد بثلاثة: رسالة لكل بريد، ومن بلا بريد يُسجَّل، وإلغاء ثانٍ لا يرسل", async () => {
    const { slotId } = await bookedSlot({
      contacts: [{ customerEmail: "a@example.test" }, {}, { customerEmail: "c@example.test" }],
    });
    unwrap(await cancelSlot(slotId, 3));
    expect(await states(slotId)).toEqual(["pending", "no_email", "pending"]);
    expect(unwrap(await cancelSlot(slotId)).replayed).toBe(true);
    await Promise.all([runCancellationDispatch(), runCancellationDispatch()]);
    await runCancellationDispatch();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await states(slotId)).toEqual(["sent", "no_email", "sent"]);
  });

  it("إلغاء حجز واحد من النادي يراسل صاحبه وحده، واستثناء الموظف لا يراسل", async () => {
    const contacts = [{ customerEmail: "a@example.test" }, { customerEmail: "b@example.test" }];
    const { slotId } = await bookedSlot({ contacts });
    const [first, second] = (await getServiceSlot(db, clubId, slotId))?.bookings ?? [];
    const cancel = (bookingId: string, reason: "club" | "staff") =>
      cancelServiceBooking(db, { clubId, bookingId, reason, ...staff });
    unwrap(await cancel(first?.id ?? "", "club"));
    expect(unwrap(await cancel(first?.id ?? "", "club")).replayed).toBe(true);
    unwrap(await cancel(second?.id ?? "", "staff"));
    await runCancellationDispatch();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await states(slotId)).toEqual(["sent", null]);
  });

  it("إلغاء مرفوض لا يكتب رسالة", async () => {
    const { slotId } = await bookedSlot();
    expect((await cancelSlot(slotId, 5)).ok).toBe(false);
    expect(await db.serviceCancellationEmail.count()).toBe(0);
  });
});

describe("الفشل وما يراه الموظف", () => {
  it("الرفض الصريح يُعاد في وقته ثم يصل، برسالة واحدة ناجحة وبمفتاح التكرار نفسه", async () => {
    fetchMock.mockImplementationOnce(answer(422));
    const { slotId } = await bookedSlot();
    unwrap(await cancelSlot(slotId));
    expect(await runCancellationDispatch()).toMatchObject({ retry: 1, sent: 0 });
    expect(await states(slotId)).toEqual(["retrying"]);
    await runCancellationDispatch();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date(NOW.getTime() + 2 * 60_000));
    expect(await runCancellationDispatch()).toMatchObject({ sent: 1 });
    expect(await states(slotId)).toEqual(["sent"]);
    const keys = fetchMock.mock.calls.map(([, init]) =>
      new Headers(init.headers).get("Idempotency-Key"),
    );
    expect(new Set(keys).size).toBe(1);
  });

  it("5xx ربما وصل: لا يُعاد", async () => {
    fetchMock.mockImplementation(answer(503));
    const { slotId } = await bookedSlot();
    unwrap(await cancelSlot(slotId));
    await runCancellationDispatch();
    vi.setSystemTime(new Date(NOW.getTime() + DAY_MS / 2));
    await runCancellationDispatch();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await states(slotId)).toEqual(["possibly_delivered"]);
  });

  it("بلا بريد مضبوط: الإلغاء ينجح ولا يخرج شيء، وبعد يوم لا يُرسل ولو ضُبط", async () => {
    vi.stubEnv("ONLINE_MAIL_URL", "");
    const { slotId } = await bookedSlot();
    expect(unwrap(await cancelSlot(slotId)).cancelledBookings).toBe(1);
    expect(await runCancellationDispatch()).toMatchObject({ configured: false, sent: 0 });
    expect(await states(slotId)).toEqual(["pending"]);
    vi.stubEnv("ONLINE_MAIL_URL", MAIL_URL);
    vi.setSystemTime(new Date(NOW.getTime() + DAY_MS + 60_000));
    await runCancellationDispatch();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await states(slotId)).toEqual(["failed"]);
  });

  it("باقة أُغلقت قبل الإرسال: لا رسالة تعد بجلسة لم تعد", async () => {
    const { slotId, owners } = await bookedSlot();
    unwrap(await cancelSlot(slotId));
    const orderId = owners[0]?.orderId ?? "";
    unwrap(await closeServiceEntitlement(db, { clubId, orderId, reason: "refunded", ...staff }));
    expect(await runCancellationDispatch()).toMatchObject({ skipped: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await states(slotId)).toEqual(["skipped"]);
  });

  it("عملية توقفت أثناء الإرسال: ربما وصلت، ولا تُعاد", async () => {
    const { slotId } = await bookedSlot();
    unwrap(await cancelSlot(slotId));
    await db.$executeRaw`UPDATE service_cancellation_emails SET state = 'sending', attempts = 1,
      attempted_at = ${NOW}, claim_token = gen_random_uuid()`;
    expect(await sweepCancellationEmails(db, new Date(NOW.getTime() + 5 * 60_000))).toBe(1);
    await runCancellationDispatch();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await states(slotId)).toEqual(["possibly_delivered"]);
  });
});
