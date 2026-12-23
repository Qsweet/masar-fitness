/**
 * مهمة مطابقة المدفوعات: تقرأ من المزوّد حالة المحاولات الحيّة وتسوّيها. تُشغَّل بمؤقت systemd أو
 * cron عند النشر: `pnpm --filter @masar/payments payments:reconcile`. جدولتها شرط قبل أي دفع حي.
 * تقرأ الإعداد من البيئة نفسها التي يقرؤها الموقع، ولا تطبع أي قيمة منه.
 */
import { createDb, type Db } from "@masar/db";
import {
  runReconcile,
  type PaymentLogEvent,
  type PaymentLogFields,
  type PaymentLogger,
  type PaymentProvider,
} from "../src/index";
import { reconcileProviders } from "./providers";

const EXIT_FAILURE = 1;

function write(level: string, event: PaymentLogEvent, fields: PaymentLogFields = {}): void {
  const line = JSON.stringify({ ...fields, level, event, time: new Date().toISOString() });
  (level === "error" ? process.stderr : process.stdout).write(`${line}\n`);
}

const logger: PaymentLogger = {
  info: (event, fields) => {
    write("info", event, fields);
  },
  warn: (event, fields) => {
    write("warn", event, fields);
  },
  error: (event, fields) => {
    write("error", event, fields);
  },
};

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(EXIT_FAILURE);
}

/** دورة مزوّد واحد. عطله يُسجَّل ولا يوقف مطابقة المزوّد التالي. */
async function reconcileProvider(db: Db, provider: PaymentProvider): Promise<void> {
  try {
    const run = await runReconcile({ db, provider, logger, clock });
    const summary = run.ran ? JSON.stringify(run.value) : "skipped: another cycle is running";
    process.stdout.write(`Payments reconcile ${provider.id} ${summary}\n`);
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    write("error", "payment.provider_error", { provider: provider.id, reason });
    process.exitCode = EXIT_FAILURE;
  }
}

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl === "") {
  fail("DATABASE_URL is required.");
}
const clock = (): Date => new Date();
const { providers, problems } = reconcileProviders(process.env, clock);
if (problems.length > 0) {
  process.stderr.write(`Invalid payments configuration:\n- ${problems.join("\n- ")}\n`);
  process.exitCode = EXIT_FAILURE;
}
if (providers.length === 0 && problems.length === 0) {
  process.stdout.write("Payments are off: nothing to reconcile.\n");
}
const db = createDb(databaseUrl);
try {
  for (const provider of providers) {
    await reconcileProvider(db, provider);
  }
} finally {
  await db.$disconnect();
}
