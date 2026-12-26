import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { CrmQueueRow } from "@masar/db";
import { crmTarget, decideCrmDelivery, signCrmBody } from "./dispatch";

const NOW = new Date("2026-12-26T09:00:00Z");
const SECRET = "a".repeat(32);
const URL_OK = "https://crm.example.com/website_hook.php";
const row = (attempts: number, createdAt = NOW): CrmQueueRow => ({
  id: "0",
  event: "order.paid",
  entityId: "0",
  attempts,
  createdAt,
});

describe("إعداد الربط مع نظام علاقات العملاء", () => {
  it("بلا القيمتين مطفأ، وبإحداهما أو بقيمة ضعيفة يُرفض باسم المتغير وحده", () => {
    expect(crmTarget({})).toBeNull();
    const base = { CRM_WEBHOOK_URL: URL_OK, CRM_WEBHOOK_SECRET: SECRET };
    expect(crmTarget(base)).toEqual({ url: URL_OK, secret: SECRET, includeServices: false });
    // أحداث الخدمات مغلقة إلا بـ yes حرفيًا (القرار 173)
    for (const value of ["", "true", "YES", "1"]) {
      expect(crmTarget({ ...base, CRM_SERVICE_EVENTS: value })?.includeServices).toBe(false);
    }
    expect(crmTarget({ ...base, CRM_SERVICE_EVENTS: "yes" })?.includeServices).toBe(true);
    const masked = `${"a".repeat(36)}••••`;
    for (const secret of ["", "short", masked]) {
      expect(() => crmTarget({ CRM_WEBHOOK_URL: URL_OK, CRM_WEBHOOK_SECRET: secret })).toThrow(
        "CRM_WEBHOOK_SECRET must be at least 32 plain characters.",
      );
    }
    for (const url of ["", "http://crm.example.com/x", "nope"]) {
      expect(() => crmTarget({ CRM_WEBHOOK_URL: url, CRM_WEBHOOK_SECRET: SECRET })).toThrow(
        "CRM_WEBHOOK_URL",
      );
    }
  });

  it("التوقيع يشمل الوقت والجسم الخام", () => {
    const expected = createHmac("sha256", SECRET).update('17.{"x":1}').digest("hex");
    expect(signCrmBody(SECRET, "17", '{"x":1}')).toBe(expected);
  });
});

describe("قرار الإعادة", () => {
  it("سر خاطئ أو انقطاع يُعاد، وحدث مرفوض المحتوى يُراجع، وبعد سبعة أيام يُراجع", () => {
    const bad = (status: number | null) => ({ ok: false, status, reason: "x" }) as const;
    expect(decideCrmDelivery({ ok: true, status: 200 }, row(0), NOW).kind).toBe("sent");
    expect(decideCrmDelivery(bad(401), row(0), NOW)).toMatchObject({
      kind: "retry",
      at: new Date("2026-12-26T09:01:00Z"),
    });
    expect(decideCrmDelivery(bad(null), row(50), NOW)).toMatchObject({
      kind: "retry",
      at: new Date("2026-12-26T10:00:00Z"),
    });
    expect(decideCrmDelivery(bad(400), row(0), NOW).kind).toBe("review");
    expect(decideCrmDelivery(bad(503), row(9, new Date("2026-12-19T09:00:00Z")), NOW).kind).toBe(
      "review",
    );
  });
});
