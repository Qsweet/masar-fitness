import { describe, expect, it } from "vitest";
import { parseBnplConfig } from "./config";
import { checkTabbyWebhook } from "./webhook-auth";

const VALUE = "webhook-fixture-value-of-32-chars-or-more";
const BASE = { TABBY_SECRET_KEY: "sk_test_fixture", TABBY_MERCHANT_CODE: "MASAR_SA" };
const HEADER = { TABBY_WEBHOOK_HEADER_NAME: "X-Auth-Key", TABBY_WEBHOOK_HEADER_VALUE: VALUE };

function check(env: Record<string, string>, headers: Record<string, string>) {
  const { tabby } = parseBnplConfig({ ...BASE, ...env });
  return tabby === null ? "disabled" : checkTabbyWebhook(tabby, new Headers(headers));
}

describe("توثيق إشعار Tabby بالترويسة المسجَّلة", () => {
  it.each([
    ["القيمة الصحيحة", { "x-auth-key": VALUE }, "verified"],
    ["قيمة أخرى", { "x-auth-key": `${VALUE}x` }, "rejected"],
    ["قيمة فارغة", { "x-auth-key": "" }, "rejected"],
    ["بلا ترويسة", {}, "rejected"],
    ["القيمة في ترويسة أخرى", { "x-other": VALUE }, "rejected"],
  ])("%s", (_label, headers, expected) => {
    expect(check(HEADER, headers as Record<string, string>)).toBe(expected);
  });

  it("غير مضبوطة: not_configured", () => {
    expect(check({}, {})).toBe("not_configured");
  });

  it.each([
    ["TABBY_WEBHOOK_HEADER_VALUE", { TABBY_WEBHOOK_HEADER_NAME: "X-Auth-Key" }],
    ["TABBY_WEBHOOK_HEADER_NAME", { TABBY_WEBHOOK_HEADER_VALUE: VALUE }],
    ["TABBY_WEBHOOK_HEADER_NAME", { ...HEADER, TABBY_WEBHOOK_HEADER_NAME: "bad name" }],
    ["TABBY_WEBHOOK_HEADER_VALUE", { ...HEADER, TABBY_WEBHOOK_HEADER_VALUE: "short" }],
  ])("ضبط ناقص أو قصير يعطّل Tabby ويسمّي %s بلا قيمته", (variable, env) => {
    const cfg = parseBnplConfig({ ...BASE, ...env });
    expect(cfg.tabby).toBeNull();
    expect(cfg.problems.map((problem) => problem.variable)).toEqual([variable]);
    expect(JSON.stringify(cfg.problems)).not.toContain(VALUE);
  });
});
