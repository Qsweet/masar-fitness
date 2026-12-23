/**
 * حصر الاشتراكات المجدولة: `pnpm memberships:scheduled` على الخادم (docs/OPERATIONS_JOBS.md). قراءة فقط،
 * ويطبع رقم الطلب والحالة والتواريخ وحدها. `due` هو العالق: دُفع وحان بدؤه ولم يُكتب تفعيله.
 * و`review` يحتاج موظفًا (عمود hold). `--count-due` يطبع عدد العالق وحده (يقرؤه deploy/jobs/status.sh).
 */
import { formatPlainDate } from "@masar/domain";
import { createDb } from "../src/client";
import { reportScheduledMemberships } from "../src/commerce/scheduled-report";

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
  throw new Error("DATABASE_URL is required.");
}

function print(line: string): void {
  process.stdout.write(`${line}\n`);
}

const db = createDb(url);
const rows = await reportScheduledMemberships(db, new Date()).finally(() => db.$disconnect());
const count = (state: string): string => String(rows.filter((row) => row.state === state).length);
const COLUMNS = "order_reference state hold paid_on months previous_ends_on days_late";

function printCensus(): void {
  print(COLUMNS.replaceAll(" ", "\t"));
  for (const row of rows) {
    const previous = row.previousEndsOn === null ? "-" : formatPlainDate(row.previousEndsOn);
    print(
      [
        row.orderReference,
        row.state,
        row.hold ?? "-",
        formatPlainDate(row.paidOn),
        row.months,
        previous,
        row.daysLate,
      ].join("\t"),
    );
  }
  print(
    `عالق (due): ${count("due")} · للمراجعة: ${count("review")} · ينتظر أول زيارة: ${count("first_visit")} · ينتظر دوره: ${count("waiting")}`,
  );
}

if (process.argv.includes("--count-due")) {
  print(count("due"));
} else {
  printCensus();
}
