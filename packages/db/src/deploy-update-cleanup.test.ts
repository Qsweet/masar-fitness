import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeployHarness } from "./test-support/deploy-harness";

/** تنظيف صور الموقع القديمة بعد نشر ناجح (القرار 209): على خادم وهمي، لا Docker حقيقي. */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
let server: DeployHarness;

beforeEach(() => {
  server = new DeployHarness();
});
afterEach(() => {
  server.cleanup();
});

const deploy = (env: Record<string, string> = {}) => {
  const version = server.commit();
  return { version, result: server.update([], env) };
};

describe("تنظيف القرص بعد النشر", () => {
  it("يبقى العامل والسابق وحدهما، وصور غيرنا لا تُمس", () => {
    server.image("other-project");
    const second = deploy();
    expect(second.result.status, second.result.output).toBe(0);
    expect(server.images()).toEqual([server.first, second.version, "other-project"].sort());
    const third = deploy();
    expect(third.result.status, third.result.output).toBe(0);
    expect(server.images()).toEqual([second.version, third.version, "other-project"].sort());
    const fourth = deploy();
    expect(server.images()).toEqual([third.version, fourth.version, "other-project"].sort());
    expect([server.running(), server.tag("previous")]).toEqual([fourth.version, third.version]);
  });

  it("نشر فاشل لا يحذف شيئًا، وصورته تُحذف بعد النجاح التالي", () => {
    const second = deploy();
    const third = server.commit();
    expect(server.update([], { BAD_HEALTH: third }).status).toBe(1);
    expect(server.images()).toEqual([server.first, second.version, third].sort());
    expect(server.running()).toBe(second.version);
    const fourth = deploy();
    expect(fourth.result.status, fourth.result.output).toBe(0);
    expect(server.images()).toEqual([second.version, fourth.version].sort());
  });

  it("تعذّر الحذف لا يُفشل النشر، ويُعاد في النشر التالي", () => {
    deploy();
    const third = deploy({ FAIL_REMOVE: "1" });
    expect(third.result.status, third.result.output).toBe(0);
    expect(server.mark("deploy-status")).toContain("state=success");
    expect(server.images()).toHaveLength(3);
    const fourth = deploy();
    expect(server.images()).toEqual([third.version, fourth.version].sort());
  });
});
