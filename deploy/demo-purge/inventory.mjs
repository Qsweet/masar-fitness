/**
 * الجرد: قراءة فقط في معاملة READ ONLY. يطبع أعدادًا وصفوفًا لا تعرّف أحدًا (رقم الطلب، التاريخ، المبلغ
 * بالهللة، الحالة، المزوّد، شكل معرّف الدفعة، اسم المنتج)، وجوالات مقنّعة، ثم حكمًا صريحًا.
 */
import {
  NEW_NAME,
  readProducts,
  readPromotions,
  readRenameTargets,
  scanOldName,
} from "./catalog.mjs";
import { demoSeedRequested, openSalesFlags } from "./backup.mjs";
import { blockingOrders, paymentIdShape, readOrders } from "./classify.mjs";
import {
  printCustomers,
  printLeads,
  printMoney,
  printNewerRows,
  printWallets,
} from "./inventory-people.mjs";
import { pad, rows, say, scalar, section } from "./lib.mjs";
import { abnormalTriggers, assertKnownSchema, countRows, presentSteps } from "./schema.mjs";
import { blockingWallets, readWallets, zeroingPlan } from "./wallets.mjs";

const MAX_LISTED = 200;
const TABLE_WIDTH = 34;
const REF_WIDTH = 13;
const STATUS_WIDTH = 17;
const MODES_WIDTH = 32;
const PROVIDER_WIDTH = 11;
const SHAPE_WIDTH = 14;
const MONEY_WIDTH = 9;
const SLUG_WIDTH = 22;
const KIND_WIDTH = 16;
/** أعلام بيئة غير سرية تحدد وضع النشر. قيمها كلمات قصيرة (yes، live، true)، لا مفاتيح. */
const SEED_FLAGS = ["SEED_DEMO_DATA", "SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION"];
const MODE_FLAGS = [
  "PAYMENTS_MODE",
  "CHECKOUT_ENABLED",
  "ONLINE_SALES_ENABLED",
  "CHECKOUT_PREVIEW",
  "ONLINE_PREVIEW",
  "SITE_INDEXABLE",
];

async function printHeader(client) {
  const now = await scalar(client, "SELECT date_trunc('milliseconds', now())");
  say(`database: ${await scalar(client, "SELECT current_database()")}`);
  say(`inventory time (use as --cutoff): ${now.toISOString()}`);
  say(MODE_FLAGS.map((name) => `${name}=${process.env[name] || "(unset)"}`).join("  "));
  // أعلام البذرة: الاسم ونعم أو لا وحدهما
  say(SEED_FLAGS.map((name) => `${name}=${process.env[name] === "yes" ? "yes" : "no"}`).join("  "));
  return now;
}

async function printTableCounts(client) {
  section("rows per table");
  const tables = await rows(
    client,
    `SELECT tablename FROM pg_tables WHERE schemaname = current_schema()
       AND tablename <> '_prisma_migrations' ORDER BY tablename`,
  );
  for (const { tablename } of tables) {
    say(`${pad(tablename, TABLE_WIDTH)} ${String(await countRows(client, `"${tablename}"`))}`);
  }
  const sequence = await scalar(client, "SELECT last_value FROM order_reference_seq");
  say(`${pad("order_reference_seq.last_value", TABLE_WIDTH)} ${String(sequence)}`);
}

function orderLine(order) {
  const modes = `attempts=${String(order.attempts)}/live=${String(order.live_attempts)}/incidents=${String(order.incidents)}`;
  return [
    pad(order.reference, REF_WIDTH),
    order.created_at.toISOString(),
    pad(order.total_minor, MONEY_WIDTH),
    pad(order.status, STATUS_WIDTH),
    pad(order.paid_provider ?? "-", PROVIDER_WIDTH),
    pad(paymentIdShape(order), SHAPE_WIDTH),
    pad(modes, MODES_WIDTH),
    `[${order.verdict.demo ? "demo" : "REAL?"}: ${order.verdict.proof}]`,
    order.item ?? "-",
  ].join(" ");
}

function printOrders(orders) {
  section(`orders (${String(orders.length)})`);
  say(
    "reference, created, total (halalas), status, provider, payment id, attempts/incidents, proof, item",
  );
  for (const order of orders.slice(0, MAX_LISTED)) say(orderLine(order));
  if (orders.length > MAX_LISTED) say(`... ${String(orders.length - MAX_LISTED)} more not listed`);
  const byProof = new Map();
  for (const { verdict } of orders)
    byProof.set(verdict.proof, (byProof.get(verdict.proof) ?? 0) + 1);
  for (const [proof, count] of byProof) say(`  ${String(count)} x ${proof}`);
  const paid = orders.filter((order) => order.paid);
  const revenue = paid.reduce((sum, order) => sum + order.total_minor, 0);
  say(`paid orders: ${String(paid.length)}, paid total: ${String(revenue)} halalas`);
}

