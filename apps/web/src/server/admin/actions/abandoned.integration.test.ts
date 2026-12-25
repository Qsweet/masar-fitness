import { createDb, createOrder, type Db } from "@masar/db";
import {
  createDigitalProgram,
  createTestClub,
  createTestStaff,
  orderInput,
  resetCommerceTables,
  TEST_NOW,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import type { MessageOutcome } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { REMINDER_COOLDOWN_HOURS } from "@/config/admin-abandoned";

/**
 * تذكير السلة المتروكة على قاعدة حقيقية: مدة التهدئة لكل طلب تُقرأ من سطر التدقيق، والبوابة غير المربوطة
 * أو الرافضة لا تترك أثرًا. المستبدل الاتصال الخارج وحده (`postMessage`).
 */
const PRICE = 49_900;
const TERMS = "test-terms";
const MS_PER_HOUR = 3_600_000;
const WEBHOOK = "https://gateway.example.test/send";
const REMINDED = "order.recovery_reminded";
const PARALLEL_CALLS = 4;
const GATEWAY_DELAY_MS = 150;

let db: Db;
let clubId = "";
let staff = { id: "", clubId: "", role: "owner" };
let orderId = "";
let otherOrderId = "";
const post = vi.fn<() => Promise<MessageOutcome>>();

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin/guard", () => ({ requireStaff: () => Promise.resolve({ staff }) }));
vi.mock("@/server/public-origin", () => ({ clubOrigin: () => "https://club.example.test" }));
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed: () => false }));
vi.mock("@/server/messaging/post-message", () => ({ postMessage: post }));

const { sendAbandonedReminderAction } = await import("./abandoned");

function reminders(id: string) {
  return db.auditLog.findMany({
    where: { entityType: "order", entityId: id, action: REMINDED },
    select: { actor: true, clubId: true, data: true },
  });
}

async function pendingOrder(slug: string, versionId: string, phone: number): Promise<string> {
  const input = orderInput(slug, PRICE, {
    buyer: testBuyer(testPhone(phone)),
    digital: { versionId, email: "buyer@example.test", termsVersion: TERMS },
  });
  return unwrap(await createOrder(db, input)).orderId;
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  const owner = await createTestStaff(db, clubId, { role: "owner" });
  staff = { id: owner.id, clubId, role: "owner" };
  const program = await createDigitalProgram(db, clubId, { priceMinor: PRICE });
  await db.digitalOffer.create({
    data: {
      versionId: program.versionId,
      accessDays: 42,
      termsVersion: TERMS,
      content: { sessions: [] },
      approvedAt: TEST_NOW,
      approvedById: owner.id,
    },
  });
  orderId = await pendingOrder(program.slug, program.versionId, 1);
  otherOrderId = await pendingOrder(program.slug, program.versionId, 2);
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE audit_logs`;
  post.mockReset();
  post.mockResolvedValue({ kind: "accepted", status: 200 });
  vi.stubEnv("MESSAGING_WEBHOOK_URL", WEBHOOK);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("sendAbandonedReminderAction: البوابة", () => {
  it("غير مربوطة: gateway_unavailable بلا اتصال ولا سطر تدقيق", async () => {
    vi.stubEnv("MESSAGING_WEBHOOK_URL", "");
    const result = await sendAbandonedReminderAction(orderId);
    expect(result).toEqual({ ok: false, outcome: "gateway_unavailable" });
    expect(post).not.toHaveBeenCalled();
    expect(await db.auditLog.count()).toBe(0);
  });

  it("رفضت الرسالة: gateway_unavailable بلا سطر تدقيق، والمحاولة التالية لا تُحجب بالتهدئة", async () => {
    post.mockResolvedValue({ kind: "rejected", status: 401 });
    const result = await sendAbandonedReminderAction(orderId);
    expect(result).toEqual({ ok: false, outcome: "gateway_unavailable" });
    expect(await db.auditLog.count()).toBe(0);
    post.mockResolvedValue({ kind: "accepted", status: 200 });
    expect(await sendAbandonedReminderAction(orderId)).toEqual({ ok: true, outcome: "reminded" });
  });
});

describe("sendAbandonedReminderAction: مدة التهدئة لكل طلب", () => {
  it("التذكير الأول يُرسل ويُسجَّل، والثاني داخل المدة لا يُرسل ولا يُسجَّل", async () => {
    expect(await sendAbandonedReminderAction(orderId)).toEqual({ ok: true, outcome: "reminded" });
    expect(await reminders(orderId)).toEqual([
      {
        actor: `staff:${staff.id}`,
        clubId,
        data: expect.objectContaining({ channel: "webhook" }) as unknown,
      },
    ]);
    const second = await sendAbandonedReminderAction(orderId);
    expect(second).toEqual({ ok: false, outcome: "reminded_recently" });
    expect(post).toHaveBeenCalledTimes(1);
    expect(await reminders(orderId)).toHaveLength(1);
  });

  it("نداءات متزامنة للطلب نفسه: إرسال واحد وسطر واحد، والبقية reminded_recently", async () => {
    // البوابة تتأخر ليتداخل النداءان فعلًا: بلا القفل يمرّ الفحصان قبل أي سطر تدقيق
    post.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, GATEWAY_DELAY_MS));
      return { kind: "accepted", status: 200 };
    });
    const calls = Array.from({ length: PARALLEL_CALLS }, () =>
      sendAbandonedReminderAction(orderId),
    );
    const outcomes = (await Promise.all(calls)).map((result) => result.outcome).sort();
    expect(outcomes).toEqual([
      "reminded",
      ...Array<string>(PARALLEL_CALLS - 1).fill("reminded_recently"),
    ]);
    expect(post).toHaveBeenCalledTimes(1);
    expect(await reminders(orderId)).toHaveLength(1);
  });

  it("التهدئة للطلب نفسه وحده: طلب آخر يُذكَّر", async () => {
    await sendAbandonedReminderAction(orderId);
    const other = await sendAbandonedReminderAction(otherOrderId);
    expect(other).toEqual({ ok: true, outcome: "reminded" });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it.each([
    { label: "قبل انقضائها بدقيقة: محجوب", minutes: -1, outcome: "reminded_recently", rows: 1 },
    { label: "بعد انقضائها بدقيقة: يُرسل", minutes: 1, outcome: "reminded", rows: 2 },
  ])("حدّ المدة، $label", async ({ minutes, outcome, rows }) => {
    await sendAbandonedReminderAction(orderId);
    const elapsedMs = REMINDER_COOLDOWN_HOURS * MS_PER_HOUR + minutes * 60_000;
    // سجل التدقيق لا يُعدَّل، فالساعة هي التي تتقدم: التاريخ وحده، ومؤقتات الاتصال بالقاعدة حقيقية
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + elapsedMs);
    const result = await sendAbandonedReminderAction(orderId).finally(() => vi.useRealTimers());
    expect(result.outcome).toBe(outcome);
    expect(await reminders(orderId)).toHaveLength(rows);
  });

  it("كشف الرقم لواتساب لا يبدأ التهدئة: سطره ليس تذكيرًا آليًا", async () => {
    await db.auditLog.create({
      data: {
        clubId,
        entityType: "order",
        entityId: orderId,
        action: "order.recovery_phone_revealed",
        actor: `staff:${staff.id}`,
        data: {},
        createdAt: new Date(),
      },
    });
    expect(await sendAbandonedReminderAction(orderId)).toEqual({ ok: true, outcome: "reminded" });
  });
});
