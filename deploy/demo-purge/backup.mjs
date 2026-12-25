/**
 * بوابة النسخة الاحتياطية: إقرار المشغّل، ثم سجلّا deploy/backup في `BACKUP_STATUS_DIR` (يُركَّب للقراءة في
 * حاوية الموقع). `last-success.json` يكتبه `backup.sh run`، و`last-drill.json` يكتبه `restore.sh` بعد أن
 * يسترجع اللقطة فعلًا إلى قاعدة جانبية ويعدّ جداولها وصفوفها: دليل أن النسخة تُقرأ، لا أنها كُتبت فقط.
 * بلا مجلد مضبوط (تطوير واختبار) يبقى إقرار المشغّل وحده.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { refuse } from "./lib.mjs";

const HOUR_MS = 3_600_000;
/** نسخة أقدم من هذا لا تُعدّ «حديثة» للتنظيف (الدليل يأخذ نسخة قبل دقائق). */
export const MAX_BACKUP_AGE_HOURS = 6;
const BACKUP_RECORD = "last-success.json";
const DRILL_RECORD = "last-drill.json";

function readRecord(dir, name) {
  try {
    return JSON.parse(readFileSync(join(dir, name), "utf8"));
  } catch {
    return null;
  }
}

function assertFreshBackup(record, now) {
  if (record === null)
    refuse(`no readable ${BACKUP_RECORD} in BACKUP_STATUS_DIR: run the backup first`);
  const finished = new Date(record.finishedAt);
  if (record.ok !== true || Number.isNaN(finished.getTime())) {
    refuse(`${BACKUP_RECORD} does not record a successful backup`);
  }
  const age = (now.getTime() - finished.getTime()) / HOUR_MS;
  if (age < 0 || age > MAX_BACKUP_AGE_HOURS) {
    refuse(`the last successful backup is not fresh (limit ${String(MAX_BACKUP_AGE_HOURS)}h)`);
  }
}

const SHORT_ID = 8;

/** restic يقبل المعرّف كاملًا أو مختصرًا: السجلان قد يحملان الطولين. */
function sameSnapshot(drilled, backed) {
  if (typeof drilled !== "string" || typeof backed !== "string") return false;
  if (drilled.length < SHORT_ID || backed.length < SHORT_ID) return false;
  return drilled.startsWith(backed) || backed.startsWith(drilled);
}

/** تجربة استرجاع ناجحة للّقطة نفسها، إلى قاعدة جانبية، بجداول وصفوف معدودة. */
function assertRestoreDrill(drill, backup) {
  const proven =
    drill !== null &&
    drill.ok === true &&
    drill.mode === "scratch" &&
    sameSnapshot(drill.snapshot, backup.snapshot) &&
    Number.isInteger(drill.tables) &&
    drill.tables > 0 &&
    Number.isInteger(drill.rows) &&
    drill.rows > 0;
  if (!proven) {
    refuse(
      `${DRILL_RECORD} does not record a restore drill of the latest backup: run deploy/backup/restore.sh after the backup`,
    );
  }
}

export function assertBackup(flags, env, now) {
  if (flags["backup-verified"] !== "yes") {
    refuse("--backup-verified is required: take and verify a backup first (see the runbook)");
  }
  const dir = env.BACKUP_STATUS_DIR;
  if (!dir) return;
  const backup = readRecord(dir, BACKUP_RECORD);
  assertFreshBackup(backup, now);
  assertRestoreDrill(readRecord(dir, DRILL_RECORD), backup);
}

/** أعلام بيع غير سرية في بيئة الحاوية نفسها التي يعمل بها الموقع: مفتوحة تعني أن طلبًا حقيقيًا قد يصل الآن. */
export function openSalesFlags(env) {
  const open = [];
  if (env.CHECKOUT_ENABLED === "true") open.push("CHECKOUT_ENABLED=true");
  if (env.ONLINE_SALES_ENABLED === "yes") open.push("ONLINE_SALES_ENABLED=yes");
  // وضع المعاينة يفتح بيع يلا ستارت وحده، بلا ONLINE_SALES_ENABLED (apps/web/src/server/online/config.ts)
  if (env.ONLINE_PREVIEW === "yes") open.push("ONLINE_PREVIEW=yes");
  return open;
}

const SEED_FLAG = "SEED_DEMO_DATA";

/**
 * deploy/start.sh يبذر البيانات التجريبية عند كل إقلاع إن كان `SEED_DEMO_DATA=yes`، وdb-check يسمح به متى
 * خلت القاعدة من صفوف حقيقية: وهذه حالها بعد التنظيف بالضبط. فأي إعادة تشغيل بعده تعيد ما حُذف.
 */
export const demoSeedRequested = (env) => env[SEED_FLAG] === "yes";

export function assertNoDemoSeed(env) {
  if (demoSeedRequested(env)) {
    refuse(
      `${SEED_FLAG}=yes is set in this container: the next restart would seed demo data again. Turn it off first (runbook step 1)`,
    );
  }
}

export function assertSalesClosed(env) {
  const open = openSalesFlags(env);
  if (open.length > 0) {
    refuse(
      `sales are open in this container (${open.join(", ")}): close them first (runbook step 1)`,
    );
  }
}
