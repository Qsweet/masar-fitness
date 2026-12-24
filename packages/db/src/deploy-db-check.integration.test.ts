import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./index";
import { testDatabaseUrl } from "./test-support/commerce-orders";

/**
 * deploy/db-check.mjs على PostgreSQL حقيقي: فحص المخطط قبل الترحيل وعند الإقلاع (EA-019)، ورفض البذرة
 * التجريبية (EA-035). في مخطط (schema) جانبي يُنشأ ويُحذف هنا، فلا يمس جداول الاختبارات الأخرى.
 */
const SCRIPT = fileURLToPath(new URL("../../../deploy/db-check.mjs", import.meta.url));
const SCHEMA = "deploy_db_check_test";
const FLAG = "SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION";
const DEMO = "+966550123456";
const migrations = mkdtempSync(join(tmpdir(), "masar-migrations-"));
let db: Db;

function check(command: string, env: Record<string, string> = {}) {
  const url = new URL(testDatabaseUrl());
  url.searchParams.delete("schema");
  url.searchParams.set("options", `-c search_path=${SCHEMA}`);
  const run = spawnSync(process.execPath, [SCRIPT, command], {
    env: {
      PATH: process.env.PATH ?? "",
      DATABASE_URL: url.href,
      MASAR_MIGRATIONS_DIR: migrations,
      DB_CHECK_CONNECT_ATTEMPTS: "1",
      ...env,
    },
    encoding: "utf8",
  });
  return { code: run.status, output: run.stdout + run.stderr };
}

const sql = (text: string) => db.$executeRawUnsafe(text);
const history = () =>
  sql(`CREATE TABLE ${SCHEMA}._prisma_migrations (migration_name text, finished_at timestamptz,
    rolled_back_at timestamptz)`);
const record = (name: string, finished: string, rolledBack = "NULL") =>
  sql(`INSERT INTO ${SCHEMA}._prisma_migrations VALUES ('${name}', ${finished}, ${rolledBack})`);

beforeAll(() => {
  db = createDb(testDatabaseUrl());
  for (const name of ["1_init", "2_more"]) mkdirSync(join(migrations, name));
});
beforeEach(async () => {
  await sql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await sql(`CREATE SCHEMA ${SCHEMA}`);
});
afterAll(async () => {
  await sql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await db.$disconnect();
  rmSync(migrations, { recursive: true, force: true });
});

describe("فحص المخطط", () => {
  it("قاعدة فارغة 13، وجداول بلا سجل Prisma ‏12", async () => {
    expect(check("plan").code).toBe(13);
    expect(check("boot").code).toBe(13);
    await sql(`CREATE TABLE ${SCHEMA}.other (id int)`);
    expect(check("boot").code).toBe(12);
  });

  it("ترحيل ناقص 10 ويسمّيه، ثم مطابق 0", async () => {
    await history();
    await record("1_init", "now()");
    const behind = check("boot");
    expect(behind.code).toBe(10);
    expect(behind.output).toContain("Not applied: 2_more");
    expect(check("plan").output).toContain("pending 1: 2_more");
    await record("2_more", "now()");
    expect([check("plan").code, check("boot").code]).toEqual([0, 0]);
  });

  it("ترحيل فاشل 11، وبعد resolve يعود ناقصًا ثم مطابقًا", async () => {
    await history();
    await record("1_init", "now()");
    await record("2_more", "NULL");
    expect([check("plan").code, check("boot").code]).toEqual([11, 11]);
    await sql(`UPDATE ${SCHEMA}._prisma_migrations SET rolled_back_at = now()
      WHERE migration_name = '2_more'`);
    expect(check("plan").code).toBe(10);
    await record("2_more", "now()");
    expect(check("plan").code).toBe(0);
  });

  it("صورة أقدم على مخطط أحدث، ولو فشل ترحيل لا تعرفه: تقلع، والترحيل يُمنع", async () => {
    await history();
    for (const name of ["1_init", "2_more", "3_newer"]) await record(name, "now()");
    expect(check("boot").code).toBe(0);
    await record("4_failed", "NULL");
    expect([check("boot").code, check("plan").code]).toEqual([0, 11]);
  });

  it("قاعدة لا تجيب: خطأ 1 بلا كلمة المرور في الرسالة", () => {
    const result = check("boot", { DATABASE_URL: "postgresql://u:hidden-pass@127.0.0.1:1/x" });
    expect(result.code).toBe(1);
    expect(result.output).not.toContain("hidden-pass");
  });
});

describe("إذن البذرة التجريبية", () => {
  beforeEach(async () => {
    await sql(`CREATE TABLE ${SCHEMA}.customers (id int, phone_e164 text)`);
    await sql(`CREATE TABLE ${SCHEMA}.orders (customer_id int)`);
    await sql(`CREATE TABLE ${SCHEMA}.assessment_requests (id int)`);
    await sql(`INSERT INTO ${SCHEMA}.customers VALUES (1, '${DEMO}')`);
    await sql(`INSERT INTO ${SCHEMA}.orders VALUES (1)`);
  });

  it.each([{ NODE_ENV: "production" }, { SITE_INDEXABLE: "true" }, { PAYMENTS_MODE: "live" }])(
    "بيئة إنتاج %o: رفض بلا متغير الإقرار",
    (env: Record<string, string>) => {
      expect(check("seed", env).code).toBe(20);
      expect(check("seed", { ...env, [FLAG]: "yes" }).code).toBe(0);
    },
  );

  it("بيئة تطوير بالعضو التجريبي وحده: مسموح", () => {
    expect(check("seed").code).toBe(0);
  });

  it.each([
    ["customers", "customers VALUES (2, '+966500000001')"],
    ["orders", "orders VALUES (9)"],
    ["assessment_requests", "assessment_requests VALUES (1)"],
  ])("صف حقيقي في %s: رفض ولو مع متغير الإقرار", async (table, row) => {
    await sql(`INSERT INTO ${SCHEMA}.${row}`);
    const result = check("seed", { [FLAG]: "yes" });
    expect(result.code).toBe(20);
    expect(result.output).toContain(table);
  });
});
