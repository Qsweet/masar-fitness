import { createDb, submitComplaint, type Db } from "@masar/db";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
} from "@masar/db/test-support";
import { STAFF_ROLES, type SaudiMobile, type StaffRole } from "@masar/domain";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffContext } from "../admin/session";

/**
 * صفحات الشكاوى في اللوحة وأفعالها على قاعدة حقيقية بحارسها الحقيقي (القرار 185). المستبدل الجلسة والبيئة وحدهما.
 */
const HOUR_MS = 3_600_000;
const NOT_FOUND = "NEXT_NOT_FOUND";
const SECRET = "نص شكوى سري جدًا";
const COMPLAINT = {
  category: "coaches",
  description: SECRET,
  name: "خالد المشتكي",
  mobile: "+966551234567" as SaudiMobile,
  email: "khalid@example.test",
  relatedNumber: "MW-77",
  locale: "ar",
} as const;

const state = vi.hoisted(() => ({
  enabled: true,
  staff: null as StaffContext | null,
  revalidate: vi.fn(),
}));
let db: Db;
let clubId = "";
let otherClubId = "";

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({
  getEnv: () => ({
    ADMIN_SECRET_KEY: null,
    COMPLAINTS_ENABLED: state.enabled,
    SITE_URL: "http://127.0.0.1:3100",
  }),
}));
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed: () => false }));
vi.mock("@/server/admin/flag", () => ({ isAdminEnabled: () => true }));
vi.mock("@/server/admin/session", () => ({
  currentStaffSession: () => Promise.resolve(state.staff),
}));
vi.mock("next/cache", () => ({ revalidatePath: state.revalidate }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  notFound: () => {
    throw new Error(NOT_FOUND);
  },
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
}));

const desk = await import("../admin/actions/complaints");
const { default: ListPage } = await import("@/app/admin/(panel)/complaints/page");
const { default: DetailPage } = await import("@/app/admin/(panel)/complaints/[id]/page");
const { default: SummaryPage } = await import("@/app/admin/(panel)/complaints/summary/page");

type Fields = Readonly<Record<string, string>>;

function formOf(fields: Fields): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    form.set(name, value);
  }
  return form;
}

const stored = () => db.complaint.findMany({ where: { clubId }, orderBy: { createdAt: "asc" } });
const html = async (page: Promise<ReactElement>) => renderToStaticMarkup(await page);
const list = (query: Fields = {}) =>
  html(ListPage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) }));
const summary = () =>
  html(SummaryPage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) }));
