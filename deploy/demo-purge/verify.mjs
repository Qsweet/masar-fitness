/**
 * التحقق بعد الحذف وقبل الإيداع: كل جدول في الخطة نقص بعدد الخطة بالضبط، الدفتر زاد بقيود التصفير وحدها،
 * لا جدول آخر نقص، لا رصيد تجريبي بقي، وكل محفّز في حالته. أي فرق يرمي فيتراجع كل شيء.
 */
import { countSeedCatalog } from "./catalog.mjs";
import { countRows, keptTables, LEDGER_TABLES, triggerStates } from "./schema.mjs";
import { assertNoDemoBalance } from "./wallets.mjs";

const LEDGER = "wallet_ledger_entries";

export async function snapshotKept(client, steps) {
  const counts = {};
  for (const table of await keptTables(client, steps)) {
    counts[table] = await countRows(client, `"${table}"`);
  }
  return { counts, triggers: await triggerStates(client) };
}

async function verifyPlan(client, plan) {
  for (const step of plan) {
    const after = await countRows(client, step.table);
    if (after !== step.before - step.doomed) {
      throw new Error(
        `${step.table}: ${String(after)} rows remain, expected ${String(step.before - step.doomed)}`,
      );
    }
  }
}

/** الدفتر مقفل: عدده معروف بالضبط. غيره يعمل عليه الموقع: يُقبل أن يزيد ولا يُقبل أن ينقص. */
async function verifyKept(client, before, zeroedWallets) {
  for (const [table, was] of Object.entries(before.counts)) {
    const now = await countRows(client, `"${table}"`);
    const exact = LEDGER_TABLES.includes(table);
    const expected = table === LEDGER ? was + zeroedWallets : was;
    if (exact ? now !== expected : now < was) {
      throw new Error(
        `${table}: ${String(now)} rows, expected ${exact ? "" : "at least "}${String(expected)}`,
      );
    }
  }
}

export async function verify(client, plan, before, zeroedWallets) {
  await verifyPlan(client, plan);
  await verifyKept(client, before, zeroedWallets);
  await assertNoDemoBalance(client);
  if ((await triggerStates(client)) !== before.triggers) {
    throw new Error("a trigger was left disabled");
  }
  const seed = await countSeedCatalog(client);
  if (seed.products + seed.promotions !== 0) throw new Error("demo catalog rows are still active");
}
