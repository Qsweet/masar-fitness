import { parseSaudiMobile, trialPassCode, type SaudiMobile } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  claimTrialPass,
  claimTrialPassUnderCap,
  createDb,
  LEAD_TRIAL_RESET_ACTION,
  resetTrialLead,
  storeContactLead,
  storeContactLeadUnderCap,
  type Db,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";

/**
 * إلغاء تذكرة تجربة والسقف اليومي على قاعدة حقيقية (القرار 162): الحذف وسطر تدقيقه معاملة واحدة، والعدّ
 * والإدراج تحت قفل النادي.
 */
const STAFF = "staff:018f4e2a-0000-7000-8000-000000000001" as const;
const AT = new Date(Date.UTC(2026, 11, 25, 9, 0));
const LATER = new Date(AT.getTime() + 3_600_000);
const SINCE = new Date(AT.getTime() - 86_400_000);

function mobile(typed: string): SaudiMobile {
  const parsed = parseSaudiMobile(typed);
  if (!parsed.ok) {
    throw new Error("جوال اختبار غير صالح");
  }
  return parsed.value;
}

const FIRST = mobile("0551234567");

let db: Db;
let clubA: string;
let clubB: string;

function trialInput(clubId: string, phone: SaudiMobile, now = AT) {
  return {
    clubId,
    name: "خالد العتيبي",
    mobile: phone,
    locale: "ar" as const,
    goal: "fat_loss" as const,
    slot: "evening" as const,
    code: trialPassCode(phone),
    now,
  };
}

function contactInput(clubId: string) {
  return {
    clubId,
    name: "سارة",
    mobile: null,
    locale: "ar" as const,
    interest: "rehab" as const,
    message: null,
    now: AT,
  };
}

const resets = () => db.auditLog.findMany({ where: { action: LEAD_TRIAL_RESET_ACTION } });
const reset = (clubId: string, leadId: string, actor: `staff:${string}` = STAFF) =>
  resetTrialLead(db, { clubId, leadId, actor, now: LATER });

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubA = await createTestClub(db);
  clubB = await createTestClub(db);
});

beforeEach(async () => {
  await db.leadRequest.deleteMany();
  await db.$executeRaw`TRUNCATE audit_logs`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("إلغاء تذكرة تجربة", () => {
  it("يحذف الصف ويكتب سطرًا بمعرّفه ونوعه ووقته وجواله مقنَّعًا، فيطلب الجوال من جديد", async () => {
    const { id } = await claimTrialPass(db, trialInput(clubA, FIRST));
    expect(await reset(clubA, id)).toEqual({ ok: true, value: null });
    expect(await db.leadRequest.count()).toBe(0);
    const lines = await resets();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ clubId: clubA, entityType: "club", actor: STAFF });
    expect(lines[0]?.data).toEqual({
      leadId: id,
      kind: "trial",
      numberMask: "+966•••••4567",
      createdAt: AT.toISOString(),
    });
    expect(JSON.stringify(lines)).not.toMatch(/551234567|خالد/);
    const again = await claimTrialPass(db, trialInput(clubA, FIRST, LATER));
    expect(again.status).toBe("issued");
    expect(again.id).not.toBe(id);
  });

  it("طلب نادٍ آخر أو استفسار أو مجهول: `lead.not_found` بلا حذف ولا سطر", async () => {
    const foreign = await claimTrialPass(db, trialInput(clubB, FIRST));
    const contact = await storeContactLead(db, contactInput(clubA));
    for (const leadId of [foreign.id, contact.id, "018f4e2a-0000-7000-8000-00000000ffff"]) {
      const refused = await reset(clubA, leadId);
      expect(refused.ok ? null : refused.error.reason).toBe("lead.not_found");
    }
    expect(await db.leadRequest.count()).toBe(2);
    expect(await resets()).toEqual([]);
  });

  it("فشل كتابة سطر التدقيق يُبقي الصف", async () => {
    const { id } = await claimTrialPass(db, trialInput(clubA, FIRST));
    // معرّف موظف ليس UUID: إدراج سطر التدقيق يفشل، والمعاملة كلها تتراجع
    await expect(reset(clubA, id, "staff:not-a-uuid")).rejects.toThrow();
    expect(await db.leadRequest.count()).toBe(1);
    expect(await resets()).toEqual([]);
  });
});

describe("الإدراج تحت السقف اليومي", () => {
  it("عند السقف لا يُكتب صف، والتذكرة المحفوظة ترجع، وما قبل النافذة لا يُعدّ", async () => {
    const cap = { limit: 2, since: SINCE };
    await claimTrialPassUnderCap(db, trialInput(clubA, FIRST), cap);
    expect(await storeContactLeadUnderCap(db, contactInput(clubA), cap)).not.toBeNull();
    expect(await storeContactLeadUnderCap(db, contactInput(clubA), cap)).toBeNull();
    expect(
      await claimTrialPassUnderCap(db, trialInput(clubA, mobile("0559876543")), cap),
    ).toBeNull();
    expect(await db.leadRequest.count()).toBe(2);
    const held = await claimTrialPassUnderCap(db, trialInput(clubA, FIRST), cap);
    expect(held?.status).toBe("existing");
    // سقف نادٍ لا يعدّ صفوف نادٍ آخر
    expect(await storeContactLeadUnderCap(db, contactInput(clubB), cap)).not.toBeNull();
    const fresh = { limit: 2, since: new Date(AT.getTime() + 1) };
    expect(await storeContactLeadUnderCap(db, contactInput(clubA), fresh)).not.toBeNull();
  });

  it("طلبات متزامنة: لا يتجاوز المحفوظ السقف", async () => {
    const cap = { limit: 3, since: SINCE };
    const stored = await Promise.all(
      Array.from({ length: 8 }, () => storeContactLeadUnderCap(db, contactInput(clubA), cap)),
    );
    expect(stored.filter((row) => row !== null)).toHaveLength(3);
    expect(await db.leadRequest.count()).toBe(3);
  });
});