const detail = (id: string) =>
  html(DetailPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
const act = (action: typeof desk.moveComplaintAction, fields: Fields) =>
  action({ error: null }, formOf(fields));

async function actAs(role: StaffRole, club = clubId): Promise<string> {
  const { id } = await createTestStaff(db, club, { role });
  state.staff = { staff: { id, clubId: club, role }, stage: "full" } as StaffContext;
  return id;
}

async function received(change: { readonly now?: Date; readonly description?: string } = {}) {
  const now = change.now ?? new Date();
  const reference = await submitComplaint(
    db,
    { ...COMPLAINT, ...change, clubId, now },
    { limit: 100, since: now },
  );
  return db.complaint.findUniqueOrThrow({ where: { reference: reference ?? "" } });
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  otherClubId = await createTestClub(db);
});
beforeEach(async () => {
  state.enabled = true;
  state.staff = null;
  await db.complaint.deleteMany();
  await db.$executeRaw`TRUNCATE audit_logs`;
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("اللوحة", () => {
  it("العلم مغلق: الصفحات والأفعال 404 بلا كتابة، ولو للمالك", async () => {
    const { id } = await received();
    await actAs("owner");
    state.enabled = false;
    for (const page of [list, () => detail(id), summary]) {
      await expect(page()).rejects.toThrow(NOT_FOUND);
    }
    await expect(
      act(desk.moveComplaintAction, { complaintId: id, revision: "0", status: "closed" }),
    ).rejects.toThrow(NOT_FOUND);
    expect(await stored()).toMatchObject([{ status: "new" }]);
  });

  const actions = [
    desk.moveComplaintAction,
    desk.prioritizeComplaintAction,
    desk.assignComplaintAction,
    desk.respondComplaintAction,
    desk.addComplaintNoteAction,
  ];

  it("المالك والمدير وحدهما: المبيعات والمحرر 404 في كل صفحة وكل فعل", async () => {
    const { id } = await received();
    for (const role of STAFF_ROLES) {
      await actAs(role);
      if (role === "owner" || role === "manager") {
        expect(await list()).toContain("خالد المشتكي");
        expect(await detail(id)).toContain(SECRET);
        expect(await summary()).toContain("شكوى على المدربين");
        continue;
      }
      for (const page of [list, () => detail(id), summary]) {
        await expect(page(), role).rejects.toThrow(NOT_FOUND);
      }
      for (const action of actions) {
        const fields = { complaintId: id, revision: "0", status: "closed", note: "x" };
        await expect(act(action, fields), role).rejects.toThrow(NOT_FOUND);
      }
    }
    expect(await stored()).toMatchObject([{ status: "new", revision: 0 }]);
    expect(await db.complaintNote.count()).toBe(0);
  });

  it("القائمة بلا نص ولا جوال ولا بريد، والبحث بالرقم، والمتأخرة معلَّمة", async () => {
    const { reference } = await received();
    await actAs("manager");
    const page = await list();
    for (const secret of [SECRET, "551234567", "khalid@example.test"]) {
      expect(page).not.toContain(secret);
    }
    expect(await list({ reply: "overdue" })).toContain("لا شكاوى هنا");
    await received({ now: new Date(Date.now() - 25 * HOUR_MS), description: "أقدم" });
    expect(await list({ reply: "overdue" })).toContain("تجاوزت 24 ساعة");
    expect(await list({ ref: reference.toLowerCase() })).toContain("خالد المشتكي");
    expect(await list({ ref: "لا رقم" })).toContain("لا شكاوى هنا");
    expect(await list({ department: "finance" })).toContain("لا شكاوى هنا");
  });

  it("الأفعال تُحفظ وتحوّل بتنبيهها، والنسخة القديمة والانتقال الممنوع يُرفضان بنصهما", async () => {
    const { id } = await received();
    const staffId = await actAs("owner");
    const target = async () => {
      const { revision } = await db.complaint.findUniqueOrThrow({ where: { id } });
      return { complaintId: id, revision: String(revision) };
    };
    const done = (notice: string) => `NEXT_REDIRECT /admin/complaints/${id}?done=${notice}`;
    const refused = { ...(await target()), status: "resolved" };
    expect(await act(desk.moveComplaintAction, refused)).toEqual({
      error: "complaint.move_not_allowed",
    });
    const stale = { ...(await target()), status: "closed" };
    await expect(
      act(desk.moveComplaintAction, { ...(await target()), status: "in_review" }),
    ).rejects.toThrow(done("complaint_moved"));
    expect(await act(desk.moveComplaintAction, stale)).toEqual({ error: "complaint.stale" });
    await expect(
      act(desk.assignComplaintAction, { ...(await target()), assigneeId: staffId }),
    ).rejects.toThrow(done("complaint_assigned"));
    await expect(
      act(desk.prioritizeComplaintAction, { ...(await target()), priority: "high" }),
    ).rejects.toThrow(done("complaint_prioritized"));
    await expect(act(desk.respondComplaintAction, await target())).rejects.toThrow(
      done("complaint_responded"),
    );
    await expect(
      act(desk.addComplaintNoteAction, { complaintId: id, note: "ملاحظة\r\nبسطرين" }),
    ).rejects.toThrow(done("complaint_noted"));
    expect(await act(desk.addComplaintNoteAction, { complaintId: id, note: " " })).toEqual({
      error: "complaint.note_invalid",
    });
    expect(await db.complaintNote.findFirst()).toMatchObject({ body: "ملاحظة\nبسطرين" });
    expect(await detail(id)).toContain("ملاحظة\nبسطرين");
    expect(await stored()).toMatchObject([
      { status: "in_review", priority: "high", assigneeId: staffId },
    ]);
  });

  it("إغلاق بلا رد: مرفوض بلا سبب، ثم معلَّم في القائمة ومعدود، والسبب ملاحظة", async () => {
    const { id } = await received();
    await actAs("manager");
    const close = { complaintId: id, revision: "0", status: "closed" };
    expect(await act(desk.moveComplaintAction, { ...close, reason: " " })).toEqual({
      error: "complaint.reason_required",
    });
    expect(await detail(id)).toContain('name="reason"');
    await expect(
      act(desk.moveComplaintAction, { ...close, reason: "رسالة مزعجة" }),
    ).rejects.toThrow("complaint_moved");
    expect(state.revalidate).toHaveBeenCalledWith("/admin", "layout");
    expect(await list({ reply: "unanswered" })).toContain("بلا رد مسجَّل");
    expect(await list({ reply: "overdue" })).toContain("لا شكاوى هنا");
    expect(await detail(id)).toContain("رسالة مزعجة");
    expect(await summary()).toContain("انتهت بلا رد");
  });

  it("حقول مصنوعة تُرفض، وشكوى نادٍ آخر 404 ولا تُعدَّل", async () => {
    const { id } = await received();
    await actAs("owner");
    const base = { complaintId: id, revision: "0" };
    const forged: [typeof desk.moveComplaintAction, Fields][] = [
      [desk.moveComplaintAction, { ...base, status: "deleted" }],
      [desk.prioritizeComplaintAction, { ...base, priority: "x" }],
      [desk.assignComplaintAction, { ...base, assigneeId: "x" }],
      [desk.assignComplaintAction, base],
      [desk.respondComplaintAction, { complaintId: "x", revision: "0" }],
      [desk.addComplaintNoteAction, { complaintId: "x", note: "x" }],
    ];
    for (const [action, fields] of forged) {
      expect(await act(action, fields)).toEqual({ error: "complaint.invalid_request" });
    }
    await actAs("owner", otherClubId);
    await expect(detail(id)).rejects.toThrow(NOT_FOUND);
    expect(await act(desk.moveComplaintAction, { ...base, status: "closed" })).toEqual({
      error: "complaint.not_found",
    });
    expect(await stored()).toMatchObject([{ status: "new" }]);
  });
});
