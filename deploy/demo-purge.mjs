/**
 * تنظيف البيانات التجريبية قبل استقبال طلبات حقيقية (docs/engineering/DEMO_DATA_PURGE_RUNBOOK.md).
 * يعمل داخل صورة الموقع بمتغيرات بيئته، ولا يطبع عنوان القاعدة ولا سرًّا ولا بيانات عميل.
 *
 *   node deploy/demo-purge.mjs inventory
 *       الافتراضي. قراءة فقط (معاملة READ ONLY): الأعداد، الطلبات بلا بيانات شخصية، وحكم صريح.
 *   node deploy/demo-purge.mjs purge --expect-orders=N --cutoff=ISO --backup-verified=yes
 *                                    --suspend-delete-guards=yes [--delete-leads=N] [--dry-run]
 *       يرفض ما لم يطابق عدد الطلبات والحدّ الزمني الجرد، وتكن كل الطلبات تجريبية بالدليل، والنسخة حديثة.
 *   node deploy/demo-purge.mjs rename --expect-products=N [--dry-run]
 *       اسم المنتج الرقمي المخزَّن يصير «يلا ستارت» / Yalla Start.
 * رموز الخروج: 0 نجاح، 2 استعمال خاطئ، 20 رفض بشرط أمان (لم يتغير شيء)، 1 فشل (تراجع كامل).
 */
import { runInventory } from "./demo-purge/inventory.mjs";
import {
  complain,
  connect,
  EXIT,
  parseCount,
  parseCutoff,
  parseFlags,
  Refusal,
  refuse,
} from "./demo-purge/lib.mjs";
import { assertBackup, assertGuardSuspensionAccepted, runPurge } from "./demo-purge/purge.mjs";
import { runRename } from "./demo-purge/rename.mjs";

const PURGE_FLAGS = [
  "expect-orders",
  "cutoff",
  "backup-verified",
  "suspend-delete-guards",
  "delete-leads",
  "dry-run",
];
const RENAME_FLAGS = ["expect-products", "dry-run"];

async function inventory(client) {
  const eligible = await runInventory(client);
  return eligible ? EXIT.ok : EXIT.refused;
}

async function purge(client, flags) {
  const expected = parseCount(flags["expect-orders"]);
  const cutoff = parseCutoff(flags.cutoff);
  const leadsValid =
    flags["delete-leads"] === undefined || parseCount(flags["delete-leads"]) !== null;
  if (expected === null || cutoff === null || !leadsValid) {
    refuse("purge needs --expect-orders=N and --cutoff=<UTC time printed by inventory>");
  }
  assertBackup(flags, process.env, new Date());
  assertGuardSuspensionAccepted(flags);
  await runPurge(client, flags, cutoff, expected);
  return EXIT.ok;
}

async function rename(client, flags) {
  const expected = parseCount(flags["expect-products"]);
  if (expected === null) refuse("rename needs --expect-products=N (printed by inventory)");
  await runRename(client, flags, expected);
  return EXIT.ok;
}

const MODES = {
  inventory: { flags: [], run: inventory },
  purge: { flags: PURGE_FLAGS, run: purge },
  rename: { flags: RENAME_FLAGS, run: rename },
};

async function main([name = "inventory", ...args]) {
  const mode = MODES[name];
  const flags = mode === undefined ? null : parseFlags(args, mode.flags);
  if (flags === null) {
    complain(
      "usage: node deploy/demo-purge.mjs inventory | purge ... | rename ... (see the file header)",
    );
    return EXIT.usage;
  }
  let client;
  try {
    client = await connect();
    return await mode.run(client, flags);
  } catch (error) {
    if (error instanceof Refusal) {
      complain(`REFUSED, nothing changed: ${error.message}`);
      return EXIT.refused;
    }
    // رسائل pg تذكر الجدول والقيد لا قيم الصفوف
    complain(`FAILED, everything rolled back: ${error.message || error.code || "unknown error"}`);
    return EXIT.failed;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

process.exitCode = await main(process.argv.slice(2));
