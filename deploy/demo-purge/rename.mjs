/**
 * تسمية المنتج الرقمي باسمه الحالي «يلا ستارت» في عمودي الاسم بالكتالوج. خطوة صريحة لا ترحيل: الترحيل
 * يعمل وحده عند كل نشر على كل قاعدة بلا معاينة ولا عدد متوقع، وهذه تُعرض أولًا (`--dry-run`) وتُدقَّق.
 * لقطات الطلبات السابقة لا تُمس (تُحذف مع الطلبات التجريبية)، ولا نصوص المحتوى والمقالات.
 */
import { NEW_NAME, readRenameTargets, renamePrograms } from "./catalog.mjs";
import { refuse, say } from "./lib.mjs";

async function rename(client, expected) {
  const targets = await readRenameTargets(client);
  if (targets.length !== expected) {
    refuse(`--expect-products=${String(expected)} but ${String(targets.length)} product(s) match`);
  }
  for (const target of targets) {
    say(
      `${target.slug}: "${target.name_ar}" / "${target.name_en}" -> "${NEW_NAME.ar}" / "${NEW_NAME.en}"`,
    );
  }
  if (targets.length === 0) return false;
  const renamed = await renamePrograms(client);
  const left = await readRenameTargets(client);
  if (renamed !== targets.length || left.length !== 0) {
    throw new Error(`renamed ${String(renamed)} of ${String(targets.length)}; rolled back`);
  }
  return true;
}

export async function runRename(client, flags, expected) {
  let committed = false;
  await client.query("BEGIN");
  try {
    const changed = await rename(client, expected);
    if (!changed) {
      say("NOTHING TO RENAME: no product carries the old name");
    } else if (flags["dry-run"] === "yes") {
      say("DRY RUN, rolled back, nothing changed");
    } else {
      await client.query("COMMIT");
      committed = true;
      say("COMMITTED: product name updated");
    }
  } finally {
    if (!committed) await client.query("ROLLBACK").catch(() => undefined);
  }
}
