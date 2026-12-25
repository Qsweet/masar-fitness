/**
 * التنظيف: معاملة واحدة تحت قفل يوقف إنشاء الطلبات، حذف بترتيب المفاتيح الأجنبية، ثم إعادة عدّ.
 * لا COMMIT إلا إن طابق كل عدد الخطة بالضبط وعادت كل المحفّزات مفعّلة. `--dry-run` يفعل كل شيء ثم يتراجع.
 * محفّزات منع الحذف تُعطَّل بالاسم داخل المعاملة وحدها (ALTER TABLE ... DISABLE TRIGGER معاملاتي): لا تراها
 * جلسة أخرى معطّلة أبدًا، وأي فشل يعيدها مع التراجع.
 */
import { archiveSeedCatalog, countSeedCatalog } from "./catalog.mjs";
import { blockingOrders, readOrders } from "./classify.mjs";
import { MAX_BACKUP_AGE_HOURS, pad, readBackupAgeHours, refuse, say, scalar } from "./lib.mjs";
import {
  assertKnownSchema,
  assertPlanSparesLedgers,
  countRows,
  deleteSteps,
  keptTables,
  ROOT_TABLES,
  triggerStates,
} from "./schema.mjs";

const LOCK_TIMEOUT = "15s";
const STATEMENT_TIMEOUT = "120s";
const TABLE_WIDTH = 28;
const NUMBER_WIDTH = 8;
const AUDIT_ACTION = "demo_data_purged";
const AUDIT_TABLE = "audit_logs";

/**
 * الحذف من جداول الطلبات والعملاء مستحيل دون تعليق محفّزات منع الحذف عليها. هذا قرار للمالك لا للأداة:
 * بلا الإقرار الصريح ترفض، ولا تعلّق شيئًا.
 */
export function assertGuardSuspensionAccepted(flags) {
  if (flags["suspend-delete-guards"] !== "yes") {
    refuse(
      "--suspend-delete-guards=yes is required: orders and customers carry delete-forbidding triggers, and the purge suspends them inside its own transaction (see the runbook, section 4, decision 1)",
    );
  }
}

export function assertBackup(flags, env, now) {
  if (flags["backup-verified"] !== "yes") {
    refuse("--backup-verified=yes is required: take and verify a backup first (see the runbook)");
  }
  const age = readBackupAgeHours(env, now);
  if (age !== null && (age < 0 || age > MAX_BACKUP_AGE_HOURS)) {
    refuse(`the last successful backup is not fresh (limit ${String(MAX_BACKUP_AGE_HOURS)}h)`);
  }
}

