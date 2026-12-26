import type { SettingValues } from "@masar/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isPrivatePage } from "@/components/tracking/private-pages";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";

/** بوابة نشر صفحتي يلا ستارت وما يُطلب من المشتري (القرار 177). */
const env = { SITE_URL: "https://club.example", YALLA_START_DOMAIN: "yalla.example" };
vi.mock("../env", () => ({ getEnv: () => env }));
vi.mock("../content/site-content", () => ({ getPublishedContent: vi.fn() }));

const legal = await import("./legal");

type Page = SettingValues["legal.yallaTerms"];
const page = (body: string, over: Partial<Page> = {}): Page => ({
  published: true,
  reviewed: true,
  updatedOn: "2026-12-26",
  intro: { ar: "", en: "" },
  sections: [{ heading: { ar: "قسم", en: "" }, body: { ar: body, en: "" } }],
  ...over,
});
const LIVE = { "legal.yallaTerms": page("الشروط"), "legal.yallaReturns": page("الاسترداد") };

beforeEach(() => {
  vi.unstubAllEnvs();
});

describe("بوابة النشر", () => {
  it("الافتراضي فارغ وغير منشور: لا صفحة ولا موافقة", () => {
    expect(SITE_SETTING_DEFAULTS["legal.yallaTerms"].sections).toEqual([]);
    expect(legal.liveYallaLegalPages(SITE_SETTING_DEFAULTS)).toEqual([]);
    expect(legal.yallaAgreement(SITE_SETTING_DEFAULTS)).toBeNull();
  });

  it("نشر صفحتي النادي لا يفتح صفحتي يلا ستارت", () => {
    const club = { ...SITE_SETTING_DEFAULTS, "legal.terms": page("أ"), "legal.returns": page("ب") };
    expect(legal.liveYallaLegalPages(club)).toEqual([]);
    expect(legal.yallaAgreement(club)).toBeNull();
  });

  it.each([{ published: false }, { reviewed: false }, { sections: [] }])(
    "صفحة ينقصها شرط %o لا تُفتح ولا تُطلب الموافقة عليها",
    (over) => {
      const settings = { ...LIVE, "legal.yallaTerms": page("الشروط", over) };
      expect(legal.liveYallaLegalPages(settings)).toEqual(["returns"]);
      expect(legal.yallaAgreement(settings)).toBeNull();
    },
  );

  it("النسخة تتغير بتغير النص وحده", () => {
    const first = legal.yallaAgreement(LIVE);
    const next = legal.yallaAgreement({ ...LIVE, "legal.yallaTerms": page("نص آخر") });
    expect(first?.termsVersion).toMatch(/^[0-9a-f]{64}$/u);
    expect(next?.termsVersion).not.toBe(first?.termsVersion);
    expect(next?.returnsVersion).toBe(first?.returnsVersion);
  });
});

describe("حكم الخادم", () => {
  const versions = { termsVersion: "a".repeat(64), returnsVersion: "b".repeat(64) };
  const none = { termsVersion: undefined, returnsVersion: undefined };

  it.each([
    ["منشورتان وموافق على المعروض", { accepted: true, ...versions }, versions, null],
    ["منشورتان بلا علامة", { accepted: false, ...versions }, versions, "required"],
    ["نص آخر", { accepted: true, ...versions, termsVersion: "c" }, versions, "changed"],
    ["نُشرتا بعد فتح النموذج", { accepted: true, ...none }, versions, "changed"],
    ["أُخفيتا بعد فتح النموذج", { accepted: true, ...versions }, null, "changed"],
    ["غير منشورتين وموافق على المعروض", { accepted: true, ...none }, null, null],
    ["غير منشورتين بلا علامة", { accepted: false, ...none }, null, "required"],
  ] as const)("%s", (_name, submitted, current, expected) => {
    expect(legal.yallaAgreementProblem(submitted, current)).toBe(expected);
  });
});

describe("الخريطة والوصف", () => {
  it("لا تدخل الخريطة إلا الصفحة المنشورة، على مضيف يلا ستارت", () => {
    const locs = (settings: SettingValues) =>
      legal.yallaSitemapUrls(settings).map((url) => url.loc);
    expect(locs(SITE_SETTING_DEFAULTS)).toEqual(["https://yalla.example/"]);
    expect(locs({ ...SITE_SETTING_DEFAULTS, ...LIVE })).toEqual([
      "https://yalla.example/",
      "https://yalla.example/online/terms",
      "https://yalla.example/online/returns",
    ]);
  });

  it("canonical على مضيفها، والفهرسة تتبع إعداد الموقع", () => {
    const closed = legal.yallaLegalMetadata("terms");
    expect(closed.alternates?.canonical).toBe("https://yalla.example/online/terms");
    expect(closed.robots).toEqual({ index: false, follow: false });
    vi.stubEnv("SITE_INDEXABLE", "true");
    expect(legal.yallaLegalMetadata("terms").robots).toEqual({ index: true, follow: true });
  });

  it("الصفحتان عامتان لا تُعاملان كشاشة عضو، وما سواهما كما كان", () => {
    expect(isPrivatePage("https://yalla.example/online/terms")).toBe(false);
    expect(isPrivatePage("https://yalla.example/ar/online/returns")).toBe(false);
    expect(isPrivatePage("https://yalla.example/online/today")).toBe(true);
    expect(isPrivatePage("https://yalla.example/online/terms/x")).toBe(true);
  });
});
