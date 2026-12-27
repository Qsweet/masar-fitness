import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { testDatabaseUrl } from "@masar/db/test-support";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);

/**
 * عامل البريد يعمل خارج Next: وحدة واحدة تحمّل `next/navigation` في سلسلة استيراده توقفه كله قبل أي رسالة، ولا
 * يكشفها فحص الأنواع ولا الاختبارات التي تستدعي الدوال داخل vitest. فيُشغَّل هنا كما يشغّله المؤقت، بلا مزود بريد.
 */
describe("سكربت عامل البريد", () => {
  it("يقلع خارج Next ويمر على الطوابير الثلاثة", { timeout: 60_000 }, async () => {
    const { stdout } = await run(
      "pnpm",
      ["exec", "tsx", "--conditions=react-server", "scripts/dispatch-digital-delivery.ts"],
      {
        env: {
          PATH: process.env.PATH,
          NODE_ENV: "test",
          SITE_URL: "http://127.0.0.1:3400",
          DATABASE_URL: testDatabaseUrl(),
        },
      },
    );
    for (const event of ["digital.dispatch", "cancellation.dispatch", "trial.dispatch"]) {
      expect(stdout).toContain(event);
    }
  });
});
