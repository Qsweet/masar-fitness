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
import { blockingOrders, paymentIdShape, readOrders } from "./classify.mjs";
import { maskPhone, pad, rows, say, scalar } from "./lib.mjs";
import { assertKnownSchema, countRows } from "./schema.mjs";

const MAX_LISTED = 200;
const TABLE_WIDTH = 34;
const REF_WIDTH = 13;
const STATUS_WIDTH = 17;
const PROVIDER_WIDTH = 11;
const SHAPE_WIDTH = 14;
const MONEY_WIDTH = 9;
const SLUG_WIDTH = 22;
const KIND_WIDTH = 16;
/** أعلام بيئة غير سرية تحدد وضع النشر. قيمها كلمات قصيرة (yes، live، true)، لا مفاتيح. */
const MODE_FLAGS = ["PAYMENTS_MODE", "CHECKOUT_PREVIEW", "ONLINE_PREVIEW", "SITE_INDEXABLE"];

const section = (title) => say(`\n== ${title} ==`);

async function printHeader(client) {
  const now = await scalar(client, "SELECT date_trunc('milliseconds', now())");
  say(`database: ${await scalar(client, "SELECT current_database()")}`);
  say(`inventory time (use as --cutoff): ${now.toISOString()}`);
  say(MODE_FLAGS.map((name) => `${name}=${process.env[name] || "(unset)"}`).join("  "));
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
  const modes = `attempts=${String(order.attempts)}/live=${String(order.live_attempts)}`;
  return [
    pad(order.reference, REF_WIDTH),
    order.created_at.toISOString(),
    pad(order.total_minor, MONEY_WIDTH),
    pad(order.status, STATUS_WIDTH),
    pad(order.paid_provider ?? "-", PROVIDER_WIDTH),
    pad(paymentIdShape(order), SHAPE_WIDTH),
    pad(modes, STATUS_WIDTH),
    `[${order.verdict.demo ? "demo" : "REAL?"}: ${order.verdict.proof}]`,
    order.item ?? "-",
  ].join(" ");
}

function printOrders(orders) {
  section(`orders (${String(orders.length)})`);
  say("reference, created, total (halalas), status, provider, payment id, attempts, proof, item");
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

async function printCustomers(client) {
  const customers = await rows(
    client,
    `SELECT c.phone_e164, c.created_at,
       (SELECT count(*)::int FROM orders o WHERE o.customer_id = c.id) AS orders,
       EXISTS (SELECT 1 FROM wallet_accounts w WHERE w.customer_id = c.id) AS wallet,
       EXISTS (SELECT 1 FROM assessment_requests r WHERE r.customer_id = c.id) AS lead,
       EXISTS (SELECT 1 FROM partner_redemptions p WHERE p.customer_id = c.id)
         OR EXISTS (SELECT 1 FROM partner_code_pool k WHERE k.claimed_by_customer_id = c.id) AS partner
     FROM customers c ORDER BY c.created_at`,
  );
  section(`customers (${String(customers.length)}), masked`);
  for (const customer of customers.slice(0, MAX_LISTED)) {
    const kept = ["wallet", "lead", "partner"].filter((reason) => customer[reason]);
    const note = kept.length > 0 ? `  KEPT by purge: ${kept.join("+")}` : "";
    say(
      `${maskPhone(customer.phone_e164)} ${customer.created_at.toISOString()} orders=${String(customer.orders)}${note}`,
    );
  }
  if (customers.length > MAX_LISTED) say(`... ${String(customers.length - MAX_LISTED)} more`);
}

async function printMoneyOutsideOrders(client) {
  section("money outside orders (never deleted by this tool)");
  const topups = await rows(
    client,
    `SELECT provider, status, count(*)::int AS n, sum(amount_minor)::int AS minor
     FROM wallet_topups GROUP BY provider, status ORDER BY provider, status`,
  );
  for (const row of topups) {
    say(
      `wallet top-ups ${row.provider}/${row.status}: ${String(row.n)} (${String(row.minor)} halalas)`,
    );
  }
  const funded = await rows(
    client,
    `SELECT count(*)::int AS n, coalesce(sum(balance_minor + bonus_balance_minor), 0)::int AS minor
     FROM wallet_accounts WHERE balance_minor + bonus_balance_minor > 0`,
  );
  say(`wallets with a balance: ${String(funded[0].n)} (${String(funded[0].minor)} halalas)`);
  say(`refunds: ${String(await countRows(client, "refunds"))}`);
  say(`manual payments: ${String(await countRows(client, "manual_payments"))}`);
  say(`assessment requests (leads): ${String(await countRows(client, "assessment_requests"))}`);
  return {
    wallets: funded[0].n,
    topups: topups.filter((row) => row.provider !== "preview").length,
  };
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

function printVerdict(orders, blocking, money, cutoff) {
  section("verdict");
  if (blocking.length > 0) {
    say(`DO NOT PURGE: ${String(blocking.length)} order(s) cannot be proven demo from data:`);
    for (const order of blocking) say(`  ${order.reference}: ${order.verdict.proof}`);
    return;
  }
  say(`PURGE-ELIGIBLE: all ${String(orders.length)} order(s) are provably demo or unpaid.`);
  if (money.wallets > 0 || money.topups > 0) {
    say(
      "WARNING: wallet money exists and is NOT touched; its owners are kept. Owner decision needed.",
    );
  }
  say(`purge arguments: --expect-orders=${String(orders.length)} --cutoff=${cutoff.toISOString()}`);
}

export async function runInventory(client) {
  await client.query("BEGIN TRANSACTION READ ONLY");
  const cutoff = await printHeader(client);
  await assertKnownSchema(client);
  await printTableCounts(client);
  const orders = await readOrders(client);
  printOrders(orders);
  await printCustomers(client);
  const money = await printMoneyOutsideOrders(client);
  await printCatalog(client);
  await printOldName(client);
  const blocking = blockingOrders(orders);
  printVerdict(orders, blocking, money, cutoff);
  await client.query("ROLLBACK");
  return blocking.length === 0;
}
