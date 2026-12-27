import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { testDatabaseUrl } from "@masar/db/test-support";
import { expect, it } from "vitest";

/**
 * عامل البريد كما يشغّله المؤقت: الأمر نفسه في عملية مستقلة خارج Next. اختبارات `runDigitalDispatch` تحاكي وحدات Next
 * فلا ترى استيرادًا يوقف العامل عند تحميله. بلا إعداد بريد، فلا يُرسل شيء.
 */
const WEB_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const TIMEOUT_MS = 60_000;
const run = promisify(execFile);

it(
  "digital:dispatch يقلع ويطبع نتيجة الطوابير الثلاثة والمواعيد التلقائية",
  async () => {
    const { PATH, HOME } = process.env;
    const { stdout } = await run("pnpm", ["--silent", "digital:dispatch"], {
      cwd: WEB_ROOT,
      timeout: TIMEOUT_MS,
      env: {
        PATH,
        HOME,
        NODE_ENV: "test",
        DATABASE_URL: testDatabaseUrl(),
        SITE_URL: "http://127.0.0.1:3100",
        ONLINE_ENABLED: "yes",
      },
    });
    const events = stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as unknown);
    expect(events).toMatchObject([
      { event: "digital.dispatch", sent: 0 },
      { event: "cancellation.dispatch", sent: 0 },
      { event: "trial.dispatch", sent: 0 },
      { event: "schedule.sync", enabled: false },
    ]);
  },
  TIMEOUT_MS,
);
