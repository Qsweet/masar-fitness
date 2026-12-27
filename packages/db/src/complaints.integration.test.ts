/** الشكاوى والاقتراحات (القرار 185) على PostgreSQL حقيقي: الحفظ والتكرار والسقف، والحالة، والمعالجة، والتزامن، والتدقيق. */
import { parseSaudiMobile, type SaudiMobile } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComplaintNote,
  assignComplaint,
  countComplaints,
  createDb,
  findComplaintProgress,
  listComplaintAssignees,
  listComplaints,
  moveComplaint,
  openComplaint,
  prioritizeComplaint,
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

describe("الإرسال والمتابعة", () => {
  it("يحفظ برقم مرجعي عشوائي، والتدقيق بلا نص ولا اسم ولا جوال", async () => {
    const first = await submitted();
    const second = await submitted({ description: "شكوى أخرى" });
    expect(first.reference).toMatch(/^CMP(-[0-9A-Z]{4}){3}$/);
    expect(second.reference).not.toBe(first.reference);
    const rows = await audits("complaint_submitted");
    expect(rows.map((row) => row.data)).toContainEqual({ complaintId: first.id });
    expect(rows.every((row) => row.actor === "customer")).toBe(true);
  });

  it("إرسالان متزامنان للنموذج نفسه صف واحد برقم واحد، وبعد عشر دقائق شكوى جديدة", async () => {
    const [one, two] = await Promise.all([
      submitComplaint(db, input(), CAP),
      submitComplaint(db, input(), CAP),
    ]);
    expect(one).toBe(two);
    expect(await db.complaint.count({ where: { clubId } })).toBe(1);
    expect(await submitComplaint(db, input({ now: later(1) }), CAP)).not.toBe(one);
  });

  it("السقف لا يتجاوزه إرسال متزامن، ولا يُكتب شيء بعده", async () => {
    const cap = { ...CAP, limit: 2 };
    const results = await Promise.all(
      [1, 2, 3, 4].map((n) => submitComplaint(db, input({ description: `نص ${String(n)}` }), cap)),
    );
    expect(results.filter((reference) => reference !== null)).toHaveLength(2);
    expect(await db.complaint.count({ where: { clubId } })).toBe(2);
    expect(await audits("complaint_submitted")).toHaveLength(2);
  });

  it("الحالة بالرقم والجوال معًا، بلا تصنيف ولا نص؛ وكل خطأ null واحد", async () => {
    const { reference } = await submitted();
    const other = await createTestClub(db);
    const key = { clubId, reference, mobile: MOBILE };
    expect(await findComplaintProgress(db, key)).toEqual({
      status: "new",
      createdAt: TEST_NOW,
      statusChangedAt: TEST_NOW,
    });
    const wrong = [
      { ...key, mobile: mobile("0522222222") },
      { ...key, reference: "CMP-0000-0000-0000" },
      { ...key, clubId: other },
    ];
    for (const probe of wrong) {
      expect(await findComplaintProgress(db, probe)).toBeNull();
    }
  });
});

describe("القراءة من اللوحة", () => {
  it("القائمة بلا نص ولا جوال ولا بريد، والمرشحات تعمل، وكل قراءة سطر تدقيق", async () => {
    const staff = await submitted();
    await submitted({ category: "pool", description: "المسبح", now: later(-30) });
    const all = await listComplaints(db, reader, PAGE);
    expect(all.total).toBe(2);
    const shown = JSON.stringify(all.rows);
    for (const secret of [SECRET, MOBILE, "client@example.test", "MW-1"]) {
      expect(shown).not.toContain(secret);
    }
    const only = async (filter: object) =>
      (await listComplaints(db, reader, { ...PAGE, ...filter })).rows.map((row) => row.category);
    expect(await only({ department: "management" })).toEqual(["staff"]);
    expect(await only({ category: "pool" })).toEqual(["pool"]);
    expect(await only({ reply: "overdue" })).toEqual(["pool"]);
    expect(await only({ reference: staff.reference })).toEqual(["staff"]);
    expect(await only({ status: "closed" })).toEqual([]);
    expect((await audits("complaints_viewed"))[0]?.data).toEqual({ count: 2 });
  });

  it("الشكوى كاملة لنادي الموظف وحده؛ ونادٍ آخر لا يرى ولا يكتب", async () => {
    const { id } = await submitted();
    const otherClub = await createTestClub(db);
    const stranger = await createTestStaff(db, otherClub);
    const foreign = { clubId: otherClub, actor: staffActor(stranger.id), now: later(1) };
    expect(await openComplaint(db, foreign, id)).toBeNull();
    expect((await listComplaints(db, foreign, PAGE)).total).toBe(0);
    expect(reasonOf(await moveComplaint(db, foreign, await target(id), move("in_review")))).toBe(
      "complaint.not_found",
    );
    const note = { complaintId: id, authorId: stranger.id, body: "x" };
    expect(reasonOf(await addComplaintNote(db, foreign, note))).toBe("complaint.not_found");
    expect(await openComplaint(db, reader, id)).toMatchObject({
      description: SECRET,
      mobile: MOBILE,
      notes: [],
    });
    expect((await audits("complaint_viewed")).map((row) => row.data)).toEqual([
      { complaintId: id },
    ]);
  });

  it("الأعداد حسب التصنيف والفترة", async () => {
    const { id } = await submitted();
    await submitted({ description: "متأخرة", now: later(-30) });
    await submitted({ description: "قديمة", now: later(-24 * 40) });
    await moveComplaint(db, reader, await target(id), move("closed"));
    const counts = await countComplaints(db, clubId, later(-24 * 30), later(1));
    expect(counts.find((row) => row.category === "staff")).toEqual({
      category: "staff",
      total: 2,
      open: 1,
      overdue: 1,
      unanswered: 1,
    });
    expect(counts.filter((row) => row.total === 0)).toHaveLength(9);
  });
});

