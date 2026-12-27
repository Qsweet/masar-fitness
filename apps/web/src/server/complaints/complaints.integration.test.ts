import { randomBytes } from "node:crypto";
import { createDb, oldestClubId, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  insertRawOrder,
  resetCommerceTables,
  testDatabaseUrl,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { COMPLAINT_TRAP_FIELD } from "@/config/complaints";
import { ar } from "@/i18n/dictionaries/ar";
import { en } from "@/i18n/dictionaries/en";
import { EMPTY_COMPLAINT_VALUES, EMPTY_TRACK_STATE } from "./form-state";

/**
 * إجراءا الشكاوى العامّان على قاعدة حقيقية (القرار 185؛ اللوحة في `complaints-desk`). المستبدل الترويسات
 * والجلسة والبيئة وحدها. كل اختبار بمفتاح بصمة جديد، فعدّاداته فارغة دون لمس عدّادات غيره.
 */
const KEY_BYTES = 32;
const QUARTER_HOUR_MS = 900_000;
const NOT_FOUND = "NEXT_NOT_FOUND";
const SECRET = "نص شكوى سري جدًا";
const FORM = {
  category: "coaches",
  description: SECRET,
  name: "خالد المشتكي",
  mobile: "0551234567",
  email: "khalid@example.test",
  relatedNumber: "MW-77",
  locale: "ar",
};

const state = vi.hoisted(() => ({
  key: null as Uint8Array | null,
  enabled: true,
  dbDown: false,
  ip: "203.0.113.20",
  customer: null as { customerId: string; clubId: string; phoneE164: string } | null,
  logs: [] as string[],
}));
let db: Db;
let clubId = "";
let otherClubId = "";

vi.mock("@/server/db", () => ({
  getDb: () => {
    if (state.dbDown) throw new Error(`database unreachable: ${SECRET}`);
    return db;
  },
}));
vi.mock("@/server/env", () => ({
  getEnv: () => ({
    ADMIN_SECRET_KEY: state.key,
    COMPLAINTS_ENABLED: state.enabled,
    SITE_URL: "http://127.0.0.1:3100",
  }),
}));
vi.mock("@/server/logger", () => {
  const log = (...entry: unknown[]) => void state.logs.push(JSON.stringify(entry));
  return { logger: { info: log, warn: log, error: log } };
});
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed: () => false }));
vi.mock("@/server/account/session", () => ({
  readAuthenticatedCustomer: () => Promise.resolve(state.customer),
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": state.ip })),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error(NOT_FOUND);
  },
}));

const { submitComplaintAction, trackComplaintAction } = await import("./actions");
const { complaintPrefill } = await import("./prefill");
type Fields = Readonly<Record<string, string>>;

function formOf(fields: Fields): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    form.set(name, value);
  }
  return form;
}

const submit = (change: Fields = {}) =>
  submitComplaintAction(
    { values: EMPTY_COMPLAINT_VALUES, errors: {}, reference: null },
    formOf({ ...FORM, ...change }),
  );
const track = (reference: string, mobile = FORM.mobile) =>
  trackComplaintAction(EMPTY_TRACK_STATE, formOf({ reference, mobile }));
