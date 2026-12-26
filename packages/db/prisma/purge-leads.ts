/**
 * حذف طلبات الزوار التي مضى عليها 365 يومًا (القرار 162). يُشغَّل يوميًا بمؤقت `masar-leads-purge`:
 * `pnpm --filter @masar/db leads:purge`. يطبع الأعداد وحدها.
 */
import { createDb } from "../src/client";
import { purgeExpiredLeads } from "../src/leads/retention";

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
  throw new Error("DATABASE_URL is required.");
}

const db = createDb(url);
const result = await purgeExpiredLeads(db, { now: new Date() }).finally(() => db.$disconnect());
process.stdout.write(
  `Deleted ${String(result.deleted)} visitor requests older than one year.${result.more ? " More remain for the next run." : ""}\n`,
);
