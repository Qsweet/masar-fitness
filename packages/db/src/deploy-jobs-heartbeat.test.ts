import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  masar,
  removeSandbox,
  resetSandbox,
  ROOT,
  run,
  stub,
  systemd,
} from "./test-support/jobs-sandbox";

/** نبضة المهام (القرار 213): حكم status.sh يصل إلى مراقبة خارجية، والرابط سر لا يظهر في الأوامر ولا السجل. */
const URL = "https://ping.invalid/secret-id";
const FAST = { JOBS_RECHECK_SECONDS: "0" };

function heartbeat(url: string, env: Record<string, string> = {}) {
  writeFileSync(join(masar, "deploy/.env"), `JOBS_PING_URL=${url}\n`);
  const result = run("heartbeat.sh", [], { ...FAST, ...env });
  const pinged = result.calls.flatMap((call) => /^curl-config url = "(.+)"$/.exec(call)?.[1] ?? []);
  return { ...result, pinged };
}

beforeEach(() => {
  resetSandbox();
  stub("curl", 'sed "s/^/curl-config /" >> "$CALLS_LOG"; exit "${CURL_EXIT:-0}"');
});
afterAll(removeSandbox);

describe("نبضة المهام المجدولة", () => {
  it("بلا رابط: لا اتصال ولا فحص، ويقول إن لا تنبيه", () => {
    const result = heartbeat("");
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("JOBS_PING_URL");
    expect(result.calls).toEqual([]);
  });

  it("كلها سليمة: نبضة نجاح واحدة", () => {
    const result = heartbeat(URL);
    expect(result.status, result.output).toBe(0);
    expect(result.pinged).toEqual([URL]);
    expect(result.changes).toEqual([]);
  });

  it.each([
    ["دورة مطابقة فاشلة", { FAILED: "masar-payments-reconcile.service" }],
    ["مؤقت متوقف", { INACTIVE: "masar-order-receipts.timer" }],
    ["الموقع متوقف", { NO_APP: "1" }],
  ])("%s: نبضة فشل، والسبب في السجل بلا الرابط", (_label, env) => {
    const result = heartbeat(URL, env);
    expect(result.status, result.output).toBe(0);
    expect(result.pinged).toEqual([`${URL}/fail`]);
    expect(result.output).toMatch(/FAILED|NOT RUNNING|cannot check/);
    expect(result.output).not.toContain("secret-id");
    expect(result.calls.filter((call) => call.startsWith("curl ")).join()).not.toContain(
      "secret-id",
    );
    expect(result.changes).toEqual([]);
  });

  it("رابط بغير https لا يُطلب، وتعذّر المراقبة لا يُفشل المهمة", () => {
    expect(heartbeat("http://ping.invalid/x").pinged).toEqual([]);
    const down = heartbeat(URL, { CURL_EXIT: "7" });
    expect(down.status, down.output).toBe(0);
    expect(down.output).toContain("تعذّر إرسال النبضة");
  });

  it("الوحدة oneshot بمهلة أطول من إعادة الفحص، وتشغّل السكربت نفسه", () => {
    run("install.sh");
    const service = readFileSync(join(systemd, "masar-jobs-heartbeat.service"), "utf8");
    expect(service).toContain("Type=oneshot");
    expect(service).toContain("ExecStart=/usr/bin/bash /opt/masar/deploy/jobs/heartbeat.sh");
    const minutes = Number(/TimeoutStartSec=(\d+)min/.exec(service)?.[1]);
    const script = readFileSync(join(ROOT, "deploy/jobs/heartbeat.sh"), "utf8");
    const recheck = Number(/JOBS_RECHECK_SECONDS:-(\d+)/.exec(script)?.[1]);
    expect(minutes * 60).toBeGreaterThan(recheck * 2);
  });
});
