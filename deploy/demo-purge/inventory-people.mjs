/**
 * أقسام الجرد عن الناس والمال خارج الطلبات: العملاء (بجوال مقنّع)، المحافظ وتصنيف تمويلها، وطلبات الزوار.
 * قراءة فقط. لا اسم ولا جوال كامل ولا بريد.
 */
import { LEAD_REQUESTS, PURGED_CUSTOMERS, countRows } from "./schema.mjs";
import { maskPhone, pad, rows, say, section, tableExists } from "./lib.mjs";

const MAX_LISTED = 200;
const MONEY_WIDTH = 9;
const NEWER_WIDTH = 24;

function listMasked(customers) {
  for (const customer of customers.slice(0, MAX_LISTED)) {
    say(
      `  ${maskPhone(customer.phone_e164)} ${customer.created_at.toISOString()} orders=${String(customer.orders)}`,
    );
  }
  if (customers.length > MAX_LISTED) say(`  ... ${String(customers.length - MAX_LISTED)} more`);
}

/**
 * العملاء ثلاث فئات: من يُحذف مع طلباته، من يُحذف وليس له طلب (سجّل دخوله ولم يشترِ: لا دليل من البيانات
 * أنه تجريبي، فيُعرض ليؤكده المالك)، ومن يبقى صفّه لأن محفظة أو سجل شريك يشير إليه.
 */
export async function printCustomers(client, cutoff) {
  const customers = await rows(
    client,
    `SELECT c.phone_e164, c.created_at,
       (SELECT count(*)::int FROM orders o WHERE o.customer_id = c.id) AS orders,
       c.id IN (${PURGED_CUSTOMERS}) AS purged
     FROM customers c ORDER BY c.created_at`,
    [cutoff],
  );
  const purged = customers.filter((customer) => customer.purged);
  const buyers = purged.filter((customer) => customer.orders > 0);
  const signups = purged.filter((customer) => customer.orders === 0);
  const shells = customers.filter((customer) => !customer.purged);
  section(`customers (${String(customers.length)}), masked; a customer row holds a mobile only`);
  say(`deleted with their orders: ${String(buyers.length)}`);
  listMasked(buyers);
  say(
    `deleted WITHOUT any order (signed in, never bought; confirm these): ${String(signups.length)}`,
  );
  listMasked(signups);
  say(`rows that REMAIN (a wallet or a partner record points at them): ${String(shells.length)}`);
  listMasked(shells);
  say(`total to delete (--expect-customers): ${String(purged.length)}`);
}

export function printWallets(wallets) {
  section(
    `wallets (${String(wallets.length)}); never deleted, preview balances are zeroed by purge`,
  );
  say(
    "owner (masked), balance + bonus (halalas), ledger entries/preview top-ups/order debits, funding",
  );
  for (const wallet of wallets.slice(0, MAX_LISTED)) {
    const entries = `${String(wallet.entries)}/${String(wallet.preview_topups)}/${String(wallet.order_debits)}`;
    say(
      `${maskPhone(wallet.phone_e164)} ${pad(wallet.balance_minor, MONEY_WIDTH)} + ${pad(wallet.bonus_balance_minor, MONEY_WIDTH)} ${pad(entries, MONEY_WIDTH)} [${wallet.funding}]`,
    );
  }
  if (wallets.length > MAX_LISTED) say(`... ${String(wallets.length - MAX_LISTED)} more`);
}

export async function printMoney(client) {
  section("money outside orders");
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
  say(`refunds: ${String(await countRows(client, "refunds"))}`);
  say(`manual payments: ${String(await countRows(client, "manual_payments"))}`);
  say(`payment incidents: ${String(await countRows(client, "payment_incidents"))}`);
}

export async function printLeads(client) {
  section("visitor requests (deleted by purge; --expect-leads is their sum)");
  say(`assessment requests: ${String(await countRows(client, "assessment_requests"))}`);
  const present = await tableExists(client, LEAD_REQUESTS);
  const leads = present
    ? String(await countRows(client, LEAD_REQUESTS))
    : "table not in this schema";
  say(`trial and contact requests (${LEAD_REQUESTS}): ${leads}`);
}

/** قيود الدفتر التي كتبها التنظيف نفسه (تصفير) ليست نشاط زائر. */
const NEWER = [
  ["orders", "TRUE"],
  ["customers", "TRUE"],
  ["customer_sessions", "TRUE"],
  ["assessment_requests", "TRUE"],
  [LEAD_REQUESTS, "TRUE"],
  ["wallet_accounts", "TRUE"],
  ["wallet_topups", "TRUE"],
  ["wallet_ledger_entries", "reference_type IS DISTINCT FROM 'demo_purge'"],
];

/**
 * ما وصل بعد حدّ التنظيف: شحن المحفظة ودخول العميل وطلبات الزوار لا يغلقها علما البيع. استرجاع النسخة
 * الاحتياطية يمحو هذه الصفوف، فعددها يُعرف قبل أي قرار استرجاع.
 */
export async function printNewerRows(client, since) {
  section(`rows newer than ${since.toISOString()} (a restore would erase them)`);
  let total = 0;
  for (const [table, filter] of NEWER) {
    if (!(await tableExists(client, table))) continue;
    const count = await countRows(client, table, `created_at > $1 AND ${filter}`, [since]);
    total += count;
    say(`${pad(table, NEWER_WIDTH)} ${String(count)}`);
  }
  say(
    total === 0 ? "NOTHING NEW since the cutoff." : `NEW ROWS since the cutoff: ${String(total)}`,
  );
}
