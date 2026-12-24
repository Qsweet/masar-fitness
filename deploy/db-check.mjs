/**
 * فحوص القاعدة لسكربتات النشر (docs/DEPLOYMENT.md «النشر الآلي والتراجع»). يعمل داخل صورة الموقع، قراءة فقط:
 * معاملة READ ONLY، ولا يطبع عنوان القاعدة ولا بيانات عميل.
 *   node deploy/db-check.mjs plan   قبل الترحيل (update.sh): ما الناقص في القاعدة مقابل ترحيلات هذه الصورة؟
 *   node deploy/db-check.mjs boot   عند الإقلاع (start.sh) وبعد النشر: هل المخطط كما تحتاجه هذه الصورة؟
 *   node deploy/db-check.mjs seed   هل تُسمح البذرة التجريبية على هذه القاعدة؟
 * رموز الخروج عقد مع السكربتات: 0 مطابق أو مسموح، 10 ترحيلات ناقصة، 11 ترحيل فاشل، 12 قاعدة بلا سجل Prisma،
 * 13 قاعدة فارغة، 20 البذرة مرفوضة، وغيرها خطأ (لا اتصال مثلًا).
 */
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const EXIT = { ok: 0, pending: 10, failed: 11, unmanaged: 12, empty: 13, seedRefused: 20 };
const CONNECT_ATTEMPTS = Number(process.env.DB_CHECK_CONNECT_ATTEMPTS ?? "10");
const CONNECT_RETRY_MS = 2000;
const CONNECT_TIMEOUT_MS = 5000;
const QUERY_TIMEOUT_MS = 30_000;
const DEMO_PHONE = "+966550123456"; // packages/db/prisma/seed-demo-member.ts
const SEED_FLAG = "SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION";
const NOT_READY = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "57P03"]);

const db = fileURLToPath(new URL("../packages/db/", import.meta.url));
const migrationsDir = process.env.MASAR_MIGRATIONS_DIR ?? join(db, "prisma/migrations");

const say = (line) => process.stdout.write(`${line}\n`);
const complain = (line) => process.stderr.write(`db-check: ${line}\n`);

/** `pg` ليس اعتمادية مباشرة: يُؤخذ مما يستعمله محوّل Prisma نفسه. */
function loadPg() {
  const adapter = createRequire(join(db, "package.json")).resolve("@prisma/adapter-pg");
  return createRequire(adapter)("pg");
}

/** بعد إعادة تشغيل المضيف قد يسبق الموقع قاعدته: انتظار محدود بدل حلقة إعادة تشغيل. */
async function connect() {
  const { Client } = loadPg();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  for (let attempt = 1; ; attempt += 1) {
    const client = new Client({
      connectionString,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
    });
    try {
      await client.connect();
      await client.query("BEGIN READ ONLY");
      return client;
    } catch (error) {
      await client.end().catch(() => undefined);
      if (attempt >= CONNECT_ATTEMPTS || !NOT_READY.has(error.code)) throw error;
      await sleep(CONNECT_RETRY_MS);
    }
  }
}

const localMigrations = () =>
  readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

async function tableNames(client) {
  const { rows } = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema()",
  );
  return new Set(rows.map((row) => row.tablename));
}

async function readSchema(client) {
  const tables = await tableNames(client);
  if (tables.size === 0) return { state: "empty" };
  if (!tables.has("_prisma_migrations")) return { state: "unmanaged" };
  const { rows } = await client.query(
    `SELECT migration_name AS name, bool_or(finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied,
       bool_or(finished_at IS NULL AND rolled_back_at IS NULL) AS failed
     FROM _prisma_migrations GROUP BY migration_name ORDER BY migration_name`,
  );
  const local = localMigrations();
  if (local.length === 0) throw new Error(`no migrations found in ${migrationsDir}`);
  const applied = new Set(rows.filter((row) => row.applied).map((row) => row.name));
  return {
    state: "managed",
    latest: local.at(-1),
    pending: local.filter((name) => !applied.has(name)),
    failed: rows.filter((row) => row.failed).map((row) => row.name),
    ahead: [...applied].filter((name) => !local.includes(name)),
  };
}

