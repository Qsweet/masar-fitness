import { randomBytes } from "node:crypto";
import { createDb, oldestClubId, storeTrialLead, type Db } from "@masar/db";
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
import { LEAD_LIMITS } from "@/config/leads";
import type { StaffContext } from "../admin/session";

/**
 * طلبات الزوار على قاعدة حقيقية (القرار 162): الإجراءان العامّان بحدّهما المشترك الحقيقي، وصفحة اللوحة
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

describe("تذكرة التجربة", () => {
  it("الصف محفوظ في نادي الموقع حين يرجع الرمز", async () => {
    const result = await requestTrialPassAction({ ...TRIAL, mobile: "055 123 4567" });
    expect(result).toEqual({ ok: true, code: "MSR-DAY-4567" });
    expect(await leads()).toMatchObject([
      {
        kind: "trial",
        name: "خالد العتيبي",
        mobile: "+966551234567",
        trialGoal: "muscle",
        trialSlot: "evening",
        trialCode: "MSR-DAY-4567",
        locale: "ar",
      },
    ]);
    expect(await leads(clubB)).toEqual([]);
  });

  it("مدخل مرفوض لا يُحفظ ولا يأخذ رمزًا", async () => {
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "12345" })).toEqual({
      ok: false,
      reason: "mobile",
    });
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0551234567", goal: "x" })).toEqual({
      ok: false,
      reason: "input",
    });
    expect(await leads()).toEqual([]);
  });

  it("حد الجوال: ما بعده لا يُحفظ، والزائر يأخذ رمزه في كل مرة", async () => {
    const { limit } = LEAD_LIMITS.mobileWindow;
    for (let attempt = 0; attempt <= limit; attempt += 1) {
      const result = await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });
      expect(result).toEqual({ ok: true, code: "MSR-DAY-4567" });
    }
    expect(await leads()).toHaveLength(limit);
    // جوال آخر من العنوان نفسه ما زال ضمن حد العنوان
    await requestTrialPassAction({ ...TRIAL, mobile: "0559876543" });
    expect(await leads()).toHaveLength(limit + 1);
  });

  it("عطل القاعدة: الرمز يرجع ولا يُرمى خطأ", async () => {
    state.dbDown = true;
    const result = await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });
    expect(result).toEqual({ ok: true, code: "MSR-DAY-4567" });
    state.dbDown = false;
    expect(await leads()).toEqual([]);
  });

  it("بلا مفتاح بصمة: المحدِّد يفشل مغلقًا فلا يُحفظ صف، والزائر يكمل", async () => {
    state.key = null;
    const result = await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });
    expect(result).toEqual({ ok: true, code: "MSR-DAY-4567" });
    expect(await leads()).toEqual([]);
  });
});

describe("استفسار «تواصل معنا»", () => {
  it("يُحفظ قبل أن يعود الإجراء، ولا يرجع شيئًا للمتصفح", async () => {
    const lead = { ...CONTACT, mobile: "0559876543", message: "متى تبدأ الدورة؟" };
    await expect(saveContactLeadAction(lead)).resolves.toBeUndefined();
    expect(await leads()).toMatchObject([
      {
        kind: "contact",
        name: "سارة",
        mobile: "+966559876543",
        interest: "rehab",
        message: "متى تبدأ الدورة؟",
        trialCode: null,
      },
    ]);
  });

  it("حد العنوان: ما بعده لا يُحفظ، وعنوان آخر لا يتأثر", async () => {
    const { limit } = LEAD_LIMITS.ipWindow;
    for (let attempt = 0; attempt <= limit; attempt += 1) {
      await saveContactLeadAction(CONTACT);
    }
    expect(await leads()).toHaveLength(limit);
    state.ip = "198.51.100.20";
    await saveContactLeadAction(CONTACT);
    expect(await leads()).toHaveLength(limit + 1);
  });

  it("مدخل مرفوض أو عطل القاعدة: لا رمي ولا صف", async () => {
    await expect(
      saveContactLeadAction({ ...CONTACT, interest: "boxing" }),
    ).resolves.toBeUndefined();
    state.dbDown = true;
    await expect(saveContactLeadAction(CONTACT)).resolves.toBeUndefined();
    state.dbDown = false;
    expect(await leads()).toEqual([]);
  });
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
    await storeTrialLead(db, {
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
