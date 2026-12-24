import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildOnlineMetadata } from "./seo-geo";

/** مضيف يلا ستارت يُقرأ من الإعداد المتحقق منه (القرار 144)، فيُستبدل الإعداد هنا لا متغير البيئة. */
const env = { SITE_URL: "https://example.com", YALLA_START_DOMAIN: null as string | null };
vi.mock("../env", () => ({ getEnv: () => env }));

beforeEach(() => {
  env.YALLA_START_DOMAIN = null;
});

describe("الرابط الرسمي ليلا ستارت", () => {
  it("المسار الذي يصل إليه الزائر بلا تحويل", () => {
    const metadata = buildOnlineMetadata("store", "https://example.com/");
    expect(metadata.alternates?.canonical).toBe("https://example.com/online");
  });

  it("على نطاقها المستقل: جذر النطاق", () => {
    env.YALLA_START_DOMAIN = "start.example.com";
    const metadata = buildOnlineMetadata("store", "https://example.com");
    expect(metadata.alternates?.canonical).toBe("https://start.example.com/");
  });
});
