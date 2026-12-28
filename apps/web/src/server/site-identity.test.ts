import { describe, expect, it, vi } from "vitest";
import { mediaFileUrl } from "@/config/media-library";
import { articleImageUrl, articleShareImage } from "./site-identity";

const ORIGIN = "https://example.com";

vi.mock("./env", () => ({ getEnv: () => ({ SITE_URL: ORIGIN }) }));

/** مقال له غلاف مصمَّم */
const SLUG = "with-cover";
vi.mock("@/config/article-covers", () => ({
  articleCover: (slug: string) =>
    slug === "with-cover"
      ? { image: { src: "/cover.jpg", width: 1536, height: 864 }, alt: { ar: "غلاف", en: "Cover" } }
      : undefined,
}));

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
      { slug: SLUG, topic: "swimming", media: { [ASSET]: COVER } },
      { cover: { assetId: ASSET, alt: "المسبح" } },
      "ar",
    );
    expect(url).toBe(`${ORIGIN}${mediaFileUrl(COVER.hash, 1280, "webp")}`);
  });

  it("بلا غلاف، أو بغلاف غابت صورته: صورة الموضوع", () => {
    const topic = articleImageUrl({ slug: "no-cover", topic: "swimming" }, {}, "ar");
    expect(topic.startsWith(ORIGIN)).toBe(true);
    expect(
      articleImageUrl(
        { slug: "no-cover", topic: "swimming" },
        { cover: { assetId: ASSET, alt: "" } },
        "ar",
      ),
    ).toBe(topic);
  });

  it("الغلاف المصمَّم حين لا غلاف من المكتبة، بنص لغة الصفحة، وغلاف المكتبة يغلبه", () => {
    const article = { slug: SLUG, topic: "training", media: { [ASSET]: COVER } } as const;
    const image = { path: "/cover.jpg", width: 1536, height: 864 };
    expect(articleShareImage(article, {}, "ar")).toEqual({ ...image, alt: "غلاف" });
    expect(articleShareImage(article, {}, "en")).toEqual({ ...image, alt: "Cover" });
    expect(articleImageUrl(article, {}, "ar")).toBe(`${ORIGIN}/cover.jpg`);
    const library = articleShareImage(article, { cover: { assetId: ASSET, alt: "المسبح" } }, "ar");
    expect(library).toMatchObject({ width: 1280, height: 720, alt: "المسبح" });
  });
});
