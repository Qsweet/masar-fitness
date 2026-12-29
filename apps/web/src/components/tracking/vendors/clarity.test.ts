import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientProvider } from "../types";

const injectScript = vi.hoisted(() => vi.fn());
vi.mock("./globals", () => ({ injectScript }));

const CONSENT = { analytics: true, ads: false, version: 2, at: 1 };
const PROVIDERS: readonly ClientProvider[] = [
  { provider: "clarity", config: { projectId: "k3x9ab12cd" } },
];
const PAYLOAD = { eventId: "e1", value: 999, transactionId: "MSR-1", sha256Phone: "a".repeat(64) };

const at = (path: string) => {
  vi.stubGlobal("window", { location: { href: `https://x.test${path}` } });
};

async function load(consent = CONSENT) {
  const { loadSinks } = await import("../load-sinks");
  const { isRecording } = await import("./clarity");
  return { sinks: loadSinks(PROVIDERS, consent, "n0nce"), isRecording };
}

beforeEach(() => {
  vi.resetModules();
  injectScript.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Clarity", () => {
  it("السكربت بالـnonce، والموافقة لكل فئة، واسم الحدث وحده بلا مبلغ ولا مرجع ولا جوال", async () => {
    at("/memberships");
    const { sinks, isRecording } = await load();
    sinks[0]?.send({ event: "page_view", payload: PAYLOAD });
    sinks[0]?.send({ event: "begin_checkout", payload: PAYLOAD });
    expect(injectScript.mock.calls).toEqual([["https://www.clarity.ms/tag/k3x9ab12cd", "n0nce"]]);
    expect(window.clarity?.q).toEqual([
      ["consentv2", { ad_Storage: "denied", analytics_Storage: "granted" }],
      ["event", "begin_checkout"],
    ]);
    expect(isRecording()).toBe(true);
  });

  it.each(["/trial", "/tools/fitness-assessment", "/partner"])("لا يُحمَّل في %s", async (path) => {
    at(path);
    const { sinks, isRecording } = await load();
    expect(sinks).toEqual([]);
    expect(injectScript).not.toHaveBeenCalled();
    expect(isRecording()).toBe(false);
  });

  it("لا يُحمَّل بموافقة على النص القديم ولا برفض التحليلات", async () => {
    at("/");
    expect((await load({ ...CONSENT, version: 1 })).sinks).toEqual([]);
    expect((await load({ ...CONSENT, analytics: false, ads: true })).sinks).toEqual([]);
  });
});
