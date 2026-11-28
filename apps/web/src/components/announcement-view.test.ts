import { describe, expect, it } from "vitest";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { defaultDictionary } from "@/i18n/dictionaries";
import { announcementView } from "./announcement-view";

const base = SITE_SETTING_DEFAULTS["site.announcement"];
const live = {
  ...base,
  enabled: true,
  text: { ar: "عرض جديد على الاشتراكات", en: "A new membership offer" },
  from: "2027-01-01",
  to: "2027-01-31",
};

function view(setting: typeof base, locale: "ar" | "en", today = "2027-01-10") {
  return announcementView({
    settings: { ...SITE_SETTING_DEFAULTS, "site.announcement": setting },
    dictionary: defaultDictionary(locale),
    locale,
    today,
  });
}

describe("شريط الإعلان", () => {
  it("الافتراضي مطفأ فلا يُرسم", () => {
    expect(view(base, "ar")).toBeNull();
  });

  it("يسري داخل نافذته بلغة الزائر", () => {
    expect(view(live, "ar")).toMatchObject({ text: live.text.ar, link: null, dismissible: true });
    expect(view(live, "en")?.text).toBe(live.text.en);
    expect(view(live, "ar", "2027-02-01")).toBeNull();
    expect(view(live, "ar", "2026-12-31")).toBeNull();
  });

  it("بلا ترجمة لا يُعرض في الإنجليزية", () => {
    expect(view({ ...live, text: { ar: live.text.ar, en: "" } }, "en")).toBeNull();
  });

  it("الرابط الداخلي بلغة الزائر، وواتساب برقم الإعداد", () => {
    const internal = {
      ...live,
      linkKind: "internal" as const,
      linkPath: "/memberships",
      linkLabel: { ar: "الاشتراكات", en: "Memberships" },
    };
    expect(view(internal, "en")?.link).toEqual({
      href: "/en/memberships",
      label: "Memberships",
      external: false,
    });
    const chat = { ...internal, linkKind: "whatsapp" as const };
    expect(view(chat, "ar")?.link?.href).toContain("https://wa.me/966553240111");
    expect(view(chat, "ar")?.link?.external).toBe(true);
  });

  it("مفتاح الإخفاء يتغير بتغير النص", () => {
    const other = { ...live, text: { ar: "إعلان آخر", en: "Another" } };
    expect(view(live, "ar")?.key).not.toBe(view(other, "ar")?.key);
    expect(view(live, "ar")?.key).toBe(view(live, "en")?.key);
  });
});