/** قبل الترحيل: أي ترحيل فاشل في القاعدة يوقف `prisma migrate deploy` (P3009)، ولو لم تعرفه هذه الصورة. */
function plan(schema) {
  if (schema.failed.length > 0) {
    complain(`FAILED migration recorded in the database: ${schema.failed.join(", ")}`);
    return EXIT.failed;
  }
  if (schema.pending.length > 0) {
    say(`pending ${schema.pending.length}: ${schema.pending.join(" ")}`);
    return EXIT.pending;
  }
  say(`up to date (${schema.latest})`);
  return EXIT.ok;
}

/** عند الإقلاع: يكفي أن كل ترحيلات هذه الصورة مطبَّقة. الأحدث منها لا يمنع (تراجع إلى صورة أقدم). */
function boot(schema) {
  if (schema.pending.length > 0) {
    complain(
      `the database schema is BEHIND this image; refusing to start. Not applied: ${schema.pending.join(", ")}`,
    );
    complain("Migrations are a separate step: run deploy/update.sh (docs/DEPLOYMENT.md).");
    return schema.failed.length > 0 ? EXIT.failed : EXIT.pending;
  }
  const newer = [...new Set([...schema.ahead, ...schema.failed])];
  if (newer.length > 0) complain(`note: migrations newer than this image: ${newer.join(", ")}`);
  say(`schema ok (${schema.latest})`);
  return EXIT.ok;
}

async function checkSchema(client, judge) {
  const schema = await readSchema(client);
  if (schema.state === "empty") {
    say("the database is empty");
    return EXIT.empty;
  }
  if (schema.state === "unmanaged") {
    complain("the database has tables but no Prisma migration history; refusing to touch it");
    return EXIT.unmanaged;
  }
  return judge(schema);
}

/** صفوف حقيقية: عميل غير العضو التجريبي، أو طلب ليس له، أو طلب تقييم. لا خيار يتجاوز هذا. */
async function realRows(client) {
  const { rows } = await client.query(
    `SELECT EXISTS (SELECT 1 FROM customers WHERE phone_e164 <> $1) AS customers,
       EXISTS (SELECT 1 FROM orders o WHERE NOT EXISTS
         (SELECT 1 FROM customers c WHERE c.id = o.customer_id AND c.phone_e164 = $1)) AS orders,
       EXISTS (SELECT 1 FROM assessment_requests) AS assessment_requests`,
    [DEMO_PHONE],
  );
  return Object.keys(rows[0]).filter((table) => rows[0][table]);
}

function isProduction(env) {
  return (
    env.NODE_ENV === "production" ||
    env.SITE_INDEXABLE === "true" ||
    !["", "off"].includes(env.PAYMENTS_MODE ?? "")
  );
}

async function checkSeed(client) {
  const real = await realRows(client);
  if (real.length > 0) {
    complain(`demo seed REFUSED: the database has real rows (${real.join(", ")})`);
    return EXIT.seedRefused;
  }
  if (isProduction(process.env) && process.env[SEED_FLAG] !== "yes") {
    complain(`demo seed REFUSED: this is a production environment and ${SEED_FLAG}=yes is not set`);
    return EXIT.seedRefused;
  }
  return EXIT.ok;
}

const COMMANDS = {
  plan: (client) => checkSchema(client, plan),
  boot: (client) => checkSchema(client, boot),
  seed: checkSeed,
};

const command = COMMANDS[process.argv[2] ?? ""];
if (command === undefined) {
  complain("usage: node deploy/db-check.mjs plan|boot|seed");
  process.exitCode = 2;
} else {
  let client;
  try {
    client = await connect();
    process.exitCode = await command(client);
  } catch (error) {
    // رسائل pg تذكر المضيف والمستخدم والقاعدة فقط، لا كلمة المرور
    complain(`cannot check the database: ${error.message || error.code || "unknown error"}`);
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => undefined);
  }
}
