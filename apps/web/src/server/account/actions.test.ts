import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupMemberAction } from "./actions";
import { DEMO_MEMBER_PHONE } from "./demo";

vi.mock("./lookup", () => ({
  loadMemberSnapshot: vi.fn(() =>
    Promise.resolve({
      customerName: "عميل تجريبي",
      mobile: "0550123456",
      membership: null,
      orders: [],
    }),
  ),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lookupMemberAction (بوابة أمان /account — SEC-01)", () => {
  it("تُغلق بالكامل في الإنتاج العام (SITE_INDEXABLE=true) حتى للرقم التجريبي", async () => {
    vi.stubEnv("SITE_INDEXABLE", "true");
    const result = await lookupMemberAction(DEMO_MEMBER_PHONE, "ar");
    expect(result).toEqual({ ok: false, snapshot: null });
  });

  it("ترفض أي رقم غير الرقم التجريبي في بيئة المعاينة لمنع تعداد أرقام العملاء", async () => {
    vi.stubEnv("SITE_INDEXABLE", "false");
    const result = await lookupMemberAction("0501234567", "ar");
    expect(result).toEqual({ ok: false, snapshot: null });
  });

  it("تسمح بالرقم التجريبي وحده في بيئة المعاينة", async () => {
    vi.stubEnv("SITE_INDEXABLE", "false");
    const result = await lookupMemberAction(DEMO_MEMBER_PHONE, "ar");
    expect(result.ok).toBe(true);
    expect(result.snapshot).not.toBeNull();
  });
});
