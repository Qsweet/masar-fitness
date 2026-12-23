import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it } from "vitest";

/**
 * deploy/smoke.mjs على خادم HTTP حقيقي محلي، يُمرَّر على stdin كما يمرّره update.sh. ثم ترحيل قاعدة مسترجعة
 * من لقطة أقدم (deploy/backup/production.sh): الإقلاع لم يعد يرحّل، فالاسترجاع يرحّل قبله (EA-019).
 */
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const SMOKE = readFileSync(join(ROOT, "deploy/smoke.mjs"), "utf8");
const dir = mkdtempSync(join(tmpdir(), "masar-smoke-"));
let server: Server | undefined;

async function smoke(site: {
  health?: number;
  db?: string;
  home?: number;
  expected?: string;
}): Promise<number | null> {
  const db = site.db ?? "up";
  server = createServer((request, response) => {
    const health = request.url === "/api/health";
    response.statusCode = health ? (site.health ?? 200) : (site.home ?? 307);
    response.end(JSON.stringify({ status: db === "up" ? "ok" : "degraded", db, version: "abc" }));
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const child = spawn(process.execPath, ["--input-type=module", "-"], {
    env: { PORT: String(port), EXPECT_VERSION: site.expected ?? "abc" },
    stdio: ["pipe", "ignore", "ignore"],
  });
  child.stdin.end(SMOKE);
  return new Promise((resolve) => child.on("close", resolve));
}

afterEach(() => {
  server?.close();
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("الفحص القصير بعد النشر", () => {
  it.each([
    ["سليم", {}, 0],
    ["تراجع بلا إصدار منتظر", { expected: "" }, 0],
    ["إصدار آخر", { expected: "def" }, 1],
    ["القاعدة لا تجيب", { health: 503, db: "down" }, 1],
    ["الصفحة الرئيسية معطوبة والصحة سليمة", { home: 500 }, 1],
  ])("%s", async (_label, site, code) => {
    expect(await smoke(site)).toBe(code);
  });
});

describe("استرجاع لقطة أقدم من الكود", () => {
  function restored(missing: string) {
    const log = join(dir, "calls.log");
    writeFileSync(log, "");
    writeFileSync(join(dir, "docker"), `#!/bin/sh\necho "$*" >> "${log}"\n`);
    chmodSync(join(dir, "docker"), 0o755);
    const script = `set -euo pipefail; . deploy/backup/lib.sh; . deploy/backup/production.sh
      MIGRATIONS_MISSING=${missing}; migrate_restored; app_start`;
    const run = spawnSync("bash", ["-c", script], {
      cwd: ROOT,
      env: { PATH: `${dir}:${process.env.PATH ?? ""}`, MASAR_DIR: "/srv/x" },
      encoding: "utf8",
    });
    expect(run.status, run.stderr).toBe(0);
    return readFileSync(log, "utf8").trim().split("\n");
  }

  it("الترحيلات الناقصة تُطبَّق قبل تشغيل الموقع، باسم المشروع الصريح", () => {
    const calls = restored("yes");
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatch(/^compose --project-name masar .* run .* migrate:deploy$/);
    expect(calls[1]).toMatch(/up -d app$/);
  });

  it("لقطة مطابقة: لا ترحيل", () => {
    expect(restored("no")).toHaveLength(1);
  });
});
