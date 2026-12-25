/**
 * التنظيف: معاملة واحدة تحت قفل يوقف إنشاء الطلبات والعملاء، حذف بترتيب المفاتيح الأجنبية، تصفير الأرصدة
 * التجريبية بقيد عكسي، ثم إعادة عدّ. لا COMMIT إلا إن طابق كل عدد الخطة بالضبط وعادت كل المحفّزات مفعّلة.
 * `--dry-run` يفعل كل شيء ثم يتراجع.
 * محفّزات منع الحذف تُعلَّق بالاسم داخل المعاملة وحدها (ALTER TABLE ... DISABLE TRIGGER معاملاتي): لا تراها
 * جلسة أخرى معلّقة أبدًا، وأي فشل أو انقطاع يعيدها مع التراجع. الدفتر والتدقيق لا يُعلَّق لهما حارس.
 */
import { archiveSeedCatalog, countSeedCatalog } from "./catalog.mjs";
import { blockingOrders, readOrders } from "./classify.mjs";
import { connect, pad, refuse, say, scalar } from "./lib.mjs";
import {
  abnormalTriggers,
  assertKnownSchema,
  assertPlanSparesLedgers,
  countRows,
  LEAD_REQUESTS,
  lockOrder,
  presentSteps,
  rootTables,
} from "./schema.mjs";
import { snapshotKept, verify } from "./verify.mjs";
import { blockingWallets, readWallets, zeroingPlan, zeroWallets } from "./wallets.mjs";

/**
 * أقصر من مهلة كشف التشابك في PostgreSQL (ثانية واحدة افتراضيًا): إن كان الموقع يمسك قفلًا نحتاجه
 * انسحبت الأداة قبل أن يُلغى طلب عميل.
 */
const LOCK_TIMEOUT = "800ms";
const STATEMENT_TIMEOUT = "120s";
const LOCK_NOT_AVAILABLE = "55P03";
const TABLE_WIDTH = 28;
const NUMBER_WIDTH = 8;
const AUDIT_ACTION = "demo_data_purged";
const LEAD_TABLES = ["assessment_requests", LEAD_REQUESTS];

/** الموقع يمسك قفلًا: لم يتغير شيء، والمحاولة تُعاد. */
export class Busy extends Error {}
/** انقطع الاتصال أثناء COMMIT: لا يُعرف هل اعتُمد. */
export class UnknownOutcome extends Error {}

/**
 * الحذف من جداول الطلبات والعملاء مستحيل دون تعليق محفّزات منع الحذف عليها. هذا قرار للمالك لا للأداة:
 * بلا الإقرار الصريح ترفض، ولا تعلّق شيئًا.
 */
export function assertGuardSuspensionAccepted(flags) {
  if (flags["suspend-delete-guards"] !== "yes") {
    refuse(
      "--suspend-delete-guards is required: orders and customers carry delete-forbidding triggers, and the purge suspends them inside its own transaction (see the runbook, section 4, decision 1)",
    );
  }
}

