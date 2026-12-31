import { describe, expect, it } from "vitest";
import { MAX_DELIVERY_ATTEMPTS } from "../tracking/delivery";
import { decideMessage, isPossiblyDelivered, MESSAGE_MAX_AGE_HOURS } from "./delivery";

const now = new Date("2026-12-23T10:00:00Z");

describe("قرار رسالة العميل", () => {
  it("القبول يُنهيها", () => {
    expect(decideMessage({ kind: "accepted", status: 202 }, 1, now)).toEqual({ kind: "sent" });
  });

  it.each(["timeout", "connection_lost"])("الغامض (%s) لا يُعاد أبدًا", (reason) => {
    expect(decideMessage({ kind: "ambiguous", reason }, 1, now)).toEqual({
      kind: "review",
      reason,
    });
    expect(isPossiblyDelivered(reason)).toBe(true);
  });

  it.each([500, 502, 503, 504])("%i غامض: ربما سلّمت البوابة ثم تعطلت، فلا إعادة", (status) => {
    const reason = `http_${String(status)}`;
    expect(decideMessage({ kind: "rejected", status }, 1, now)).toEqual({ kind: "review", reason });
    expect(isPossiblyDelivered(reason)).toBe(true);
  });

  it("الممنوع عن العميل يُراجع فورًا، ولا يُقال إنه ربما وصل", () => {
    const outcome = { kind: "refused", reason: "opted_out" } as const;
    expect(decideMessage(outcome, 1, now)).toEqual({ kind: "review", reason: "opted_out" });
    expect(isPossiblyDelivered("opted_out")).toBe(false);
  });

  it.each([400, 401, 422, 429])("الرفض الصريح %i يُعاد ثم يُراجع", (status) => {
    const outcome = { kind: "rejected", status } as const;
    const reason = `http_${String(status)}`;
    expect(decideMessage(outcome, 1, now)).toEqual({
      kind: "retry",
      at: new Date("2026-12-23T10:01:00Z"),
      reason,
    });
    expect(decideMessage(outcome, MAX_DELIVERY_ATTEMPTS, now)).toEqual({ kind: "review", reason });
    expect(isPossiblyDelivered(reason)).toBe(false);
  });

  it("أقصى العمر يغطي سياسة الإعادة كلها", () => {
    let at = now;
    for (let attempts = 1; attempts < MAX_DELIVERY_ATTEMPTS; attempts += 1) {
      const decision = decideMessage({ kind: "not_sent", reason: "ECONNREFUSED" }, attempts, at);
      expect(decision.kind).toBe("retry");
      if (decision.kind === "retry") at = decision.at;
    }
    expect((at.getTime() - now.getTime()) / 3_600_000).toBeLessThan(MESSAGE_MAX_AGE_HOURS);
  });
});
