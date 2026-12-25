import { randomBytes } from "node:crypto";
import { claimTrialPass, createDb, oldestClubId, type Db } from "@masar/db";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
} from "@masar/db/test-support";
import { parseSaudiMobile, trialPassCode, type StaffRole } from "@masar/domain";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffContext } from "../admin/session";

/**
 * صفحة «طلبات الزوار» على قاعدة حقيقية (القرار 162؛ الإجراءان العامّان في `leads.integration.test.ts`): الصفحة
 * بحارسها الحقيقي. المستبدل قراءة الترويسات والكوكي والبيئة وحدها. كل اختبار بمفتاح بصمة جديد، فعدّاداته
 * فارغة دون لمس عدّادات غيره.
 */
const KEY_BYTES = 32;
const NOT_FOUND = "NEXT_NOT_FOUND";
const TRIAL = { name: "خالد العتيبي", goal: "muscle", slot: "evening", locale: "ar" };
const CONTACT = { name: "سارة", mobile: "", interest: "rehab", message: "", locale: "ar" };

const state = vi.hoisted(() => ({
  key: null as Uint8Array | null,
  dbDown: false,
  ip: "203.0.113.10",
  current: null as StaffContext | null,
}));
let db: Db;
let clubA = "";
let clubB = "";

vi.mock("@/server/db", () => ({
  getDb: () => {
    if (state.dbDown) throw new Error("database unreachable");
    return db;
  },
}));
vi.mock("@/server/env", () => ({
  getEnv: () => ({ ADMIN_SECRET_KEY: state.key, SITE_URL: "http://127.0.0.1:3100" }),
}));
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed: () => false }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": state.ip })),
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
const { revealPhoneAction } = await import("../admin/actions/sales-customers");
const { default: LeadsPage } = await import("@/app/admin/(panel)/sales/leads/page");

const html = (element: ReactElement) => renderToStaticMarkup(element);
const open = (query: Record<string, string> = {}) =>
  LeadsPage({ searchParams: Promise.resolve(query) });

function leads(clubId = clubA) {
  return db.leadRequest.findMany({ where: { clubId }, orderBy: { createdAt: "asc" } });
}

async function actAs(role: StaffRole, clubId = clubA): Promise<void> {
  const { id } = await createTestStaff(db, clubId, { role });
  state.current = { staff: { id, clubId, role }, stage: "full" } as StaffContext;
}

function leadsViewed() {
  return db.auditLog.findMany({ where: { action: "leads_viewed" } });
}

function reveals() {
  return db.auditLog.findMany({ where: { action: "lead_phone_revealed" } });
}

/** ضغطة «اكشف الجوال» في صف: الإجراء الحقيقي بحارسه. */
function reveal(leadId: string) {
  const form = new FormData();
  form.set("source", "lead");
  form.set("id", leadId);
  return revealPhoneAction({ error: null, phone: null }, form);
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  // نادي الموقع العام هو الأقدم في القاعدة (`oldestClubId`): قد يسبق نادي الاختبار نادٍ تركه ملف آخر
  const created = await createTestClub(db);
  clubA = (await oldestClubId(db)) ?? created;
  clubB = await createTestClub(db);
});

