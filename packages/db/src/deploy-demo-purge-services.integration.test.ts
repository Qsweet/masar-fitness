import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./index";
import { testDatabaseUrl, testPhone } from "./test-support/commerce-orders";
import {
  buildDemoWorld,
  cleanDemoWorld,
  databaseDigest,
  purgeArguments,
  runTool,
  type DemoWorld,
} from "./test-support/demo-purge-fixtures";
import { createServiceProduct, placeServiceOrder } from "./test-support/service-fixtures";

/**
 * deploy/demo-purge.mjs والخدمات (القرار 173): الجداول الجديدة لا تُعدّ «مخططًا مجهولًا» وهي فارغة، وطلب
 * خدمة واحد يرفض الجرد والتنظيف دون تغيير صف. قيم اختبار.
 */
const REFUSED = 20;
const SERVICE_PRICE = 70_000;
const SERVICE_PHONE_INDEX = 90;

let db: Db;
let world: DemoWorld;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  world = await buildDemoWorld(db);
});

afterAll(async () => {
  await cleanDemoWorld(db, world);
  await db.$disconnect();
});

describe("أداة حذف البيانات التجريبية والخدمات", () => {
  it("بلا حق خدمة: الجرد يعمل على المخطط الجديد", () => {
    const run = runTool(["inventory"]);
    expect(run.output).not.toContain("the schema is newer than this tool");
    expect(run.code).toBe(0);
  });

  it("طلب خدمة له حق: رفض قبل أي حذف، والقاعدة كما هي", async () => {
    const args = purgeArguments();
    const service = await createServiceProduct(db, world.clubId, SERVICE_PRICE, {
      category: "swimming",
      package: { kind: "sessions", sessions: 4 },
      validityDays: 30,
      sessionMinutes: 45,
      private: false,
    });
    await placeServiceOrder(db, service, testPhone(SERVICE_PHONE_INDEX), new Date());
    const before = await databaseDigest(db);
    for (const mode of [["inventory"], args]) {
      const run = runTool(mode);
      expect(run.output).toContain("service entitlements exist");
      expect(run.code).toBe(REFUSED);
    }
    expect(await databaseDigest(db)).toBe(before);
    expect(await db.serviceEntitlement.count()).toBe(1);
  });
});
