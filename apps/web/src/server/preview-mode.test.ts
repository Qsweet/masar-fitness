import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { previewShortcutsFor } = await import("./preview-mode");

const LAB_DB = "postgresql://app_staging:x@postgres:5432/masar_staging";
const LIVE_DB = "postgresql://masar:x@db:5432/masar";

const base = {
  siteIndexable: false,
  siteUrl: "https://mastersway.co",
  databaseUrl: LIVE_DB,
  checkoutPreview: false,
  onlinePreviewFlag: false,
  paymentsOff: true,
};

describe("previewShortcutsFor: اختصارات المعاينة تفشل مغلقة", () => {
  it("نشر حقيقي غير مفهرس بلا علم معاينة: مغلق (كان يُفتح بغياب SITE_INDEXABLE وحده)", () => {
    expect(previewShortcutsFor(base)).toBe(false);
  });

  it("الموقع المفهرس مغلق ولو اجتمعت كل الأعلام", () => {
    const all = { ...base, siteIndexable: true, checkoutPreview: true, onlinePreviewFlag: true };
    expect(previewShortcutsFor({ ...all, databaseUrl: LAB_DB })).toBe(false);
    expect(previewShortcutsFor({ ...all, siteUrl: "http://127.0.0.1:3100" })).toBe(false);
  });

  it("عنوان الجهاز نفسه مفتوح للتطوير واختبارات المتصفح", () => {
    expect(previewShortcutsFor({ ...base, siteUrl: "http://127.0.0.1:3100" })).toBe(true);
  });

  it("معاينة الشراء المتحقق منها تفتح، ولا تفتح مع مزوّد دفع", () => {
    expect(previewShortcutsFor({ ...base, checkoutPreview: true })).toBe(true);
    expect(previewShortcutsFor({ ...base, checkoutPreview: true, paymentsOff: false })).toBe(false);
  });

  it("ONLINE_PREVIEW يفتح على قاعدة المعاينة المعزولة وحدها", () => {
    const lab = { ...base, onlinePreviewFlag: true, siteUrl: "https://preview.mastersway.co" };
    expect(previewShortcutsFor({ ...lab, databaseUrl: LAB_DB })).toBe(true);
    expect(previewShortcutsFor(lab)).toBe(false);
    expect(previewShortcutsFor({ ...lab, databaseUrl: LAB_DB, paymentsOff: false })).toBe(false);
  });
});
