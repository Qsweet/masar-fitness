import { describe, expect, it } from "vitest";
import {
  isShortPartnerPin,
  parseNewPartnerPin,
  PARTNER_PIN_MAX_LENGTH,
  PARTNER_PIN_MIN_LENGTH,
} from "./portal-pin";

describe("رمز بوابة شريك جديد", () => {
  it("يقبل الحدين ويقص المسافات حوله", () => {
    const shortest = "48291374";
    expect(parseNewPartnerPin(` ${shortest} `)).toEqual({ ok: true, value: shortest });
    expect(parseNewPartnerPin("4829137".padEnd(PARTNER_PIN_MAX_LENGTH, "x")).ok).toBe(true);
  });

  it.each([
    ["أقصر من الحد", "7".repeat(PARTNER_PIN_MIN_LENGTH - 1), "partner.pin_too_short"],
    ["مسافات تكمل الطول", `${"7".repeat(PARTNER_PIN_MIN_LENGTH - 1)}   `, "partner.pin_too_short"],
    ["أطول من الحد", "7".repeat(PARTNER_PIN_MAX_LENGTH + 1), "partner.pin_too_long"],
  ])("يرفض %s", (_name, raw, reason) => {
    const parsed = parseNewPartnerPin(raw);
    expect(parsed.ok ? null : parsed.error.reason).toBe(reason);
  });

  it.each([
    "11111111",
    "12121212",
    "12341234",
    "12345678",
    "87654321",
    "34567890",
    "09876543",
    "abcdefgh",
  ])("يرفض المكرر والمتتابع %s", (raw) => {
    const parsed = parseNewPartnerPin(raw);
    expect(parsed.ok ? null : parsed.error.reason).toBe("partner.pin_too_simple");
  });

  it.each(["11223344", "12345679", "13579135", "90817263", "aaaaaaab"])(
    "يقبل ما ليس تكرارًا كاملًا ولا تتابعًا كاملًا %s",
    (raw) => {
      expect(parseNewPartnerPin(raw).ok).toBe(true);
    },
  );

  it("الرموز القائمة تُعلَّم قصيرة ولا تُرفض هنا", () => {
    expect(isShortPartnerPin("482913")).toBe(true);
    expect(isShortPartnerPin("48291374")).toBe(false);
  });
});