beforeEach(async () => {
  state.key = new Uint8Array(randomBytes(KEY_BYTES));
  state.dbDown = false;
  state.ip = "203.0.113.10";
  state.current = null;
  await db.leadRequest.deleteMany();
  await db.$executeRaw`TRUNCATE audit_logs`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("صفحة اللوحة", () => {
  const phone = (typed: string) => {
    const parsed = parseSaudiMobile(typed);
    if (!parsed.ok) throw new Error("جوال اختبار غير صالح");
    return parsed.value;
  };

  async function seed(): Promise<void> {
    await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });
    await saveContactLeadAction({ ...CONTACT, message: "استفسار النادي الأول" });
    const other = phone("0540004567");
    await claimTrialPass(db, {
      clubId: clubB,
      name: "عميل النادي الآخر",
      mobile: other,
      goal: "recovery",
      slot: "morning",
      locale: "ar",
      code: trialPassCode(other),
      now: new Date(),
    });
  }

  it.each(["owner", "manager", "sales"] as const)(
    "%s يرى طلبات ناديه بجوال مقنَّع وزر كشف لكل صف، ولا شيء من نادٍ آخر",
    async (role) => {
      await seed();
      await actAs(role);
      const page = html(await open());
      expect(page).toContain("خالد العتيبي");
      expect(page).toContain("+966•••••4567");
      expect(page).toContain("MSR-DAY-4567");
      expect(page).toContain("صالحة حتى");
      expect(page).toContain("1 إلى 2 من 2");
      // رابط «من كشف جوال هذا الطلب» لمن يقرأ سجل التدقيق وحده
      expect(page.includes("/admin/audit?lead=")).toBe(role !== "sales");
      expect(page).toContain("استفسار النادي الأول");
      expect(page).not.toContain("551234567");
      expect(page).not.toContain("عميل النادي الآخر");
      expect(page).not.toContain("540004567");
      const [trial] = await leads();
      expect(page).toContain(`name="source" value="lead"`);
      expect(page).toContain(`name="id" value="${trial?.id ?? ""}"`);
      // فتح القائمة لا يكشف رقمًا: لا سطر كشف
      expect(await reveals()).toEqual([]);
    },
  );

  it("الكشف صفًّا صفًّا: الرقم يرجع وسطر تدقيق يسمّي الطلب والموظف", async () => {
    await seed();
    await actAs("sales");
    const [trial] = await leads();
    expect(await reveal(trial?.id ?? "")).toEqual({ error: null, phone: "+966551234567" });
    const lines = await reveals();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      clubId: clubA,
      actor: `staff:${state.current?.staff.id ?? ""}`,
      data: { leadId: trial?.id, kind: "trial" },
    });
    expect(JSON.stringify(lines)).not.toMatch(/خالد|551234567/);
  });

  it("طلب نادٍ آخر لا يُكشف ولا يُسجَّل، ولا طلب بلا جوال ولا معرّف مشوَّه", async () => {
    await seed();
    await actAs("owner");
    const [foreign] = await leads(clubB);
    expect(await reveal(foreign?.id ?? "")).toEqual({ error: "lead.not_found", phone: null });
    const noMobile = (await leads()).find((row) => row.mobile === null);
    expect(await reveal(noMobile?.id ?? "")).toEqual({ error: "lead.not_found", phone: null });
    expect(await reveal("not-a-uuid")).toEqual({ error: "sales.invalid_request", phone: null });
    expect(await reveals()).toEqual([]);
  });

  it("بلا `customers.reveal_phone`: الحارس يرد 404 ولا سطر", async () => {
    await seed();
    const [trial] = await leads();
    await actAs("editor");
    await expect(reveal(trial?.id ?? "")).rejects.toThrow(NOT_FOUND);
    state.current = null;
    await expect(reveal(trial?.id ?? "")).rejects.toThrow(/NEXT_REDIRECT/);
    expect(await reveals()).toEqual([]);
  });

  it("تذكرة انتهت تظهر منتهية، والصفحة الثانية تعرض ما بعد الخمسين", async () => {
    await seed();
    await db.$executeRaw`
      UPDATE lead_requests SET created_at = created_at - interval '8 days',
        trial_expires_at = trial_expires_at - interval '8 days' WHERE kind = 'trial'`;
    await db.$executeRaw`
      INSERT INTO lead_requests (id, club_id, kind, name, locale, interest, created_at)
      SELECT gen_random_uuid(), ${clubA}::uuid, 'contact', 'زائر ' || n, 'ar', 'rehab',
        now() - make_interval(mins => n)
      FROM generate_series(1, 50) AS n`;
    await actAs("sales");
    const first = html(await open());
    expect(first).toContain("1 إلى 50 من 52");
    expect(first).not.toContain("خالد العتيبي");
    expect(first).toContain("/admin/sales/leads?page=2");
    const second = html(await open({ page: "2" }));
    expect(second).toContain("51 إلى 52 من 52");
    expect(second).toContain("خالد العتيبي");
    expect(second).toMatch(/انتهت \d/);
    expect(second).not.toContain("صالحة حتى");
  });

  it("البحث بالرمز لا يعبر الأندية: الرمز نفسه في نادٍ آخر لا يظهر", async () => {
    await seed();
    await actAs("sales");
    const page = html(await open({ code: "msr-day-4567" }));
    expect(page).toContain("خالد العتيبي");
    expect(page).not.toContain("عميل النادي الآخر");
    expect(page).not.toContain("استفسار النادي الأول");
    await actAs("sales", clubB);
    const other = html(await open({ code: "MSR-DAY-4567" }));
    expect(other).toContain("عميل النادي الآخر");
    expect(other).not.toContain("خالد العتيبي");
  });

  it("كل فتح سطر تدقيق بالعدد وحده، بلا اسم ولا جوال", async () => {
    await seed();
    await actAs("manager");
    await open();
    const lines = await leadsViewed();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ clubId: clubA, entityType: "club", data: { count: 2 } });
    expect(JSON.stringify(lines)).not.toMatch(/خالد|551234567/);
  });

  it("المحرر 404، وبلا جلسة تحويل إلى الدخول، ولا سطر ولا قراءة", async () => {
    await seed();
    await actAs("editor");
    await expect(open()).rejects.toThrow(NOT_FOUND);
    state.current = null;
    await expect(open()).rejects.toThrow(/NEXT_REDIRECT/);
    expect(await leadsViewed()).toEqual([]);
  });
});
