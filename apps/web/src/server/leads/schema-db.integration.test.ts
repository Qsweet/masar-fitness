import { claimTrialPass, createDb, storeContactLead, type Db } from "@masar/db";
import { createTestClub, resetCommerceTables, testDatabaseUrl } from "@masar/db/test-support";
import { trialPassCode } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseContactLead, parseTrialLead } from "./schema";

let db: Db;
let clubA = "";

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubA = await createTestClub(db);
});

beforeEach(async () => {
  await db.leadRequest.deleteMany();
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

/**
 * اتفاق تحقق الخادم وقيود الجدول: كل ما يقبله المُحلِّل يقبله الجدول (لا طلب يسقط بـ`save_failed` لشكله)، بمدخلات
 * مما يُلصق فعلًا في الحقول. الكتابة مباشرة بطبقة الحفظ، بلا حد المحاولات.
 */
describe("ما يقبله المُحلِّل يقبله الجدول", () => {
  const NAMES = [
    "سعد",
    " Sara\tAli ",
    "خالد\u0000العتيبي",
    "\u200fمحمد\u200e",
    "م".repeat(80),
    "a\u000Bb",
    "😀 Ali",
  ];
  const MOBILES = [
    "",
    "0551234567",
    "٠٥٥١٢٣٤٥٦٧",
    "+966 55 123 4567",
    "واتس 0551234567",
    "0551234 / 0559876",
    "x12",
    "1234",
    "+1 (415) 555-0100",
    "00966551234567",
    "+".repeat(20),
    "9".repeat(20),
    "call me",
  ];
  const MESSAGES = [
    "",
    "سؤال",
    "a\u0000b",
    "سطر\r\nسطر\u000Bسطر\u0085سطر",
    "\t\n ",
    "م".repeat(600),
  ];

  it("الاستفسار: كل تركيبة مقبولة تُحفظ", async () => {
    let accepted = 0;
    for (const name of NAMES) {
      for (const mobile of MOBILES) {
        for (const message of MESSAGES) {
          const parsed = parseContactLead({
            name,
            mobile,
            message,
            interest: "rehab",
            locale: "ar",
          });
          expect(parsed.ok, JSON.stringify({ name, mobile, message })).toBe(true);
          if (parsed.ok) {
            await storeContactLead(db, { ...parsed.value, clubId: clubA, now: new Date() });
            accepted += 1;
          }
        }
      }
    }
    expect(await db.leadRequest.count({ where: { kind: "contact" } })).toBe(accepted);
    expect(accepted).toBe(NAMES.length * MOBILES.length * MESSAGES.length);
  });

  it("التجربة: كل تركيبة مقبولة تُحفظ برمزها", async () => {
    const accepted = new Set<string>();
    for (const name of NAMES) {
      for (const mobile of MOBILES) {
        const parsed = parseTrialLead({
          name,
          mobile,
          goal: "muscle",
          slot: "evening",
          locale: "en",
        });
        if (parsed.ok) {
          const { goal, slot, ...lead } = parsed.value;
          const code = trialPassCode(lead.mobile);
          await claimTrialPass(db, { ...lead, goal, slot, code, clubId: clubA, now: new Date() });
          accepted.add(lead.mobile);
        }
      }
    }
    // تجربة واحدة لكل جوال: صف لكل جوال مقبول مهما تكرر باسم آخر
    expect(accepted.size).toBeGreaterThan(0);
    expect(await db.leadRequest.count({ where: { kind: "trial" } })).toBe(accepted.size);
  });
});
