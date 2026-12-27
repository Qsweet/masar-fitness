import { describe, expect, it } from "vitest";
import { safeReturnPath, withReturnPath } from "./return-path";

const PAGE = "/admin/content/settings/site.announcement";

describe("صفحة العودة بعد الدخول", () => {
  it("صفحة داخل اللوحة بمعاملاتها، بلا رسالة الإجراء السابق", () => {
    expect(safeReturnPath(PAGE)).toBe(PAGE);
    expect(safeReturnPath("/admin/sales/orders?q=a&done=x&notice=y&error=z&_rsc=1")).toBe(
      "/admin/sales/orders?q=a",
    );
  });

  it.each([
    undefined,
    null,
    ["/admin/sales"],
    "",
    "/admin",
    "/account",
    "/administrator/x",
    "//evil.test/admin/",
    "https://evil.test/admin/sales",
    "/admin/../account",
    "/admin/%2e%2e/account",
    "/admin/..\\..\\evil",
    "/\\evil.test/admin/",
    "javascript:alert(1)",
    `/admin/${"a".repeat(600)}`,
  ])("مرفوض: %s", (raw) => {
    expect(safeReturnPath(raw)).toBeNull();
  });

  it.each([
    "/admin/login",
    "/admin/verify?next=/admin/sales",
    "/admin/sales/orders/export",
    "/admin/content/preview?target=draft",
    "/admin/content/preview/exit",
    "/admin/content/media/upload",
  ])("ليست صفحة عمل: %s", (raw) => {
    expect(safeReturnPath(raw)).toBeNull();
  });

  it("الرابط يحمل الصفحة الصالحة وحدها", () => {
    expect(withReturnPath("/admin/login", PAGE)).toBe(
      "/admin/login?next=%2Fadmin%2Fcontent%2Fsettings%2Fsite.announcement",
    );
    expect(withReturnPath("/admin/login", "//evil.test")).toBe("/admin/login");
    expect(withReturnPath("/admin/enrol", PAGE)).toBe("/admin/enrol");
  });
});
