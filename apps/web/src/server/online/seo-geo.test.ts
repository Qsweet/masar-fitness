import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOnlineMetadata } from "./seo-geo";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("الرابط الرسمي ليلا ستارت", () => {
  it("المسار الذي يصل إليه الزائر بلا تحويل", () => {
    vi.stubEnv("YALLA_START_DOMAIN", "");
    const metadata = buildOnlineMetadata("store", "https://example.com/");
    expect(metadata.alternates?.canonical).toBe("https://example.com/online");
  });

  it("على نطاقها المستقل: جذر النطاق", () => {
    vi.stubEnv("YALLA_START_DOMAIN", "start.example.com");
    const metadata = buildOnlineMetadata("store", "https://example.com");
    expect(metadata.alternates?.canonical).toBe("https://start.example.com/");
  });
});
