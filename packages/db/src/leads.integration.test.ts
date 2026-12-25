import { parseSaudiMobile, trialPassCode, type SaudiMobile } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  LEAD_PHONE_REVEALED_ACTION,
  LEADS_READ_ACTION,
  listLeadRequests,
  recordLeadsRead,
  revealLeadMobile,
  storeContactLead,
  storeTrialLead,
  type Db,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";

const STAFF = "staff:018f4e2a-0000-7000-8000-000000000001" as const;
const LIMIT = 50;
const AT = new Date(Date.UTC(2026, 11, 25, 9, 0));

function mobile(typed: string): SaudiMobile {
  const parsed = parseSaudiMobile(typed);
  if (!parsed.ok) {
    throw new Error("جوال اختبار غير صالح");
  }
  return parsed.value;
}

const FIRST = mobile("0551234567");
const SECOND = mobile("0559876543");

let db: Db;
let clubA: string;
let clubB: string;

function trial(clubId: string, phone: SaudiMobile, minute: number, name = "خالد العتيبي") {
  return storeTrialLead(db, {
    clubId,
    name,
    mobile: phone,
    locale: "ar",
    goal: "fat_loss",
    slot: "evening",
    code: trialPassCode(phone),
    now: new Date(AT.getTime() + minute * 60_000),
  });
}

/** إدراج خام يتجاوز طبقة الحفظ: يختبر قيود الجدول نفسها. */
function rawInsert(columns: Readonly<Record<string, string | null>>): Promise<number> {
  const row: Readonly<Record<string, string | null | undefined>> = {
    kind: "trial",
    name: "x",
    locale: "ar",
    ...columns,
  };
  return db.$executeRaw`
    INSERT INTO lead_requests (id, club_id, kind, name, mobile, locale, trial_goal, trial_slot,
      trial_code, interest, message, created_at)
    VALUES (gen_random_uuid(), ${clubA}::uuid, ${row.kind}::lead_kind, ${row.name},
      ${row.mobile ?? null}, ${row.locale}, ${row.trial_goal ?? null}, ${row.trial_slot ?? null},
      ${row.trial_code ?? null}, ${row.interest ?? null}, ${row.message ?? null}, now())`;
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubA = await createTestClub(db);
  clubB = await createTestClub(db);
});

