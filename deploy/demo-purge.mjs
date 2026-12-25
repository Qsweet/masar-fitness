/**
 * تنظيف البيانات التجريبية قبل استقبال طلبات حقيقية (docs/engineering/DEMO_DATA_PURGE_RUNBOOK.md).
 * يعمل داخل صورة الموقع بمتغيرات بيئته، ولا يطبع عنوان القاعدة ولا سرًّا ولا بيانات عميل.
 *
 *   node deploy/demo-purge.mjs inventory [--since=ISO]
 *       الافتراضي. قراءة فقط (معاملة READ ONLY): الأعداد، الطلبات والمحافظ بلا بيانات شخصية، وحكم صريح.
 *       `--since` (حدّ تنظيف سبق) يطبع عدد ما وصل بعده من طلبات وعملاء وشحنات وطلبات زوار.
 *   node deploy/demo-purge.mjs purge --expect-orders=N --expect-customers=N --expect-leads=N
 *                                    --expect-wallet-zeroing=COUNT:HALALAS --cutoff=ISO
 *                                    --backup-verified --suspend-delete-guards [--dry-run]
 *       يرفض ما لم تطابق الأعداد والحدّ الزمني الجرد، وتكن كل الطلبات والمحافظ تجريبية بالدليل، والنسخة
 *       حديثة ومجرَّبة الاسترجاع، والبيع مغلقًا.
 *   node deploy/demo-purge.mjs rename --expect-products=N [--dry-run]
 *       اسم المنتج الرقمي المخزَّن يصير «يلا ستارت» / Yalla Start.
 * الأعلام بلا قيمة (`--dry-run`) تُقبل عارية أو `=yes` وحدهما؛ أي قيمة أخرى خطأ استعمال.
 * رموز الخروج: 0 نجاح، 2 استعمال خاطئ، 20 رفض بشرط أمان (لم يتغير شيء)، 1 فشل (السطر يقول ما حدث).
 */
import { assertBackup, assertNoDemoSeed, assertSalesClosed } from "./demo-purge/backup.mjs";
import { runInventory } from "./demo-purge/inventory.mjs";
import {
  complain,
  connect,
  EXIT,
  parseCount,
  parseCutoff,
  parseFlags,
  parsePair,
  Refusal,
  UsageError,
} from "./demo-purge/lib.mjs";
import {
  assertGuardSuspensionAccepted,
  Busy,
  runPurge,
  UnknownOutcome,
} from "./demo-purge/purge.mjs";
import { runRename } from "./demo-purge/rename.mjs";

const PURGE_FLAGS = {
  "expect-orders": "value",
  "expect-customers": "value",
  "expect-leads": "value",
  "expect-wallet-zeroing": "value",
  cutoff: "value",
  "backup-verified": "boolean",
  "suspend-delete-guards": "boolean",
  "dry-run": "boolean",
};
const RENAME_FLAGS = { "expect-products": "value", "dry-run": "boolean" };
const INVENTORY_FLAGS = { since: "value" };
/** مهلة قفل انقضت في أي خطوة (لا في القفل الأول وحده): الموقع يمسك صفًّا تحتاجه الأداة. */
const LOCK_NOT_AVAILABLE = "55P03";
const USAGE = "see the header of deploy/demo-purge.mjs or the runbook for the exact commands";

/** `--since`: الحدّ الزمني لتنظيف سبق، ليُطبع ما وصل بعده. */
function prepareInventory(flags) {
  if (flags.since === undefined) return null;
  const since = parseCutoff(flags.since);
  if (since === null)
    throw new UsageError("--since needs the cutoff of the purge: a full UTC time");
  return since;
}

async function inventory(client, since) {
  const eligible = await runInventory(client, since);
  return eligible ? EXIT.ok : EXIT.refused;
}

/** كل وسيط إلزامي ويُفهم كاملًا قبل أي اتصال: عدد ناقص أو مشوّه خطأ استعمال لا رفض. */
function purgeExpectations(flags) {
  const expected = {
    orders: parseCount(flags["expect-orders"]),
    customers: parseCount(flags["expect-customers"]),
    leads: parseCount(flags["expect-leads"]),
    wallets: parsePair(flags["expect-wallet-zeroing"]),
  };
  const cutoff = parseCutoff(flags.cutoff);
  if (cutoff === null || Object.values(expected).includes(null)) {
    throw new UsageError(
      "purge needs --expect-orders=N --expect-customers=N --expect-leads=N --expect-wallet-zeroing=COUNT:HALALAS and --cutoff=<UTC time>, all exactly as printed by inventory",
    );
  }
  return { expected, cutoff };
}

function preparePurge(flags) {
  const parsed = purgeExpectations(flags);
  assertBackup(flags, process.env, new Date());
  assertGuardSuspensionAccepted(flags);
  assertSalesClosed(process.env);
  assertNoDemoSeed(process.env);
  return parsed;
}

function prepareRename(flags) {
  const expected = parseCount(flags["expect-products"]);
  if (expected === null) {
    throw new UsageError("rename needs --expect-products=N (printed by inventory)");
  }
  assertNoDemoSeed(process.env);
  return expected;
}

const MODES = {
  inventory: {
    flags: INVENTORY_FLAGS,
    prepare: prepareInventory,
    run: (client, flags, since) => inventory(client, since),
  },
  purge: {
    flags: PURGE_FLAGS,
    prepare: preparePurge,
    run: async (client, flags, { expected, cutoff }) => {
      await runPurge(client, flags, cutoff, expected);
      return EXIT.ok;
    },
  },
  rename: {
    flags: RENAME_FLAGS,
    prepare: prepareRename,
    run: async (client, flags, expected) => {
      await runRename(client, flags, expected);
      return EXIT.ok;
    },
  },
};

/** سطر واحد لكل نهاية. رسائل pg تذكر الجدول والقيد لا قيم الصفوف. */
function report(error) {
  if (error instanceof UsageError) {
    complain(`USAGE, nothing changed: ${error.message} (${USAGE})`);
    return EXIT.usage;
  }
  if (error instanceof Refusal) {
    complain(`REFUSED, nothing changed: ${error.message}`);
    return EXIT.refused;
  }
  if (error instanceof Busy || error.code === LOCK_NOT_AVAILABLE) {
    complain("BUSY, nothing changed: the site is using these tables right now; try again");
    return EXIT.failed;
  }
  if (error instanceof UnknownOutcome) {
    complain("STATE UNKNOWN: the connection dropped during COMMIT; run inventory to see the state");
    return EXIT.failed;
  }
  const reason = String(error.message || error.code || "unknown error").split("\n")[0];
  complain(`FAILED, everything rolled back: ${reason}`);
  return EXIT.failed;
}

async function main([name = "inventory", ...args]) {
  let client;
  try {
    const mode = MODES[name];
    if (mode === undefined) throw new UsageError(`unknown mode: ${name}`);
    const flags = parseFlags(args, mode.flags);
    const prepared = mode.prepare(flags);
    client = await connect();
    return await mode.run(client, flags, prepared);
  } catch (error) {
    return report(error);
  } finally {
    await client?.end().catch(() => undefined);
  }
}

process.exitCode = await main(process.argv.slice(2));
