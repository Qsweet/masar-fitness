import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPreviewDatabase } from "../../config/preview-db";
import { onlineEnabled, onlineLinkVisible, onlinePreview, onlineSalesOpen } from "./config";

const payments = vi.hoisted(() => ({ mode: "off" }));
vi.mock("../env", () => ({
  getEnv: () => ({ DATABASE_URL: process.env.DATABASE_URL, PAYMENTS: payments }),
}));

beforeEach(() => {
  payments.mode = "off";
  vi.stubEnv("DATABASE_URL", "postgresql://masar:masar@127.0.0.1:5432/masar_preview");
  vi.stubEnv("SITE_URL", "https://preview.example.com");
  vi.stubEnv("SITE_INDEXABLE", "false");
  vi.stubEnv("PAYMENTS_MODE", "off");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("online/config (حراس بيئة يلا ستارت)", () => {
  it("يرفض تشغيل وضع المعاينة برمي خطأ صريح عند تفعيل المبيعات أو الفهرسة", () => {
    vi.stubEnv("ONLINE_PREVIEW", "yes");
    vi.stubEnv("ONLINE_SALES_ENABLED", "yes");
    expect(() => onlinePreview()).toThrow("Invalid isolated online preview configuration");

    vi.stubEnv("ONLINE_SALES_ENABLED", "no");
    vi.stubEnv("SITE_INDEXABLE", "true");
    expect(() => onlinePreview()).toThrow("Invalid isolated online preview configuration");
  });

  it("يسمح بوضع المعاينة فقط في قاعدة معاينة معزولة وبمبيعات وفهرسة مغلقة", () => {
    vi.stubEnv("ONLINE_PREVIEW", "yes");
    vi.stubEnv("ONLINE_SALES_ENABLED", "no");
    expect(onlinePreview()).toBe(true);
    expect(onlineEnabled()).toBe(true);
  });
});

describe("البيع يحتاج مفتاح بيانات صالحًا: بلا مفتاح يفشل ختم الشراء بعد إنشاء الطلب", () => {
  const KEY = "ab".repeat(32);

  function openSales(): void {
    payments.mode = "live";
    vi.stubEnv("ONLINE_PREVIEW", "");
    vi.stubEnv("ONLINE_ENABLED", "yes");
    vi.stubEnv("ONLINE_SALES_ENABLED", "yes");
    vi.stubEnv("ONLINE_MAIL_URL", "https://mail.example.test/send");
    vi.stubEnv("ONLINE_MAIL_TOKEN", "fixture");
    vi.stubEnv("ONLINE_DATA_KEYS", "");
  }

  it.each(["", "ab", "z".repeat(64)])("مفتاح غائب أو غير صالح (%j): مغلق", (key) => {
    openSales();
    vi.stubEnv("ONLINE_DATA_KEY", key);
    expect(onlineSalesOpen()).toBe(false);
  });

  it("مفتاح مفرد أو حلقة مفاتيح صالحة: مفتوح", () => {
    openSales();
    vi.stubEnv("ONLINE_DATA_KEY", KEY);
    expect(onlineSalesOpen()).toBe(true);
    vi.stubEnv("ONLINE_DATA_KEY", "");
    vi.stubEnv("ONLINE_DATA_KEYS", KEY);
    expect(onlineSalesOpen()).toBe(true);
  });

  it("والمعاينة كذلك: تختم كوكي الشراء نفسه", () => {
    vi.stubEnv("ONLINE_PREVIEW", "yes");
    vi.stubEnv("ONLINE_SALES_ENABLED", "no");
    vi.stubEnv("ONLINE_DATA_KEYS", "");
    vi.stubEnv("ONLINE_DATA_KEY", "");
    expect(onlineSalesOpen()).toBe(false);
    vi.stubEnv("ONLINE_DATA_KEY", KEY);
    expect(onlineSalesOpen()).toBe(true);
  });
});

it("accepts the staging role and rejects production or cross-database URLs", () => {
  expect(isPreviewDatabase(new URL("postgresql://app_staging@postgres:5432/masar_staging"))).toBe(
    true,
  );
  for (const url of [
    "postgresql://masar@db:5432/masar",
    "postgresql://app_staging@postgres:5432/masar_test",
    "postgresql://lab_owner@postgres:5432/masar_staging",
    "postgresql://app_staging@postgres:5432/masar_staging?host=db",
  ]) {
    expect(isPreviewDatabase(new URL(url))).toBe(false);
  }
});

describe("onlineLinkVisible (روابط يلا ستارت في الصفحات العامة)", () => {
  it("تتبع حالة المنصة", () => {
    vi.stubEnv("ONLINE_PREVIEW", "");
    vi.stubEnv("ONLINE_CLUB_LINKS", "yes");
    vi.stubEnv("ONLINE_ENABLED", "");
    expect(onlineLinkVisible()).toBe(false);
    vi.stubEnv("ONLINE_ENABLED", "yes");
    expect(onlineLinkVisible()).toBe(true);
  });

  it.each(["", "true", "no"])("مخفية من موقع النادي والمنصة مفتوحة (%j)", (value) => {
    vi.stubEnv("ONLINE_PREVIEW", "");
    vi.stubEnv("ONLINE_ENABLED", "yes");
    vi.stubEnv("ONLINE_CLUB_LINKS", value);
    expect(onlineLinkVisible()).toBe(false);
    expect(onlineEnabled()).toBe(true);
  });

  it("ضبط معاينة غير صالح: مغلقة ومسجَّل بدل إسقاط الصفحة، والفحص الصريح يبقى يرمي", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("ONLINE_PREVIEW", "yes");
    vi.stubEnv("ONLINE_SALES_ENABLED", "yes");
    expect(onlineLinkVisible()).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("online.link_check_failed"));
    expect(() => onlineEnabled()).toThrow("Invalid isolated online preview configuration");
    log.mockRestore();
  });
});
