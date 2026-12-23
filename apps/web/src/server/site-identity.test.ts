import { describe, expect, it, vi } from "vitest";
import { mediaFileUrl } from "@/config/media-library";
import { articleImageUrl } from "./site-identity";

const ORIGIN = "https://example.com";

vi.mock("./env", () => ({ getEnv: () => ({ SITE_URL: ORIGIN }) }));

const ASSET = "asset-1";
const COVER = {
  id: ASSET,
  hash: "a".repeat(64),
  width: 1600,
  height: 900,
  widths: [640, 1280],
  color: "#000000",
  blur: "data:image/webp;base64,AA",
};

describe("صورة المقال في البيانات المنظَّمة", () => {
  it("الغلاف الظاهر في الصفحة بأعرض نسخة منه", () => {
    const url = articleImageUrl(
      { topic: "swimming", media: { [ASSET]: COVER } },
      { cover: { assetId: ASSET, alt: "المسبح" } },
    );
    expect(url).toBe(`${ORIGIN}${mediaFileUrl(COVER.hash, 1280, "webp")}`);
  });

  it("بلا غلاف، أو بغلاف غابت صورته: صورة الموضوع", () => {
    const topic = articleImageUrl({ topic: "swimming" }, {});
    expect(topic.startsWith(ORIGIN)).toBe(true);
    expect(articleImageUrl({ topic: "swimming" }, { cover: { assetId: ASSET, alt: "" } })).toBe(
      topic,
    );
  });
});
