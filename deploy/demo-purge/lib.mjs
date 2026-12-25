/**
 * مشترك أداة تنظيف البيانات التجريبية (deploy/demo-purge.mjs): الاتصال، الوسائط، رموز الخروج، والطباعة.
 * لا يطبع عنوان القاعدة ولا سرًّا ولا اسم عميل ولا جوالًا كاملًا.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** عقد مع الدليل التشغيلي: 0 نجاح، 2 استعمال خاطئ، 20 رفض بشرط أمان (لم يتغير شيء)، 1 فشل (تراجع كامل). */
export const EXIT = { ok: 0, failed: 1, usage: 2, refused: 20 };

const CONNECT_TIMEOUT_MS = 5000;
const QUERY_TIMEOUT_MS = 120_000;
const MASK_VISIBLE_DIGITS = 2;
const HOUR_MS = 3_600_000;
/** نسخة احتياطية أقدم من هذا لا تُعدّ «حديثة» للتنظيف (الدليل يأخذ نسخة قبل دقائق). */
export const MAX_BACKUP_AGE_HOURS = 6;
const BACKUP_RECORD = "last-success.json";
/** طابع UTC كامل بالثواني أو بالميلي ثانية، كما تطبعه inventory. */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const COUNT = /^(0|[1-9][0-9]*)$/;

const db = fileURLToPath(new URL("../../packages/db/", import.meta.url));

export const say = (line = "") => process.stdout.write(`${line}\n`);
export const complain = (line) => process.stderr.write(`demo-purge: ${line}\n`);

/** رفض بشرط أمان: يُلتقط في المدخل ويخرج بالرمز 20 دون أي كتابة. */
export class Refusal extends Error {}

export function refuse(message) {
  throw new Refusal(message);
}

/** `pg` ليس اعتمادية مباشرة: يُؤخذ مما يستعمله محوّل Prisma نفسه (كما في db-check.mjs). */
function loadPg() {
  const adapter = createRequire(join(db, "package.json")).resolve("@prisma/adapter-pg");
  return createRequire(adapter)("pg");
}

export async function connect() {
  const { Client } = loadPg();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
  });
  await client.connect();
  return client;
}

export async function rows(client, text, values = []) {
  const result = await client.query(text, values);
  return result.rows;
}

export async function scalar(client, text, values = []) {
  const [row] = await rows(client, text, values);
  return row === undefined ? undefined : Object.values(row)[0];
}

/** `--key=value` و`--flag` فقط؛ أي شيء آخر استعمال خاطئ. */
export function parseFlags(args, allowed) {
  const flags = {};
  for (const arg of args) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (match === null || !allowed.includes(match[1])) return null;
    flags[match[1]] = match[2] ?? "yes";
  }
  return flags;
}

export function parseCount(value) {
  return typeof value === "string" && COUNT.test(value) ? Number(value) : null;
}

export function parseCutoff(value) {
  if (typeof value !== "string" || !ISO_UTC.test(value)) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** آخر رقمين فقط: يكفي للمطابقة اليدوية ولا يعرّف صاحبه. */
export function maskPhone(phone) {
  const visible = phone.slice(-MASK_VISIBLE_DIGITS);
  return `${phone.slice(0, MASK_VISIBLE_DIGITS + 1)}${"*".repeat(phone.length - 2 * MASK_VISIBLE_DIGITS - 1)}${visible}`;
}

/**
 * سجل آخر نسخة ناجحة الذي يكتبه deploy/backup/backup.sh ويُركَّب للقراءة في حاوية الموقع
 * (`BACKUP_STATUS_DIR`). بلا مجلد مضبوط (تطوير واختبار) يعود null ويبقى إقرار المشغّل وحده.
 */
export function readBackupAgeHours(env, now) {
  const dir = env.BACKUP_STATUS_DIR;
  if (!dir) return null;
  let record;
  try {
    record = JSON.parse(readFileSync(join(dir, BACKUP_RECORD), "utf8"));
  } catch {
    return refuse(`no readable ${BACKUP_RECORD} in BACKUP_STATUS_DIR: run the backup first`);
  }
  const finished = new Date(record.finishedAt);
  if (record.ok !== true || Number.isNaN(finished.getTime())) {
    return refuse(`${BACKUP_RECORD} does not record a successful backup`);
  }
  return (now.getTime() - finished.getTime()) / HOUR_MS;
}

export function pad(text, width) {
  return String(text).padEnd(width);
}
