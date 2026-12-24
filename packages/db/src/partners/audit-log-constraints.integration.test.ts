import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "../client";
import { createTestClub } from "../test-support/commerce-fixtures";

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
  throw new Error(
    "اختبارات التكامل تحتاج DATABASE_URL لقاعدة اختبار مُرحَّلة (انظر docs/TESTING.md)",
  );
}

const NOW = new Date("2026-12-24T09:00:00Z");
const STAFF_ACTOR = `staff:${randomUUID()}`;
/** ما يكتبه الكود اليوم وكان القيد يرفضه (ترحيل 20261224100000). */
const WIDENED_ENTITIES = [
  "wallet_account",
  "partner",
  "partner_offer",
  "digital_support_case",
  "digital_offer",
  "digital_enrollment",
] as const;
const WIDENED_ACTORS = ["system:messaging", "cron:abandoned-recovery"] as const;

class Rollback extends Error {}

let db: Db;
let clubId = "";

beforeAll(async () => {
  db = createDb(url);
  clubId = await createTestClub(db);
});

afterAll(async () => {
  if (clubId !== "") {
    await db.club.delete({ where: { id: clubId } });
  }
  await db.$disconnect();
});

/**
 * يدرج سطر تدقيق داخل معاملة تتراجع دائمًا: السجل للإلحاق فقط (لا حذف)، فلا يترك الاختبار أثرًا.
 * يرجع "accepted" إن قبلته القاعدة، وإلا يرمي خطأ القيد.
 */
async function tryAudit(entityType: string, actor: string): Promise<string> {
  try {
    await db.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          clubId,
          entityType,
          entityId: randomUUID(),
          action: "test.probe",
          actor,
          createdAt: NOW,
        },
      });
      throw new Rollback();
    });
  } catch (error) {
    if (error instanceof Rollback) {
      return "accepted";
    }
    throw error;
  }
  return "committed";
}

describe("قيود سجل التدقيق بعد التوسيع", () => {
  it.each(WIDENED_ENTITIES)("الكيان %s مقبول", async (entityType) => {
    expect(await tryAudit(entityType, STAFF_ACTOR)).toBe("accepted");
  });

  it.each(WIDENED_ACTORS)("الفاعل %s مقبول", async (actor) => {
    expect(await tryAudit("order", actor)).toBe("accepted");
  });

  it("القيم القديمة ما زالت مقبولة", async () => {
    expect(await tryAudit("order", "system")).toBe("accepted");
    expect(await tryAudit("customer", STAFF_ACTOR)).toBe("accepted");
  });

  it("القيدان ما زالا يرفضان غير المعروف", async () => {
    await expect(tryAudit("payment_event", "system")).rejects.toThrow(
      "audit_logs_entity_type_known",
    );
    await expect(tryAudit("order", "system:anything")).rejects.toThrow("audit_logs_actor_known");
    await expect(tryAudit("order", "cron:other")).rejects.toThrow("audit_logs_actor_known");
    await expect(tryAudit("order", "staff:not-a-uuid")).rejects.toThrow("audit_logs_actor_known");
  });

  it("القيدان مُتحقَّق منهما (VALIDATED) ولا قيد مؤقت باقٍ", async () => {
    const rows = await db.$queryRaw<{ name: string; validated: boolean }[]>`
      SELECT conname::text AS name, convalidated AS validated FROM pg_constraint
      WHERE conrelid = 'audit_logs'::regclass AND contype = 'c' ORDER BY conname`;
    expect(rows).toEqual([
      { name: "audit_logs_actor_known", validated: true },
      { name: "audit_logs_entity_type_known", validated: true },
    ]);
  });
});
