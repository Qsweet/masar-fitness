import { randomBytes } from "node:crypto";
import { claimTrialPass, createDb, oldestClubId, type Db } from "@masar/db";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
} from "@masar/db/test-support";
import { parseSaudiMobile, trialPassCode, type StaffRole } from "@masar/domain";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffContext } from "../admin/session";

/**
 * «إلغاء التذكرة» على قاعدة حقيقية (القرار 162): الإجراء بحارسه الحقيقي والصفحة التي تعرضه. المستبدل قراءة
 * الترويسات والكوكي والبيئة وحدها.
 */
const KEY_BYTES = 32;
const NOT_FOUND = "NEXT_NOT_FOUND";
const TRIAL = { name: "خالد العتيبي", goal: "muscle", slot: "evening", locale: "ar" };
const CONTACT = { name: "سارة", mobile: "", interest: "rehab", message: "", locale: "ar" };
const RESET_LABEL = "إلغاء التذكرة";

const state = vi.hoisted(() => ({
  key: null as Uint8Array | null,
  current: null as StaffContext | null,
}));
let db: Db;
let clubA = "";
let clubB = "";

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({
  getEnv: () => ({ ADMIN_SECRET_KEY: state.key, SITE_URL: "http://127.0.0.1:3100" }),
}));
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed: () => false }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": "203.0.113.30" })),
}));
vi.mock("@/server/admin/flag", () => ({ isAdminEnabled: () => true }));
vi.mock("@/server/admin/session", () => ({
  currentStaffSession: () => Promise.resolve(state.current),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error(NOT_FOUND);
  },
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
}));

const { requestTrialPassAction, saveContactLeadAction } = await import("./actions");
const { resetTrialPassAction } = await import("../admin/actions/sales-leads");
const { default: LeadsPage } = await import("@/app/admin/(panel)/sales/leads/page");

function leads(clubId = clubA) {
  return db.leadRequest.findMany({ where: { clubId }, orderBy: { createdAt: "asc" } });
}

async function actAs(role: StaffRole, clubId = clubA): Promise<void> {
  const { id } = await createTestStaff(db, clubId, { role });
  state.current = { staff: { id, clubId, role }, stage: "full" } as StaffContext;
}

function resets() {
  return db.auditLog.findMany({ where: { action: "lead_trial_reset" } });
}

/** إرسال نموذج «إلغاء التذكرة»: الإجراء الحقيقي بحارسه؛ `confirm` خانة التأكيد. */
function reset(leadId: string, confirm: string | null = "yes") {
  const form = new FormData();
  form.set("leadId", leadId);
  if (confirm !== null) {
    form.set("confirm", confirm);
  }
  return resetTrialPassAction({ error: null }, form);
}

const request = () => requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  // نادي الموقع العام هو الأقدم في القاعدة (`oldestClubId`)
  const created = await createTestClub(db);
  clubA = (await oldestClubId(db)) ?? created;
  clubB = await createTestClub(db);
});

beforeEach(async () => {
  state.key = new Uint8Array(randomBytes(KEY_BYTES));
  state.current = null;
  await db.leadRequest.deleteMany();
  await db.$executeRaw`TRUNCATE audit_logs`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("إلغاء تذكرة تجربة من اللوحة", () => {
  it.each(["owner", "manager"] as const)(
    "%s: يحذف الصف بسطر تدقيق بلا اسم ولا جوال كامل، والجوال يطلب تذكرة جديدة",
    async (role) => {
      expect(await request()).toMatchObject({ status: "issued" });
      expect(await request()).toMatchObject({ status: "existing" });
      const [lead] = await leads();
      await actAs(role);
      expect(await reset(lead?.id ?? "")).toEqual({ error: null });
      expect(await leads()).toEqual([]);
      const lines = await resets();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({
        clubId: clubA,
        entityType: "club",
        actor: `staff:${state.current?.staff.id ?? ""}`,
      });
      expect(lines[0]?.data).toEqual({
        leadId: lead?.id,
        kind: "trial",
        numberMask: "+966•••••4567",
        createdAt: lead?.createdAt.toISOString(),
      });
      expect(JSON.stringify(lines)).not.toMatch(/خالد|551234567/);
      expect(await request()).toMatchObject({ status: "issued" });
      expect(await leads()).toHaveLength(1);
    },
  );

  it("بلا خانة التأكيد: لا حذف ولا سطر", async () => {
    await request();
    const [lead] = await leads();
    await actAs("owner");
    expect(await reset(lead?.id ?? "", null)).toEqual({ error: "lead.reset_unconfirmed" });
    expect(await reset(lead?.id ?? "", "no")).toEqual({ error: "lead.reset_unconfirmed" });
    expect(await reset("not-a-uuid")).toEqual({ error: "sales.invalid_request" });
    expect(await leads()).toHaveLength(1);
    expect(await resets()).toEqual([]);
  });

  it.each(["sales", "editor"] as const)("%s: الحارس يرد 404 ولا حذف", async (role) => {
    await request();
    const [lead] = await leads();
    await actAs(role);
    await expect(reset(lead?.id ?? "")).rejects.toThrow(NOT_FOUND);
    state.current = null;
    await expect(reset(lead?.id ?? "")).rejects.toThrow(/NEXT_REDIRECT/);
    expect(await leads()).toHaveLength(1);
    expect(await resets()).toEqual([]);
  });

  it("تذكرة نادٍ آخر أو استفسار: `lead.not_found` بلا حذف ولا سطر", async () => {
    const parsed = parseSaudiMobile("0540004567");
    if (!parsed.ok) throw new Error("جوال اختبار غير صالح");
    const foreign = await claimTrialPass(db, {
      clubId: clubB,
      name: "عميل النادي الآخر",
      mobile: parsed.value,
      goal: "recovery",
      slot: "morning",
      locale: "ar",
      code: trialPassCode(parsed.value),
      now: new Date(),
    });
    await saveContactLeadAction(CONTACT);
    const [contact] = await leads();
    await actAs("owner");
    expect(await reset(foreign.id)).toEqual({ error: "lead.not_found" });
    expect(await reset(contact?.id ?? "")).toEqual({ error: "lead.not_found" });
    expect(await db.leadRequest.count()).toBe(2);
    expect(await resets()).toEqual([]);
  });

  it("الصفحة تعرض الإلغاء للمدير على صف التجربة وحده، ولا تعرضه للمبيعات", async () => {
    await request();
    await saveContactLeadAction(CONTACT);
    const open = async () =>
      renderToStaticMarkup(await LeadsPage({ searchParams: Promise.resolve({}) }));
    await actAs("manager");
    const forManager = await open();
    const [trial] = (await leads()).filter((row) => row.kind === "trial");
    expect(forManager.split(RESET_LABEL).length - 1).toBe(1);
    expect(forManager).toContain(`name="leadId" value="${trial?.id ?? ""}"`);
    expect(forManager).toContain("أؤكد إلغاء تذكرة خالد العتيبي");
    await actAs("sales");
    const forSales = await open();
    expect(forSales).not.toContain(RESET_LABEL);
    expect(forSales).not.toContain('name="leadId"');
  });
});
