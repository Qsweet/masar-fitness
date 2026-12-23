import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createDb, type Db } from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";

/**
 * حارس البذرة التجريبية داخل السكربتين نفسيهما (EA-035): التشغيل اليدوي `pnpm seed:demo` داخل حاوية الموقع
 * لا يمر بـstart.sh ولا بـdb-check.mjs.
 */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const PACKAGE = fileURLToPath(new URL("..", import.meta.url));
const FLAG = "SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION";
const SCRIPTS = ["seed-demo.ts", "seed-demo-member.ts"];
let db: Db;
let clubId: string;

function seed(script: string, env: Record<string, string> = {}) {
  const run = spawnSync("pnpm", ["exec", "tsx", `prisma/${script}`], {
    cwd: PACKAGE,
    env: { ...process.env, [FLAG]: "", SEED_DEMO_DATA: "yes", ...env },
    encoding: "utf8",
  });
  return { code: run.status, output: run.stdout + run.stderr };
}

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});
beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

it.each(SCRIPTS)("%s: قاعدة فيها عميل حقيقي تُرفض ولا يُكتب فيها شيء", async (script) => {
  await db.customer.create({ data: { clubId, phoneE164: "+966500000001" } });
  const products = await db.product.count();
  const result = seed(script);
  expect(result.code).not.toBe(0);
  expect(result.output).toContain("this database has customers");
  expect([await db.customer.count(), await db.order.count(), await db.product.count()]).toEqual([
    1,
    0,
    products,
  ]);
});

it("قاعدة بلا عملاء تُبذر، والإعادة مع العضو التجريبي وحده مسموحة", async () => {
  for (const script of [...SCRIPTS, ...SCRIPTS]) {
    const result = seed(script);
    expect(result.code, result.output).toBe(0);
  }
  expect(await db.customer.count()).toBe(1);
});

it("متغير الإقرار وحده يتجاوز الرفض", async () => {
  await db.customer.create({ data: { clubId, phoneE164: "+966500000001" } });
  expect(seed("seed-demo.ts", { [FLAG]: "true" }).code).not.toBe(0);
  const result = seed("seed-demo.ts", { [FLAG]: "yes" });
  expect(result.code, result.output).toBe(0);
});
