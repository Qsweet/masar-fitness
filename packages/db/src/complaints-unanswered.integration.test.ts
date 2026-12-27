/** الشكوى التي انتهت بلا رد مسجَّل، وعدّاد القائمة الجانبية (القرار 185)، على PostgreSQL حقيقي. */
import { parseSaudiMobile, type SaudiMobile } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  countComplaintsWaiting,
  createDb,
  listComplaints,
  moveComplaint,
  openComplaint,
  recordComplaintResponse,
  staffActor,
  submitComplaint,
  type ComplaintInput,
  type ComplaintMove,
  type ComplaintReader,
  type Db,
} from "./index";
import { createTestClub, resetCommerceTables, TEST_NOW } from "./test-support";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
  throw new Error("اختبارات التكامل تحتاج DATABASE_URL لقاعدة اختبار مُرحَّلة (docs/TESTING.md)");
}

const HOUR_MS = 3_600_000;
const SECRET = "نص شكوى سري للاختبار";
const CAP = { limit: 100, since: new Date(TEST_NOW.getTime() - 48 * HOUR_MS) };
const PAGE = { limit: 50, offset: 0 };
const later = (hours: number) => new Date(TEST_NOW.getTime() + hours * HOUR_MS);

function mobile(typed: string): SaudiMobile {
  const parsed = parseSaudiMobile(typed);
  if (!parsed.ok) {
    throw parsed.error;
  }
  return parsed.value;
}
const MOBILE = mobile("0511111111");

let db: Db;
let clubId: string;
let owner: TestStaff;
let reader: ComplaintReader;

const input = (change: Partial<ComplaintInput> = {}): ComplaintInput => ({
  clubId,
  category: "staff",
  description: SECRET,
  name: "عميل اختبار",
  mobile: MOBILE,
  email: "client@example.test",
  relatedNumber: "MW-1",
  locale: "ar",
  now: TEST_NOW,
  ...change,
});

/** بسبب مكتوب افتراضيًا: معظم الاختبارات تنهي شكوى بلا رد. */
const move = (to: ComplaintMove["to"], reason: string | null = "سبب داخلي"): ComplaintMove => ({
  to,
  authorId: owner.id,
  reason,
});

async function submitted(change: Partial<ComplaintInput> = {}) {
  const reference = await submitComplaint(db, input(change), CAP);
  if (reference === null) {
    throw new Error("cap reached");
  }
  const { id } = await db.complaint.findUniqueOrThrow({ where: { reference } });
  return { id, reference };
}
const target = async (id: string) => ({
  id,
  revision: (await db.complaint.findUniqueOrThrow({ where: { id } })).revision,
});
const audits = (action: string) => db.auditLog.findMany({ where: { clubId, action } });
const reasonOf = (result: { ok: boolean; error?: { reason: string } }) => result.error?.reason;

beforeAll(() => {
  db = createDb(url);
});
beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  owner = await createTestStaff(db, clubId, { displayName: "المالك" });
  reader = { clubId, actor: staffActor(owner.id), now: later(1) };
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("انتهت بلا رد", () => {
  it("إنهاء بلا رد مسجَّل: مرفوض بلا سبب، وبسببه ملاحظة، ويبقى معدودًا ومصفًّى", async () => {
    const { id } = await submitted({ now: later(-30) });
    await moveComplaint(db, reader, await target(id), move("in_review", null));
    for (const to of ["resolved", "closed"] as const) {
      expect(reasonOf(await moveComplaint(db, reader, await target(id), move(to, null)))).toBe(
        "complaint.reason_required",
      );
    }
    const total = async (reply: "overdue" | "unanswered") =>
      (await listComplaints(db, reader, { ...PAGE, reply })).total;
    expect([await total("overdue"), await total("unanswered")]).toEqual([1, 0]);
    const reason = "رسالة مزعجة مكررة";
    expect((await moveComplaint(db, reader, await target(id), move("closed", reason))).ok).toBe(
      true,
    );
    expect([await total("overdue"), await total("unanswered")]).toEqual([0, 1]);
    expect((await openComplaint(db, reader, id))?.notes).toMatchObject([
      { body: reason, authorName: "المالك" },
    ]);
    const closing = (await audits("complaint_moved")).find((row) => row.toState === "closed");
    expect(closing?.data).toEqual({ complaintId: id, withoutReply: true });
    expect(JSON.stringify(await db.auditLog.findMany({ where: { clubId } }))).not.toContain(reason);
  });

  it("بعد تسجيل الرد: الإنهاء بلا سبب، ولا يُعدّ بلا رد", async () => {
    const { id } = await submitted();
    await recordComplaintResponse(db, reader, await target(id));
    expect((await moveComplaint(db, reader, await target(id), move("closed", null))).ok).toBe(true);
    expect((await listComplaints(db, reader, { ...PAGE, reply: "unanswered" })).total).toBe(0);
    expect(await db.complaintNote.count({ where: { complaintId: id } })).toBe(0);
  });

  it("عدّاد القائمة: الجديدة والمتأخرة في النادي وحده، كل شكوى مرة", async () => {
    const waiting = () => countComplaintsWaiting(db, clubId, reader.now);
    const { id } = await submitted();
    const late = await submitted({ description: "متأخرة", now: later(-30) });
    await submitted({ clubId: await createTestClub(db) });
    expect(await waiting()).toBe(2);
    await moveComplaint(db, reader, await target(id), move("in_review"));
    await moveComplaint(db, reader, await target(late.id), move("in_review"));
    expect(await waiting()).toBe(1);
    await recordComplaintResponse(db, reader, await target(late.id));
    expect(await waiting()).toBe(0);
  });
});
