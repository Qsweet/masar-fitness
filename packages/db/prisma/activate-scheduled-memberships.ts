/**
 * تفعيل التجديدات المجدولة التي حان بدؤها: `pnpm --filter @masar/db memberships:activate-scheduled`.
 * حق العميل لا يعتمد عليه (انظر activate-memberships.ts). رمز الخروج 1 إن تعطل تفعيل أي عميل.
 */
import { createDb } from "../src/client";
import { activateScheduledMemberships } from "../src/commerce/activate-memberships";

const EXIT_FAILURE = 1;

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
  throw new Error("DATABASE_URL is required.");
}

const db = createDb(url);
const { activated, failed } = await activateScheduledMemberships(db, {
  now: new Date(),
  onError: (customerId, error) => {
    const reason = error instanceof Error ? error.name : "unknown";
    process.stderr.write(`Activation failed for customer ${customerId}: ${reason}\n`);
  },
}).finally(() => db.$disconnect());
process.stdout.write(`Activated ${String(activated)} memberships, failed ${String(failed)}.\n`);
if (failed > 0) {
  process.exitCode = EXIT_FAILURE;
}