async function printCatalog(client) {
  section("catalog (kept; demo rows are archived by purge, prices never change)");
  for (const product of await readProducts(client)) {
    const price = product.price_minor === null ? "-" : String(product.price_minor);
    say(
      `${pad(product.slug, SLUG_WIDTH)} ${pad(product.kind, KIND_WIDTH)} ${pad(product.status, MONEY_WIDTH)} ${pad(price, MONEY_WIDTH)} ${product.name_ar} / ${product.name_en}  ${product.marker}`,
    );
  }
  for (const promotion of await readPromotions(client)) {
    say(
      `promotion ${pad(promotion.code ?? "(automatic)", SLUG_WIDTH)} ${pad(promotion.status, MONEY_WIDTH)} ${promotion.marker}`,
    );
  }
  section("settings and staff (kept untouched)");
  for (const club of await rows(
    client,
    `SELECT slug, membership_start_rule::text AS rule, order_payment_window_minutes AS minutes,
       vat_rate_bps FROM clubs ORDER BY id`,
  )) {
    say(
      `club ${club.slug}: membership_start_rule=${club.rule ?? "(unset)"} payment_window_minutes=${String(club.minutes)} vat_rate_bps=${String(club.vat_rate_bps)}`,
    );
  }
  for (const staff of await rows(
    client,
    `SELECT role::text AS role, status::text AS status, count(*)::int AS n,
       count(*) FILTER (WHERE email LIKE '%@preview.invalid')::int AS preview
     FROM staff_users GROUP BY role, status ORDER BY role, status`,
  )) {
    say(
      `staff ${staff.role}/${staff.status}: ${String(staff.n)} (preview reviewer accounts: ${String(staff.preview)})`,
    );
  }
}

async function printOldName(client) {
  section("old product name");
  const targets = await readRenameTargets(client);
  for (const target of targets) {
    say(
      `rename target: ${target.slug} (${target.status}) "${target.name_ar}" / "${target.name_en}" -> "${NEW_NAME.ar}" / "${NEW_NAME.en}"`,
    );
  }
  say(`rename command: rename --expect-products=${String(targets.length)}`);
  say(
    "columns matching the old name (an ordinary Arabic word too; review, nothing here is edited):",
  );
  for (const hit of await scanOldName(client))
    say(`  ${pad(hit.place, TABLE_WIDTH)} ${String(hit.rows)}`);
}

async function printGuards(client) {
  section("delete guards (triggers)");
  const abnormal = await abnormalTriggers(client);
  say(`triggers not enabled: ${String(abnormal.length)}`);
  for (const state of abnormal) say(`  ${state}`);
  return abnormal;
}

function printBlockers(found) {
  const { orders, wallets, triggers } = found;
  if (orders.length > 0) {
    say(`DO NOT PURGE: ${String(orders.length)} order(s) cannot be proven demo from data:`);
    for (const order of orders) say(`  ${order.reference}: ${order.verdict.proof}`);
  }
  if (wallets.length > 0) {
    say(`DO NOT PURGE: ${String(wallets.length)} wallet(s) hold funding not provable as preview.`);
  }
  if (triggers.length > 0) {
    say(
      `DO NOT PURGE: ${String(triggers.length)} trigger(s) are not enabled; engineering must look.`,
    );
  }
  return orders.length + wallets.length + triggers.length > 0;
}

/** الأعداد كما سيحسبها التنظيف عند هذا الحدّ: المشغّل ينسخ السطر ولا يحسب شيئًا. */
async function purgeArguments(client, orders, wallets, cutoff) {
  const doomed = {};
  for (const step of await presentSteps(client)) {
    doomed[step.table] = await countRows(client, step.table, step.where, [cutoff]);
  }
  const zeroing = zeroingPlan(wallets);
  return [
    `--expect-orders=${String(orders.length)}`,
    `--expect-customers=${String(doomed.customers)}`,
    `--expect-leads=${String(doomed.assessment_requests + (doomed.lead_requests ?? 0))}`,
    `--expect-wallet-zeroing=${String(zeroing.count)}:${String(zeroing.total)}`,
    `--cutoff=${cutoff.toISOString()}`,
  ].join(" ");
}

async function printVerdict(client, found, cutoff) {
  section("verdict");
  const blocked = printBlockers({
    orders: blockingOrders(found.orders),
    wallets: blockingWallets(found.wallets),
    triggers: found.triggers,
  });
  if (blocked) return false;
  say(`PURGE-ELIGIBLE: all ${String(found.orders.length)} order(s) are provably demo or unpaid.`);
  const open = openSalesFlags(process.env);
  if (open.length > 0) {
    say(
      `SALES ARE OPEN (${open.join(", ")}): purge refuses until they are closed (runbook step 1).`,
    );
  }
  if (demoSeedRequested(process.env)) {
    say("SEED_DEMO_DATA=yes: purge and rename refuse until it is turned off (runbook step 1).");
  }
  say(`purge arguments: ${await purgeArguments(client, found.orders, found.wallets, cutoff)}`);
  return true;
}

export async function runInventory(client, since = null) {
  await client.query("BEGIN TRANSACTION READ ONLY");
  const cutoff = await printHeader(client);
  await assertKnownSchema(client);
  await printTableCounts(client);
  const orders = await readOrders(client);
  printOrders(orders);
  await printCustomers(client, cutoff);
  const wallets = await readWallets(client);
  printWallets(wallets);
  await printMoney(client);
  await printLeads(client);
  if (since !== null) await printNewerRows(client, since);
  await printCatalog(client);
  await printOldName(client);
  const triggers = await printGuards(client);
  const eligible = await printVerdict(client, { orders, wallets, triggers }, cutoff);
  await client.query("ROLLBACK");
  return eligible;
}
