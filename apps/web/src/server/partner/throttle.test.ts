import { beforeEach, describe, expect, it } from "vitest";
import {
  allowPartnerPinAttempt,
  MAX_PARTNER_PIN_ATTEMPTS_PER_IP,
  MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG,
} from "./throttle";

const SLUG = "cafe-riyadh";

beforeEach(() => {
  // المحدِّدات على globalThis: كل اختبار يبدأ بنوافذ فارغة
  Reflect.deleteProperty(globalThis, "masarPartnerLimiters");
});

describe("حد محاولات PIN لبوابة الشريك", () => {
  it("حد الشريك يسري من أي عنوان، وبأي كتابة للمعرّف", () => {
    for (let index = 0; index < MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG; index += 1) {
      expect(allowPartnerPinAttempt(`203.0.113.${String(index)}`, SLUG)).toBe(true);
    }
    expect(allowPartnerPinAttempt("203.0.113.200", SLUG)).toBe(false);
    expect(allowPartnerPinAttempt("203.0.113.201", `  ${SLUG.toUpperCase()} `)).toBe(false);
    // شريك آخر لا يتأثر
    expect(allowPartnerPinAttempt("203.0.113.202", "other-partner")).toBe(true);
  });

  it("عنوان تجاوز حدّه يُرفض ولا يستهلك من نافذة شريك آخر", () => {
    const ip = "198.51.100.9";
    for (let index = 0; index < MAX_PARTNER_PIN_ATTEMPTS_PER_IP; index += 1) {
      expect(allowPartnerPinAttempt(ip, `filler-${String(index)}`)).toBe(true);
    }
    for (let index = 0; index < MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG * 2; index += 1) {
      expect(allowPartnerPinAttempt(ip, SLUG)).toBe(false);
    }
    for (let index = 0; index < MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG; index += 1) {
      expect(allowPartnerPinAttempt(`203.0.113.${String(index)}`, SLUG)).toBe(true);
    }
  });
});
