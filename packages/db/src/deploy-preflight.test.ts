import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

/**
 * فحص مضيف يلا ستارت قبل النشر (deploy/lab/production-preflight.sh، القرار 144). تُشغَّل الدالتان وحدهما
 * على ملف مؤقت، بلا خادم ولا Docker.
 */
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const script = readFileSync(join(ROOT, "deploy/lab/production-preflight.sh"), "utf8");
const dir = mkdtempSync(join(tmpdir(), "masar-preflight-"));
const file = join(dir, "env");
const functions = ["env_value", "check_brand_hosts"].map((name) => {
  const start = script.indexOf(`function ${name}()`);
  return script.slice(start, script.indexOf("\n}\n", start) + 2);
});

function check(lines: readonly string[]) {
  writeFileSync(file, `${lines.join("\n")}\n`);
  const code = `set -euo pipefail\n${functions.join("\n")}\ncheck_brand_hosts "$1"`;
  const run = spawnSync("bash", ["-c", code, "bash", file], { encoding: "utf8" });
  return { status: run.status, output: run.stdout + run.stderr };
}

const live = ["SITE_URL=https://club.example/", "ONLINE_ENABLED=yes"];

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("فحص مضيف يلا ستارت قبل النشر", () => {
  it("يُستدعى قبل النسخ الاحتياطي وأي قراءة من القاعدة", () => {
    const call = script.indexOf("\ncheck_brand_hosts deploy/.env\n");
    expect(call).toBeGreaterThan(0);
    expect(call).toBeLessThan(script.indexOf("stage=space"));
  });

  it.each(["yalla.example", '"yalla.example"', "'Yalla.Example'", "yalla.example  # مضيف"])(
    "يقبل %s",
    (value) => {
      expect(check([...live, `YALLA_START_DOMAIN=${value}`]).status).toBe(0);
    },
  );

  it("يلا ستارت مغلقة: لا يلزم المتغير", () => {
    expect(check(["SITE_URL=https://club.example", "ONLINE_ENABLED="]).status).toBe(0);
  });

  it.each([
    [[], "is missing"],
    [["#YALLA_START_DOMAIN=yalla.example"], "is missing"],
    [["YALLA_START_DOMAIN="], "is missing"],
    [["YALLA_START_DOMAIN=yalla.example", "YALLA_START_DOMAIN="], "is missing"],
    [["YALLA_START_DOMAIN=https://yalla.example"], "host name only"],
    [["YALLA_START_DOMAIN=yalla.example:443"], "host name only"],
    [["YALLA_START_DOMAIN=yalla"], "host name only"],
    [["YALLA_START_DOMAIN=www.club.example"], "must differ"],
  ])("يوقف النشر: %j", (extra, reason) => {
    const { status, output } = check([...live, ...extra]);
    expect(status).toBe(1);
    expect(output).toContain(reason);
    expect(output).not.toContain(".example");
  });
});
