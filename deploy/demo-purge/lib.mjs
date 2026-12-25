/**
 * مشترك أداة تنظيف البيانات التجريبية (deploy/demo-purge.mjs): الاتصال، الوسائط، رموز الخروج، والطباعة.
 * لا يطبع عنوان القاعدة ولا سرًّا ولا اسم عميل ولا جوالًا كاملًا.
 */
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** عقد مع الدليل التشغيلي: 0 نجاح، 2 استعمال خاطئ، 20 رفض بشرط أمان (لم يتغير شيء)، 1 فشل (تراجع كامل). */
export const EXIT = { ok: 0, failed: 1, usage: 2, refused: 20 };

const CONNECT_TIMEOUT_MS = 5000;
const QUERY_TIMEOUT_MS = 120_000;
const MASK_VISIBLE_DIGITS = 2;
/** طابع UTC كامل بالثواني أو بالميلي ثانية، كما تطبعه inventory. */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const COUNT = /^(0|[1-9][0-9]*)$/;

const db = fileURLToPath(new URL("../../packages/db/", import.meta.url));

export const say = (line = "") => process.stdout.write(`${line}\n`);
export const section = (title) => say(`\n== ${title} ==`);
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
  // انقطاع الاتصال خارج استعلام يصل حدثًا لا استثناءً: بلا مستمع يطبع Node أثره الخام ويخرج
  client.on("error", (error) => {
    client.lost = error;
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

/** خطأ في كتابة الأمر: يخرج بالرمز 2 قبل أي اتصال بالقاعدة. */
export class UsageError extends Error {}

/**
 * `spec` يسمّي كل علم ونوعه: `value` يلزمه `=قيمة`، و`boolean` يُقبل عاريًا أو `=yes` وحدهما. أي شيء آخر
 * (علم مجهول، مكرر، `--dry-run=true`) خطأ استعمال: قيمة لم تُفهم لا تُحسب «لا» أبدًا.
 */
export function parseFlags(args, spec) {
  const flags = {};
  for (const arg of args) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    // hasOwn: اسم مثل `--constructor` ليس علمًا ولو وُجد في سلسلة النموذج
    if (match === null || !Object.hasOwn(spec, match[1])) {
      throw new UsageError(`unknown argument: ${arg}`);
    }
    const [, name, value] = match;
    if (Object.hasOwn(flags, name)) throw new UsageError(`--${name} is given twice`);
    flags[name] = flagValue(spec[name], name, value, arg);
  }
  return flags;
}

function flagValue(kind, name, value, arg) {
  if (kind === "boolean") {
    if (value === undefined || value === "yes") return "yes";
    throw new UsageError(`--${name} takes no value (or =yes); "${arg}" is not understood`);
  }
  if (value === undefined || value === "") {
    throw new UsageError(`--${name} needs a value: --${name}=...`);
  }
  return value;
}

export function parseCount(value) {
  return typeof value === "string" && COUNT.test(value) ? Number(value) : null;
}

export function parseCutoff(value) {
  if (typeof value !== "string" || !ISO_UTC.test(value)) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** `<عدد>:<مجموع بالهللة>` كما يطبعه الجرد لتصفير المحافظ. */
export function parsePair(value) {
  const match = /^(0|[1-9][0-9]*):(0|[1-9][0-9]*)$/.exec(typeof value === "string" ? value : "");
  return match === null ? null : { count: Number(match[1]), total: Number(match[2]) };
}

/** هل الجدول موجود في هذا المخطط؟ (جداول فروع موازية قد لا تكون وصلت بعد.) */
export async function tableExists(client, table) {
  return (await scalar(client, "SELECT to_regclass($1) IS NOT NULL", [table])) === true;
}

/** آخر رقمين فقط: يكفي للمطابقة اليدوية ولا يعرّف صاحبه. */
export function maskPhone(phone) {
  const visible = phone.slice(-MASK_VISIBLE_DIGITS);
  return `${phone.slice(0, MASK_VISIBLE_DIGITS + 1)}${"*".repeat(phone.length - 2 * MASK_VISIBLE_DIGITS - 1)}${visible}`;
}

export function pad(text, width) {
  return String(text).padEnd(width);
}
