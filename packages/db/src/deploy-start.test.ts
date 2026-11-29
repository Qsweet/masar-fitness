import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

/**
 * إقلاع الحاوية (deploy/start.sh، القرار 129): فشل استيراد المقالات القديمة يُسجَّل ولا يمنع الإقلاع، وفشل
 * الترحيلات يمنعه. `pnpm` مزيف في PATH يسجّل ما طُلب منه، بلا قاعدة ولا خادم.
 */
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "masar-start-"));
const log = join(dir, "calls.log");

function boot(failing: string): { status: number | null; calls: string[] } {
  const fake = join(dir, "pnpm");
  writeFileSync(
    fake,
    `#!/bin/sh\necho "$*" >> "${log}"\ncase "$*" in *${failing}*) exit 1 ;; esac\nexit 0\n`,
  );
  chmodSync(fake, 0o755);
  writeFileSync(log, "");
  const run = spawnSync("sh", ["deploy/start.sh"], {
    cwd: ROOT,
    env: { PATH: `${dir}:${process.env.PATH ?? ""}` },
    encoding: "utf8",
  });
  return { status: run.status, calls: readFileSync(log, "utf8").trim().split("\n") };
}

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("إقلاع الحاوية", () => {
  it("فشل استيراد المقالات لا يمنع الموقع من الإقلاع", () => {
    const { status, calls } = boot("blog:import");
    expect(status).toBe(0);
    expect(calls).toEqual([
      "--filter @masar/db migrate:deploy",
      "--filter @masar/db blog:import",
      expect.stringContaining("next start"),
    ]);
  });

  it("فشل الترحيلات يمنع الإقلاع قبل الاستيراد", () => {
    const { status, calls } = boot("migrate:deploy");
    expect(status).not.toBe(0);
    expect(calls).toEqual(["--filter @masar/db migrate:deploy"]);
  });
});