beforeEach(async () => {
  await db.leadRequest.deleteMany({ where: { clubId: { in: [clubA, clubB] } } });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("حفظ طلبات الزوار", () => {
  it("التجربة تُحفظ برمزها، والاستفسار باهتمامه ورسالته", async () => {
    await trial(clubA, FIRST, 0);
    await storeContactLead(db, {
      clubId: clubA,
      name: "سارة",
      mobile: null,
      locale: "en",
      interest: "swimming",
      message: "متى تبدأ الدورة؟",
      now: new Date(AT.getTime() + 60_000),
    });
    const rows = await listLeadRequests(db, { clubId: clubA, limit: LIMIT });
    expect(rows.map((row) => row.kind)).toEqual(["contact", "trial"]);
    expect(rows[1]).toMatchObject({
      name: "خالد العتيبي",
      mobile: "+966551234567",
      trialCode: "MSR-DAY-4567",
      trialGoal: "fat_loss",
      trialSlot: "evening",
      interest: null,
      sameMobileCount: 1,
    });
    expect(rows[0]).toMatchObject({ mobile: null, interest: "swimming", trialCode: null });
  });

  it("الطلب المكرر يُحفظ ولا يُرفض، والقائمة تعرض عدده", async () => {
    await trial(clubA, FIRST, 0);
    await trial(clubA, FIRST, 1);
    await trial(clubA, SECOND, 2);
    const rows = await listLeadRequests(db, { clubId: clubA, kind: "trial", limit: LIMIT });
    expect(rows.map((row) => [row.mobile, row.sameMobileCount])).toEqual([
      [SECOND, 1],
      [FIRST, 2],
      [FIRST, 2],
    ]);
  });

  it("بحث الاستقبال بالرمز مطابقة تامة، ويرجع كل من يحمله", async () => {
    await trial(clubA, FIRST, 0, "خالد");
    await trial(clubA, mobile("0540004567"), 1, "فهد");
    await trial(clubA, SECOND, 2, "سعد");
    const found = await listLeadRequests(db, {
      clubId: clubA,
      trialCode: "MSR-DAY-4567",
      limit: LIMIT,
    });
    expect(found.map((row) => row.name)).toEqual(["فهد", "خالد"]);
    expect(
      await listLeadRequests(db, { clubId: clubA, trialCode: "MSR-DAY-456", limit: LIMIT }),
    ).toEqual([]);
  });
});

describe("عزل الأندية", () => {
  it("قائمة نادٍ لا ترى صفوف نادٍ آخر، ولا بالرمز نفسه، ولا تعدّها في التكرار", async () => {
    await trial(clubA, FIRST, 0);
    await trial(clubB, FIRST, 1, "عميل النادي الآخر");
    await trial(clubB, FIRST, 2, "عميل النادي الآخر");
    const inA = await listLeadRequests(db, { clubId: clubA, limit: LIMIT });
    expect(inA).toHaveLength(1);
    expect(inA[0]).toMatchObject({ name: "خالد العتيبي", sameMobileCount: 1 });
    const byCode = await listLeadRequests(db, {
      clubId: clubA,
      trialCode: "MSR-DAY-4567",
      limit: LIMIT,
    });
    expect(byCode.map((row) => row.name)).toEqual(["خالد العتيبي"]);
    expect(await listLeadRequests(db, { clubId: clubB, limit: LIMIT })).toHaveLength(2);
  });

  it("الصف المرجَع بلا معرّف النادي", async () => {
    await trial(clubA, FIRST, 0);
    const [row] = await listLeadRequests(db, { clubId: clubA, limit: LIMIT });
    expect(row).toBeDefined();
    expect(Object.keys(row ?? {})).not.toContain("clubId");
  });
});

describe("قيود الجدول", () => {
  const validTrial = {
    mobile: "+966551234567",
    trial_goal: "fat_loss",
    trial_slot: "evening",
    trial_code: "MSR-DAY-4567",
  };

  it("صف تجربة صحيح يُقبل", async () => {
    await expect(rawInsert(validTrial)).resolves.toBe(1);
  });

  it.each([
    ["تجربة بلا رمز", { ...validTrial, trial_code: null }],
    ["تجربة بلا جوال", { ...validTrial, mobile: null }],
    ["تجربة برمز بشكل آخر", { ...validTrial, trial_code: "FREE-1" }],
    ["تجربة بجوال غير سعودي", { ...validTrial, mobile: "+14155550100" }],
    ["تجربة تحمل حقل استفسار", { ...validTrial, interest: "rehab" }],
    ["استفسار بلا اهتمام", { kind: "contact" }],
    ["استفسار يحمل رمز تجربة", { kind: "contact", interest: "rehab", trial_code: "MSR-DAY-1" }],
    ["اسم فارغ", { ...validTrial, name: "" }],
    ["لغة مجهولة", { ...validTrial, locale: "fr" }],
    ["جوال بحروف", { kind: "contact", interest: "rehab", mobile: "abc" }],
    ["رسالة أطول من الحد", { kind: "contact", interest: "rehab", message: "م".repeat(601) }],
  ])("%s يُرفض", async (_label, columns) => {
    await expect(rawInsert(columns)).rejects.toThrow();
  });
});

describe("سطر قراءة القائمة", () => {
  it("يُكتب بالعدد وحده، بلا اسم ولا جوال", async () => {
    await recordLeadsRead(db, { clubId: clubA, actor: STAFF, count: 3, now: AT });
    const line = await db.auditLog.findFirstOrThrow({
      where: { clubId: clubA, action: LEADS_READ_ACTION },
    });
    expect(line).toMatchObject({ entityType: "club", entityId: clubA, actor: STAFF });
    expect(line.data).toEqual({ count: 3 });
  });
});

describe("كشف جوال طلب واحد", () => {
  const reveals = () => db.auditLog.findMany({ where: { action: LEAD_PHONE_REVEALED_ACTION } });

  it("يرجع الرقم وسطر التدقيق يسمّي الطلب ولا يحمل الرقم", async () => {
    const before = (await reveals()).length;
    const { id } = await trial(clubA, FIRST, 0);
    const revealed = await revealLeadMobile(db, {
      clubId: clubA,
      leadId: id,
      actor: STAFF,
      now: AT,
    });
    expect(revealed).toEqual({ ok: true, value: FIRST });
    const lines = await reveals();
    expect(lines).toHaveLength(before + 1);
    expect(lines.at(-1)).toMatchObject({
      clubId: clubA,
      entityType: "club",
      actor: STAFF,
      data: { leadId: id, kind: "trial" },
    });
    expect(JSON.stringify(lines)).not.toContain("551234567");
  });

  it("طلب نادٍ آخر أو بلا جوال أو مجهول: `lead.not_found` بلا سطر", async () => {
    const before = (await reveals()).length;
    const other = await trial(clubB, FIRST, 0);
    const noMobile = await storeContactLead(db, {
      clubId: clubA,
      name: "سارة",
      mobile: null,
      locale: "ar",
      interest: "rehab",
      message: null,
      now: AT,
    });
    for (const leadId of [other.id, noMobile.id, "018f4e2a-0000-7000-8000-00000000ffff"]) {
      const refused = await revealLeadMobile(db, { clubId: clubA, leadId, actor: STAFF, now: AT });
      expect(refused.ok ? null : refused.error.reason).toBe("lead.not_found");
    }
    expect(await reveals()).toHaveLength(before);
  });
});