/** EXCLUSIVE يمنع كل كتابة وكل `SELECT ... FOR UPDATE` على هذه الجداول، ويترك القراءة العادية للموقع. */
async function lockTables(client, steps) {
  await client.query(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
  await client.query(`SET LOCAL statement_timeout = '${STATEMENT_TIMEOUT}'`);
  try {
    for (const table of lockOrder(steps)) {
      await client.query(`LOCK TABLE ${table} IN EXCLUSIVE MODE`);
    }
  } catch (error) {
    if (error.code === LOCK_NOT_AVAILABLE) throw new Busy();
    throw error;
  }
}

async function assertGuardsIntact(client) {
  const abnormal = await abnormalTriggers(client);
  if (abnormal.length > 0) refuse(`triggers are not enabled: ${abnormal.join(", ")}`);
}

async function assertNothingNewer(client, steps, cutoff) {
  if (cutoff > (await scalar(client, "SELECT now()"))) refuse("--cutoff is in the future");
  for (const table of rootTables(steps)) {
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

async function assertWalletsAreDemo(client, expected) {
  const wallets = await readWallets(client);
  const blocking = blockingWallets(wallets);
  if (blocking.length > 0) {
    refuse(`${String(blocking.length)} wallet(s) hold funding that is not provably preview`);
  }
  const plan = zeroingPlan(wallets);
  if (plan.count !== expected.count || plan.total !== expected.total) {
    refuse(
      `--expect-wallet-zeroing=${String(expected.count)}:${String(expected.total)} but the database has ${String(plan.count)}:${String(plan.total)}`,
    );
  }
  return wallets;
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

const doomedIn = (plan, tables) =>
  plan.filter((step) => tables.includes(step.table)).reduce((sum, step) => sum + step.doomed, 0);

/** العملاء وطلبات الزوار بلا دليل «تجريبي» من البيانات: المشغّل يؤكد عددهما كما طبعه الجرد. */
function assertCountsConfirmed(plan, expected) {
  const customers = doomedIn(plan, ["customers"]);
  if (customers !== expected.customers) {
    refuse(
      `--expect-customers=${String(expected.customers)} but ${String(customers)} would be deleted`,
    );
  }
  const leads = doomedIn(plan, LEAD_TABLES);
  if (leads !== expected.leads) {
    refuse(`--expect-leads=${String(expected.leads)} but ${String(leads)} would be deleted`);
  }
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

async function writeAudit(client, plan, done, cutoff) {
  const data = { source: "deploy/demo-purge", cutoff: cutoff.toISOString(), ...done };
  for (const step of plan) data[`deleted_${step.table}`] = step.doomed;
  await client.query(
    `INSERT INTO audit_logs
       (id, club_id, entity_type, entity_id, action, from_state, to_state, actor, data, created_at)
     SELECT gen_random_uuid(), id, 'club', id, $1, NULL, NULL, 'system', $2::jsonb, now()
     FROM clubs ORDER BY id LIMIT 1`,
    [AUDIT_ACTION, JSON.stringify(data)],
  );
}

function printPlan(plan, seed, zeroing) {
  say(
    `${pad("table", TABLE_WIDTH)} ${pad("before", NUMBER_WIDTH)} ${pad("delete", NUMBER_WIDTH)} after`,
  );
  for (const step of plan) {
    say(
      `${pad(step.table, TABLE_WIDTH)} ${pad(step.before, NUMBER_WIDTH)} ${pad(step.doomed, NUMBER_WIDTH)} ${String(step.before - step.doomed)}`,
    );
  }
  say(
    `zero preview-funded wallets: ${String(zeroing.count)} (${String(zeroing.total)} halalas, by reversing ledger entries)`,
  );
  say(
    `archive demo add-on products: ${String(seed.products)}, demo coupons: ${String(seed.promotions)}`,
  );
}

async function execute(client, steps, plan, wallets, cutoff) {
  const seed = await countSeedCatalog(client);
  const zeroing = zeroingPlan(wallets);
  printPlan(plan, seed, zeroing);
  const work =
    doomedIn(
      plan,
      steps.map((step) => step.table),
    ) + zeroing.count;
  if (work + seed.products + seed.promotions === 0) return null;
  const before = await snapshotKept(client, steps);
  for (const step of plan) await deleteStep(client, step, cutoff);
  const zeroed = await zeroWallets(client, wallets, cutoff);
  const archived = await archiveSeedCatalog(client);
  if (archived.products !== seed.products || archived.promotions !== seed.promotions) {
    throw new Error("archived demo catalog rows do not match the plan");
  }
  await verify(client, plan, before, zeroed.count);
  await writeAudit(
    client,
    plan,
    {
      archived_products: archived.products,
      archived_promotions: archived.promotions,
      zeroed_wallets: zeroed.count,
      zeroed_minor: zeroed.total,
    },
    cutoff,
  );
  return "verified: every count matches the plan";
}

async function prepare(client, expected, cutoff) {
  await assertKnownSchema(client);
  const steps = await presentSteps(client);
  assertPlanSparesLedgers(steps);
  await lockTables(client, steps);
  await assertGuardsIntact(client);
  await assertNothingNewer(client, steps, cutoff);
  await assertOrdersAreDemo(client, expected.orders);
  const wallets = await assertWalletsAreDemo(client, expected.wallets);
  const plan = await buildPlan(client, steps, cutoff);
  assertCountsConfirmed(plan, expected);
  return { steps, plan, wallets };
}

/** الإيداع نفسه: إن انقطع الاتصال أثناءه فلا يُعرف هل اعتُمد، ولا يُقال «تراجع كل شيء». */
async function commit(client) {
  try {
    await client.query("COMMIT");
  } catch {
    throw new UnknownOutcome();
  }
}

/** بعد الإيداع، باتصال جديد لا يرى شيئًا من معاملتنا: كل محفّز في القاعدة مفعّل. */
async function assertGuardsOnFreshConnection() {
  const fresh = await connect();
  try {
    const abnormal = await abnormalTriggers(fresh);
    if (abnormal.length > 0) {
      throw new Error(`COMMITTED, but triggers are not enabled: ${abnormal.join(", ")}`);
    }
  } finally {
    await fresh.end().catch(() => undefined);
  }
}

export async function runPurge(client, flags, cutoff, expected) {
  const dryRun = flags["dry-run"] === "yes";
  let open = true;
  await client.query("BEGIN");
  try {
    const { steps, plan, wallets } = await prepare(client, expected, cutoff);
    const outcome = await execute(client, steps, plan, wallets, cutoff);
    if (outcome === null) {
      say("NOTHING TO PURGE: no row matches, nothing changed");
    } else if (dryRun) {
      say(`DRY RUN, rolled back, nothing changed (${outcome})`);
    } else {
      open = false;
      await commit(client);
      await assertGuardsOnFreshConnection();
      say(`COMMITTED (${outcome}; every trigger is enabled)`);
    }
  } finally {
    // اتصال مقطوع لا يقبل ROLLBACK: الخادم تراجع عن المعاملة بنفسه
    if (open) await client.query("ROLLBACK").catch(() => undefined);
  }
}