describe("المعالجة", () => {
  it("الانتقال المسموح وحده، والحالة والتاريخ يظهران لصاحبها", async () => {
    const { id, reference } = await submitted();
    expect(reasonOf(await moveComplaint(db, reader, await target(id), move("resolved")))).toBe(
      "complaint.move_not_allowed",
    );
    expect((await moveComplaint(db, reader, await target(id), move("in_review"))).ok).toBe(true);
    expect((await moveComplaint(db, reader, await target(id), move("closed"))).ok).toBe(true);
    expect(reasonOf(await moveComplaint(db, reader, await target(id), move("in_progress")))).toBe(
      "complaint.move_not_allowed",
    );
    expect(await findComplaintProgress(db, { clubId, reference, mobile: MOBILE })).toEqual({
      status: "closed",
      createdAt: TEST_NOW,
      statusChangedAt: reader.now,
    });
    const moves = await audits("complaint_moved");
    expect(moves.map((row) => `${row.fromState ?? ""}>${row.toState ?? ""}`).sort()).toEqual([
      "in_review>closed",
      "new>in_review",
    ]);
  });

  it("موظفان على النسخة نفسها: ينجح واحد ويُطلب من الآخر التحديث", async () => {
    const { id } = await submitted();
    const seen = await target(id);
    const results = await Promise.all([
      moveComplaint(db, reader, seen, move("in_review")),
      moveComplaint(db, reader, seen, move("closed")),
      prioritizeComplaint(db, reader, seen, "urgent"),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => reasonOf(result) === "complaint.stale")).toHaveLength(2);
    expect((await target(id)).revision).toBe(1);
  });

  it("المسؤول موظف نشط في النادي بصلاحية الشكاوى وحده", async () => {
    const { id } = await submitted();
    const manager = await createTestStaff(db, clubId, { role: "manager" });
    const refused = [
      await createTestStaff(db, clubId, { role: "sales" }),
      await createTestStaff(db, clubId, { role: "editor" }),
      await createTestStaff(db, clubId, { role: "manager", status: "disabled" }),
      await createTestStaff(db, await createTestClub(db)),
    ];
    for (const staff of refused) {
      expect(reasonOf(await assignComplaint(db, reader, await target(id), staff.id))).toBe(
        "complaint.assignee_invalid",
      );
    }
    expect((await assignComplaint(db, reader, await target(id), manager.id)).ok).toBe(true);
    expect((await openComplaint(db, reader, id))?.assigneeId).toBe(manager.id);
    expect((await listComplaintAssignees(db, clubId)).map((staff) => staff.id).sort()).toEqual(
      [owner.id, manager.id].sort(),
    );
    expect((await assignComplaint(db, reader, await target(id), null)).ok).toBe(true);
  });

  it("الرد الأول مرة واحدة ويزيل علامة التأخر، والأولوية تُحفظ", async () => {
    const { id } = await submitted({ now: later(-30) });
    expect((await listComplaints(db, reader, { ...PAGE, reply: "overdue" })).total).toBe(1);
    expect((await recordComplaintResponse(db, reader, await target(id))).ok).toBe(true);
    expect(reasonOf(await recordComplaintResponse(db, reader, await target(id)))).toBe(
      "complaint.already_responded",
    );
    expect((await listComplaints(db, reader, { ...PAGE, reply: "overdue" })).total).toBe(0);
    await prioritizeComplaint(db, reader, await target(id), "urgent");
    const [row] = await audits("complaint_prioritized");
    expect(row?.data).toEqual({
      complaintId: id,
      priorityBefore: "normal",
      priorityAfter: "urgent",
    });
  });

  it("الملاحظة تظهر بكاتبها، ونصها ونص الشكوى خارج التدقيق كله", async () => {
    const { id } = await submitted();
    const body = "ملاحظة داخلية سرية";
    await addComplaintNote(db, reader, { complaintId: id, authorId: owner.id, body });
    expect((await openComplaint(db, reader, id))?.notes).toMatchObject([
      { body, authorName: "المالك" },
    ]);
    const all = JSON.stringify(await db.auditLog.findMany({ where: { clubId } }));
    expect(all).toContain("complaint_noted");
    for (const secret of [SECRET, body, MOBILE, "عميل اختبار", "client@example.test", "MW-1"]) {
      expect(all).not.toContain(secret);
    }
  });
});
