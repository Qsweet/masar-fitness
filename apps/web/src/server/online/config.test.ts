import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPreviewDatabase } from "../../config/preview-db";
import { onlineEnabled, onlinePreview } from "./config";

beforeEach(() => {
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
