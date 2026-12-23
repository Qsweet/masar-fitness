import { describe, expect, it } from "vitest";
import { reconcileProviders } from "./providers";

const clock = (): Date => new Date("2026-06-15T09:00:00Z");
const BNPL = {
  ...{ TABBY_SECRET_KEY: "sk_test_fixture", TABBY_MERCHANT_CODE: "M" },
  ...{ TAMARA_API_TOKEN: "a", TAMARA_NOTIFICATION_TOKEN: "n" },
};
const MOYASAR = {
  ...{ PAYMENTS_MODE: "test", PAYMENTS_PROVIDER: "moyasar", PAYMENTS_MIN_PAYMENT_MINUTES: "10" },
  ...{ MOYASAR_SECRET_KEY: "sk_test_fixture", MOYASAR_WEBHOOK_SECRET: "w".repeat(32) },
};
const ids = (env: Record<string, string>) =>
  reconcileProviders(env, clock).providers.map((provider) => provider.id);

describe("مزوّدو المطابقة", () => {
  it("كل مزوّد مضبوط يدخل الدورة، وتابي وتمارا بلا Moyasar أيضًا", () => {
    expect(ids({ ...MOYASAR, ...BNPL })).toEqual(["moyasar", "tabby", "tamara"]);
    expect(ids(BNPL)).toEqual(["tabby", "tamara"]);
    expect(ids(MOYASAR)).toEqual(["moyasar"]);
    expect(ids({})).toEqual([]);
  });

  it("خلل مزوّد لا يحجب مطابقة غيره، ويُذكر باسم متغيره", () => {
    const broken = reconcileProviders({ ...BNPL, ...MOYASAR, MOYASAR_SECRET_KEY: "" }, clock);
    expect(broken.providers.map((provider) => provider.id)).toEqual(["tabby", "tamara"]);
    expect(broken.problems.join()).toContain("MOYASAR_SECRET_KEY");
  });

  it("مزوّد الاختبار لا يُطابَق من سكربت", () => {
    const env = {
      ...{ PAYMENTS_MODE: "test", PAYMENTS_PROVIDER: "fake", PAYMENTS_MIN_PAYMENT_MINUTES: "10" },
      PAYMENTS_FAKE_WEBHOOK_SECRET: "f".repeat(32),
    };
    expect(reconcileProviders(env, clock).problems).toHaveLength(1);
  });
});