/** قفل يتعارض مع INSERT وUPDATE وDELETE على كل جدول يُحذف منه: لا طلب ولا عميل جديد حتى النهاية. */
async function lockTables(client, steps) {
  await client.query(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
  await client.query(`SET LOCAL statement_timeout = '${STATEMENT_TIMEOUT}'`);
  const tables = [...new Set([...steps.map((step) => step.table), ...ROOT_TABLES])];
  await client.query(
    `LOCK TABLE ${tables.join(", ")}, refunds, manual_payments IN SHARE ROW EXCLUSIVE MODE`,
  );
}

async function assertNothingNewer(client, cutoff) {
  if (cutoff > (await scalar(client, "SELECT now()"))) refuse("--cutoff is in the future");
  for (const table of ROOT_TABLES) {
    const newer = await countRows(client, table, "created_at > $1", [cutoff]);
    if (newer > 0) {
      refuse(`${String(newer)} row(s) in ${table} are newer than the cutoff: run inventory again`);
    }
  }
}

async function assertOrdersAreDemo(client, expected) {
  const orders = await readOrders(client);
  if (orders.length !== expected) {
    refuse(`--expect-orders=${String(expected)} but the database has ${String(orders.length)}`);
  }
  const blocking = blockingOrders(orders);
  if (blocking.length > 0) {
    const list = blocking.map((order) => `${order.reference} (${order.verdict.proof})`);
    refuse(`orders not provably demo: ${list.join("; ")}`);
  }
}

async function resolveLeads(client, flags, cutoff) {
  if (flags["delete-leads"] === undefined) return false;
  const leads = await countRows(client, "assessment_requests", "created_at <= $1", [cutoff]);
  if (Number(flags["delete-leads"]) !== leads) {
    refuse(`--delete-leads=${flags["delete-leads"]} but the database has ${String(leads)}`);
  }
  return true;
}

async function buildPlan(client, steps, cutoff) {
  const plan = [];
  for (const step of steps) {
    const before = await countRows(client, step.table);
    const doomed = await countRows(client, step.table, step.where, [cutoff]);
    plan.push({ ...step, before, doomed });
  }
  return plan;
}

async function deleteStep(client, step, cutoff) {
  if (step.guard !== null) {
    await client.query(`ALTER TABLE ${step.table} DISABLE TRIGGER ${step.guard}`);
  }
  const result = await client.query(`DELETE FROM ${step.table} WHERE ${step.where}`, [cutoff]);
  if (step.guard !== null) {
    await client.query(`ALTER TABLE ${step.table} ENABLE TRIGGER ${step.guard}`);
  }
  if (result.rowCount !== step.doomed) {
    throw new Error(
      `${step.table}: deleted ${String(result.rowCount)}, planned ${String(step.doomed)}`,
    );
  }
}

async function keptCounts(client, tables) {
  const counts = {};
  for (const table of tables) counts[table] = await countRows(client, `"${table}"`);
  return counts;
}

/** لا جدول خارج الخطة يتغير عدده، إلا التدقيق: يزيد بسطور الأرشفة وحدها (سطر التنظيف يُكتب بعد التحقق). */
async function verifyKept(client, kept, archivedRows) {
  const now = await keptCounts(client, Object.keys(kept));
  for (const [table, before] of Object.entries(kept)) {
    const expected = table === AUDIT_TABLE ? before + archivedRows : before;
    if (now[table] !== expected) {
      throw new Error(`${table}: ${String(now[table])} rows, expected ${String(expected)}`);
    }
  }
}

async function verify(client, plan, kept, triggers, archivedRows) {
  for (const step of plan) {
    const after = await countRows(client, step.table);
    if (after !== step.before - step.doomed) {
      throw new Error(
        `${step.table}: ${String(after)} rows remain, expected ${String(step.before - step.doomed)}`,
      );
    }
  }
  await verifyKept(client, kept, archivedRows);
  if ((await triggerStates(client)) !== triggers) throw new Error("a trigger was left disabled");
  const seed = await countSeedCatalog(client);
  if (seed.products + seed.promotions !== 0) throw new Error("demo catalog rows are still active");
}

async function writeAudit(client, plan, archived, cutoff) {
  const data = { source: "deploy/demo-purge", cutoff: cutoff.toISOString(), ...archived };
  for (const step of plan) data[`deleted_${step.table}`] = step.doomed;
  await client.query(
    `INSERT INTO audit_logs
       (id, club_id, entity_type, entity_id, action, from_state, to_state, actor, data, created_at)
     SELECT gen_random_uuid(), id, 'club', id, $1, NULL, NULL, 'system', $2::jsonb, now()
     FROM clubs ORDER BY id LIMIT 1`,
    [AUDIT_ACTION, JSON.stringify(data)],
  );
}

function printPlan(plan, seed) {
  say(
    `${pad("table", TABLE_WIDTH)} ${pad("before", NUMBER_WIDTH)} ${pad("delete", NUMBER_WIDTH)} after`,
  );
  for (const step of plan) {
    say(
      `${pad(step.table, TABLE_WIDTH)} ${pad(step.before, NUMBER_WIDTH)} ${pad(step.doomed, NUMBER_WIDTH)} ${String(step.before - step.doomed)}`,
    );
  }
  say(
    `archive demo add-on products: ${String(seed.products)}, demo coupons: ${String(seed.promotions)}`,
  );
}

async function execute(client, flags, cutoff) {
  const deleteLeads = await resolveLeads(client, flags, cutoff);
  const steps = deleteSteps(deleteLeads);
  assertPlanSparesLedgers(steps);
  const plan = await buildPlan(client, steps, cutoff);
  const seed = await countSeedCatalog(client);
  printPlan(plan, seed);
  const work = plan.reduce((sum, step) => sum + step.doomed, 0) + seed.products + seed.promotions;
  if (work === 0) return null;
  const kept = await keptCounts(client, await keptTables(client, steps));
  const triggers = await triggerStates(client);
  for (const step of plan) await deleteStep(client, step, cutoff);
  const archived = await archiveSeedCatalog(client);
  if (archived.products !== seed.products || archived.promotions !== seed.promotions) {
    throw new Error("archived demo catalog rows do not match the plan");
  }
  await verify(client, plan, kept, triggers, archived.products + archived.promotions);
  await writeAudit(
    client,
    plan,
    { archived_products: archived.products, archived_promotions: archived.promotions },
    cutoff,
  );
  return "verified: every count matches the plan";
}

export async function runPurge(client, flags, cutoff, expectedOrders) {
  const dryRun = flags["dry-run"] === "yes";
  let committed = false;
  await client.query("BEGIN");
  try {
    await assertKnownSchema(client);
    await lockTables(client, deleteSteps(true));
    await assertNothingNewer(client, cutoff);
    await assertOrdersAreDemo(client, expectedOrders);
    const outcome = await execute(client, flags, cutoff);
    if (outcome === null) {
      say("NOTHING TO PURGE: no row matches, nothing changed");
    } else if (dryRun) {
      say(`DRY RUN, rolled back, nothing changed (${outcome})`);
    } else {
      await client.query("COMMIT");
      committed = true;
      say(`COMMITTED (${outcome})`);
    }
  } finally {
    if (!committed) await client.query("ROLLBACK");
  }
}
