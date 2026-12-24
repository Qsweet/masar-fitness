import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  dir,
  installed,
  removeSandbox,
  resetSandbox,
  ROOT,
  run,
} from "./test-support/jobs-sandbox";

beforeEach(resetSandbox);
afterAll(removeSandbox);

/** مهمة اختيارية مصطنعة في نسخة من `deploy`: الآلية تبقى مُختبَرة ولو لم تكن في القائمة مهمة كهذه. */
const OPTIONAL = "masar-fixture-optional";
const OPTIN_FLAG = "--with-fixture-job";

function fixtureRepo(): string {
  const root = join(dir, "repo");
  cpSync(join(ROOT, "deploy"), join(root, "deploy"), { recursive: true });
  const units = join(root, "deploy/jobs/units.sh");
  const row = `JOBS+=("${OPTIONAL}|jobs/systemd|optin-fixture-job|packages/db/prisma/fixture.ts")`;
  writeFileSync(units, `${readFileSync(units, "utf8")}\n${row}\n`);
  for (const suffix of ["service", "timer"]) {
    writeFileSync(join(root, "deploy/jobs/systemd", `${OPTIONAL}.${suffix}`), "[Unit]\n");
  }
  return root;
}

describe("مهمة اختيارية (optin)", () => {
  it("بلا خيارها: تُنسخ وحدتها ولا يُفعَّل مؤقتها، ويُقال ذلك", () => {
    const result = run("install.sh", [], {}, fixtureRepo());
    expect(result.status, result.output).toBe(0);
    expect(installed()).toContain(`${OPTIONAL}.timer`);
    expect(result.output).toContain(
      `${OPTIONAL}.timer is copied but NOT enabled (use ${OPTIN_FLAG})`,
    );
    expect(result.changes.join("\n")).not.toContain(OPTIONAL);
    expect(result.changes.join("\n")).toContain("masar-order-receipts.timer");
  });

  it("بخيارها الصريح فقط يُفعَّل مؤقتها", () => {
    const result = run("install.sh", [OPTIN_FLAG], {}, fixtureRepo());
    expect(result.status, result.output).toBe(0);
    expect(result.changes.at(-1)).toContain(`${OPTIONAL}.timer`);
  });

  it("إعادة التثبيت بلا الخيار تقول إن المؤقت ما زال يعمل ولا توقفه", () => {
    const env = { ALREADY_ON: `${OPTIONAL}.timer` };
    const result = run("install.sh", [], env, fixtureRepo());
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain(`systemctl disable --now ${OPTIONAL}.timer`);
    // مؤقت اختياري آخر في القائمة يطبع سطره هو، فيُفحص سطر هذه المهمة وحده
    expect(result.output).not.toContain(`${OPTIONAL}.timer is copied but NOT enabled`);
    expect(result.changes.join("\n")).not.toContain(OPTIONAL);
  });

  it("لا يُقبل خيارها مع الإزالة، ومؤقتها المتوقف لا يُعدّ مشكلة في الحالة", () => {
    const root = fixtureRepo();
    const removal = run("install.sh", ["--uninstall", OPTIN_FLAG], {}, root);
    expect(removal.status).not.toBe(0);
    expect(removal.output).toContain("takes only --dry-run");
    const status = run("status.sh", [], { INACTIVE: `${OPTIONAL}.timer` }, root);
    expect(status.status, status.output).toBe(0);
    expect(status.output).toContain(`${OPTIONAL}: not enabled (optional)`);
  });
});
