import { randomBytes } from "node:crypto";
import { createDb, oldestClubId, type Db } from "@masar/db";
import { createTestClub, resetCommerceTables, testDatabaseUrl } from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LEAD_DAILY_CAP_PER_CLUB, LEAD_LIMITS } from "@/config/leads";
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
function leads(clubId = clubA) {
  return db.leadRequest.findMany({ where: { clubId }, orderBy: { createdAt: "asc" } });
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

const UNSAVED = { ok: true, status: "unsaved" };
const DAY_MS = 86_400_000;

describe("تذكرة التجربة", () => {
  it("الصف محفوظ في نادي الموقع حين يرجع الرمز، وصلاحيته سبعة أيام", async () => {
    const before = Date.now();
    const result = await requestTrialPassAction({ ...TRIAL, mobile: "055 123 4567" });
    expect(result).toMatchObject({ ok: true, status: "issued", code: "MSR-DAY-4567" });
    const [row] = await leads();
    expect(row).toMatchObject({
      kind: "trial",
      name: "خالد العتيبي",
      mobile: "+966551234567",
      trialGoal: "muscle",
      trialSlot: "evening",
      trialCode: "MSR-DAY-4567",
      locale: "ar",
    });
    const expiresAt = row?.trialExpiresAt?.getTime() ?? 0;
    expect(expiresAt - (row?.createdAt.getTime() ?? 0)).toBe(7 * DAY_MS);
    expect(expiresAt).toBeGreaterThanOrEqual(before + 7 * DAY_MS);
    expect(result).toMatchObject({ expiresAt: row?.trialExpiresAt?.toISOString() });
    expect(await leads(clubB)).toEqual([]);
  });

  it("تجربة واحدة لكل جوال: الطلب الثاني يرجع التذكرة نفسها ولا يُكتب صف", async () => {
    const first = await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });
    const again = await requestTrialPassAction({
      ...TRIAL,
      name: "اسم آخر",
      mobile: "+966551234567",
    });
    expect(again).toEqual({ ...first, status: "existing" });
    expect(await leads()).toHaveLength(1);
    // جوال آخر بآخر أربعة أرقام نفسها: تذكرته هو، بالرمز الظاهر نفسه
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0540004567" })).toMatchObject({
      status: "issued",
      code: "MSR-DAY-4567",
    });
    expect(await leads()).toHaveLength(2);
  });

  it("طلبات متزامنة للجوال نفسه: صف واحد وتذكرة واحدة للجميع", async () => {
    const results = await Promise.all(
      [0, 1, 2, 3].map(() => requestTrialPassAction({ ...TRIAL, mobile: "0551234567" })),
    );
    expect(results.filter((result) => result.ok && result.status === "issued")).toHaveLength(1);
    expect(results.every((result) => result.ok && "code" in result)).toBe(true);
    expect(await leads()).toHaveLength(1);
  });

  it("تذكرة انتهت صلاحيتها: لا رمز ولا صف جديد", async () => {
    await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });
    await db.$executeRaw`
      UPDATE lead_requests SET created_at = created_at - interval '8 days',
        trial_expires_at = trial_expires_at - interval '8 days'`;
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" })).toEqual({
      ok: true,
      status: "expired",
    });
    expect(await leads()).toHaveLength(1);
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
    expect(
      await requestTrialPassAction({ ...TRIAL, name: "\u3164", mobile: "0551234567" }),
    ).toEqual({
      ok: false,
      reason: "input",
    });
    expect(await leads()).toEqual([]);
  });

  it("حد الجوال: ما بعده لا يرجع رمزًا، وجوال آخر من العنوان نفسه يُحفظ", async () => {
    const { limit } = LEAD_LIMITS.mobileWindow;
    for (let attempt = 0; attempt < limit; attempt += 1) {
      const result = await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });
      expect(result).toMatchObject({ code: "MSR-DAY-4567" });
    }
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" })).toEqual(UNSAVED);
    expect(await leads()).toHaveLength(1);
    await requestTrialPassAction({ ...TRIAL, mobile: "0559876543" });
    expect(await leads()).toHaveLength(2);
  });

  it("السقف اليومي للنادي: لا يُحفظ جديد، والتذكرة المحفوظة ما زالت تُقرأ", async () => {
    await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" });
    await db.$executeRaw`
      INSERT INTO lead_requests (id, club_id, kind, name, locale, interest, created_at)
      SELECT gen_random_uuid(), ${clubA}::uuid, 'contact', 'x', 'ar', 'rehab', now()
      FROM generate_series(1, ${LEAD_DAILY_CAP_PER_CLUB - 1})`;
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0559876543" })).toEqual(UNSAVED);
    await saveContactLeadAction(CONTACT);
    expect(await db.leadRequest.count()).toBe(LEAD_DAILY_CAP_PER_CLUB);
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" })).toMatchObject({
      status: "existing",
    });
    // ما مضى عليه يوم لا يُعدّ
    await db.$executeRaw`
      UPDATE lead_requests SET created_at = created_at - interval '25 hours' WHERE kind = 'contact'`;
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0559876543" })).toMatchObject({
      status: "issued",
    });
  });

  it("عطل القاعدة: لا رمز ولا يُرمى خطأ", async () => {
    state.dbDown = true;
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" })).toEqual(UNSAVED);
    state.dbDown = false;
    expect(await leads()).toEqual([]);
  });

  it("بلا مفتاح بصمة: المحدِّد يفشل مغلقًا فلا يُحفظ صف ولا يرجع رمز", async () => {
    state.key = null;
    expect(await requestTrialPassAction({ ...TRIAL, mobile: "0551234567" })).toEqual(UNSAVED);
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