const stored = () => db.complaint.findMany({ where: { clubId }, orderBy: { createdAt: "asc" } });
async function received(change: Fields = {}) {
  const { reference } = await submit(change);
  return db.complaint.findUniqueOrThrow({ where: { reference: reference ?? "" } });
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  // نادي الموقع هو الأقدم في القاعدة: قد يسبق نادي الاختبار نادٍ تركه ملف آخر
  const created = await createTestClub(db);
  clubId = (await oldestClubId(db)) ?? created;
  otherClubId = await createTestClub(db);
});
beforeEach(async () => {
  state.key = new Uint8Array(randomBytes(KEY_BYTES));
  state.enabled = true;
  state.dbDown = false;
  state.customer = null;
  state.logs = [];
  await db.complaint.deleteMany();
  await db.$executeRaw`TRUNCATE audit_logs`;
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("الإرسال من الموقع", () => {
  it("يُحفظ ويرجع الرقم المرجعي، ولا شيء مما كُتب في السجل ولا التدقيق", async () => {
    const result = await submit();
    expect(result.errors).toEqual({});
    const [row] = await stored();
    expect(row).toMatchObject({
      reference: result.reference,
      category: "coaches",
      description: SECRET,
      mobile: "+966551234567",
      email: "khalid@example.test",
      status: "new",
    });
    const trail = JSON.stringify(await db.auditLog.findMany()) + state.logs.join();
    expect(trail).toContain("complaint_submitted");
    for (const secret of [SECRET, "خالد", "551234567", "khalid", "MW-77"]) {
      expect(trail).not.toContain(secret);
    }
  });

  it("الحقل الخفي المملوء لا يُحفظ، والخطأ لا يحفظ شيئًا ويبقي ما كُتب", async () => {
    const trapped = await submit({ [COMPLAINT_TRAP_FIELD]: "http://spam.example" });
    expect(trapped).toMatchObject({ reference: null, errors: { form: "unsaved" } });
    const invalid = await submit({ mobile: "123" });
    expect(invalid).toMatchObject({
      reference: null,
      errors: { mobile: "mobile_invalid" },
      values: { description: SECRET, name: FORM.name },
    });
    expect(await stored()).toEqual([]);
  });

  it("حد الجوال: المحاولة السادسة لا تُحفظ ويُقال ذلك، وجوال آخر لا يتأثر", async () => {
    for (let n = 1; n <= 5; n += 1) {
      expect((await submit({ description: `طلب ${String(n)}` })).reference).not.toBeNull();
    }
    expect((await submit({ description: "السادس" })).errors).toEqual({ form: "limited" });
    expect(await stored()).toHaveLength(5);
    expect((await submit({ mobile: "0559999999" })).reference).not.toBeNull();
  });

  it("بلا مفتاح البصمة أو والقاعدة معطلة: «لم يصلنا شيء» بلا نص في السجل", async () => {
    state.key = null;
    expect((await submit()).errors).toEqual({ form: "unsaved" });
    state.key = new Uint8Array(randomBytes(KEY_BYTES));
    state.dbDown = true;
    expect((await submit()).errors).toEqual({ form: "unsaved" });
    expect((await track("CMP-0000-0000-0000")).errors).toEqual({ form: "track_failed" });
    state.dbDown = false;
    expect(await stored()).toEqual([]);
    expect(state.logs.length).toBeGreaterThan(0);
    expect(state.logs.join()).not.toContain(SECRET);
  });

  it("العلم مغلق: الإجراءان 404 بلا كتابة", async () => {
    state.enabled = false;
    await expect(submit()).rejects.toThrow(NOT_FOUND);
    await expect(track("CMP-0000-0000-0000")).rejects.toThrow(NOT_FOUND);
    expect(await stored()).toEqual([]);
  });

  it("الحد اليومي للعنوان 60 لا 15، وللجوال 10، ولكل منهما نص اليوم لا «بعد عشر دقائق»", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      // كل طلب بعد ربع ساعة من سابقه: النوافذ القصيرة لا تُبلغ
      const spaced = async (change: Fields) => {
        vi.setSystemTime(Date.now() + QUARTER_HOUR_MS);
        return submit(change);
      };
      for (let n = 1; n <= 10; n += 1) {
        expect((await spaced({ description: `يوم ${String(n)}` })).reference).not.toBeNull();
      }
      expect((await spaced({ description: "11" })).errors).toEqual({ form: "limited_daily" });
      for (let n = 11; n <= 60; n += 1) {
        const mobile = `05530000${String(n)}`;
        expect((await spaced({ mobile })).reference, String(n)).not.toBeNull();
      }
      expect((await spaced({ mobile: "0554000000" })).errors).toEqual({ form: "limited_daily" });
      state.ip = "203.0.113.21";
      expect((await spaced({ mobile: "0554000000" })).reference).not.toBeNull();
    } finally {
      state.ip = "203.0.113.20";
      vi.useRealTimers();
    }
    for (const { complaints } of [ar, en]) {
      expect(complaints.errors.limited_daily).toMatch(/24/);
      expect(complaints.errors.limited_daily).not.toMatch(/عشر دقائق|ten minutes/);
    }
  });

  it("صاحب الجلسة: جواله وحده، ولو كتب غريب جواله في طلب لم يُدفع؛ والزائر حقول فارغة", async () => {
    expect(await complaintPrefill()).toEqual(EMPTY_COMPLAINT_VALUES);
    const phone = "+966551112233";
    const plan = await createPlan(db, clubId, { priceMinor: 29_900, durationMonths: 1 });
    const { customerId } = await insertRawOrder(db, { clubId, phone, lines: [{ product: plan }] });
    state.customer = { customerId, clubId, phoneE164: phone };
    expect(await complaintPrefill()).toEqual({
      ...EMPTY_COMPLAINT_VALUES,
      mobile: "055 111 2233",
    });
    expect((await submit({ mobile: "055 111 2233" })).reference).not.toBeNull();
  });
});

describe("متابعة الحالة", () => {
  it("الحالة ويوماها وحدها؛ ورقم مجهول أو جوال آخر أو نادٍ آخر جواب واحد", async () => {
    const { reference } = await received();
    const found = await track(reference.toLowerCase());
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
    expect(found.progress).toEqual({ status: "new", sentOn: today, updatedOn: today });
    expect(JSON.stringify(found)).not.toContain(SECRET);
    const foreign = "CMP-7777-7777-7777";
    await db.complaint.create({
      data: {
        clubId: otherClubId,
        reference: foreign,
        category: "other",
        description: "x",
        name: "x",
        mobile: "+966551234567",
        locale: "ar",
        statusChangedAt: new Date(),
        createdAt: new Date(),
      },
    });
    const answers = await Promise.all([
      track("CMP-0000-0000-0000"),
      track(reference, "0550000000"),
      track(foreign),
    ]);
    for (const answer of answers) {
      expect(answer).toMatchObject({ errors: { form: "not_found" }, progress: null });
    }
  });

  it("حد العنوان: بعده لا جواب ولو صح الرقم", async () => {
    const { reference } = await received();
    for (let n = 0; n < 30; n += 1) {
      await track("CMP-0000-0000-0000");
    }
    expect((await track(reference)).errors).toEqual({ form: "track_limited" });
    // نطاق الإرسال مستقل
    expect((await submit({ description: "آخر" })).reference).not.toBeNull();
  });
});
