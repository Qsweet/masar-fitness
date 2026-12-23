import { describe, expect, it } from "vitest";
import { bnplAvailability, parseBnplConfig } from "./config";

const TABBY_ENV = { TABBY_SECRET_KEY: "sk_test_fixture", TABBY_MERCHANT_CODE: "MASAR_SA" };
const TAMARA_ENV = { TAMARA_API_TOKEN: "api-fixture", TAMARA_NOTIFICATION_TOKEN: "notify-fixture" };

describe("parseBnplConfig", () => {
  it("بلا مفاتيح: المزوّدان معطّلان وبلا خلل ضبط", () => {
    expect(parseBnplConfig({})).toEqual({ tabby: null, tamara: null, problems: [] });
    expect(parseBnplConfig({ TABBY_API_BASE: "https://evil.example" }).problems).toEqual([]);
  });

  it.each([undefined, "", "   "])(
    "TABBY_API_BASE غائب (%j): الافتراضي السعودي api.tabby.sa",
    (base) => {
      expect(parseBnplConfig({ ...TABBY_ENV, TABBY_API_BASE: base })).toEqual({
        tabby: {
          secretKey: "sk_test_fixture",
          merchantCode: "MASAR_SA",
          apiBase: "https://api.tabby.sa",
        },
        tamara: null,
        problems: [],
      });
    },
  );

  it.each(["https://api.tabby.ai", "https://api.tabby.sa", " https://api.tabby.sa "])(
    "القيمة المسموحة «%s» تُعتمد",
    (base) => {
      const cfg = parseBnplConfig({ ...TABBY_ENV, TABBY_API_BASE: base });
      expect(cfg.tabby?.apiBase).toBe(base.trim());
      expect(cfg.problems).toEqual([]);
    },
  );

  it.each([
    "https://api.tabby.sa/",
    "http://api.tabby.sa",
    "https://API.tabby.sa",
    "https://api.tabby.ai.evil.example",
    "https://evil.example",
    "https://api.tabby.sa:443",
  ])("قيمة غير مسموحة «%s»: Tabby معطّل وخلل ضبط يسمّي المتغير لا قيمته", (base) => {
    const cfg = parseBnplConfig({ ...TABBY_ENV, ...TAMARA_ENV, TABBY_API_BASE: base });
    expect(cfg.tabby).toBeNull();
    expect(cfg.tamara).not.toBeNull();
    expect(cfg.problems).toEqual([
      {
        variable: "TABBY_API_BASE",
        message: "must be exactly one of: https://api.tabby.ai, https://api.tabby.sa",
      },
    ]);
    expect(JSON.stringify(cfg.problems)).not.toContain(base);
    expect(bnplAvailability({ ...TABBY_ENV, TABBY_API_BASE: base }).tabby).toBe(false);
  });

  it("تمارا: المفتاحان معًا، والبيئة التجريبية بـ«true» حرفيًّا", () => {
    expect(parseBnplConfig({ ...TAMARA_ENV, TAMARA_SANDBOX: "true" }).tamara).toEqual({
      apiToken: "api-fixture",
      notificationToken: "notify-fixture",
      sandbox: true,
    });
    expect(parseBnplConfig(TAMARA_ENV).tamara?.sandbox).toBe(false);
    expect(parseBnplConfig({ TAMARA_API_TOKEN: "x" }).tamara).toBeNull();
  });
});
