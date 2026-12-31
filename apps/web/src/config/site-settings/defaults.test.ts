import { SETTING_IDS, SETTINGS, toForm } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { SITE_SETTING_DEFAULTS } from "./index";

const context = { knownPaths: new Set<string>() };

describe("افتراضيات الإعدادات المنظَّمة", () => {
  it.each(SETTING_IDS)("%s يمر بتحقق الحفظ كاملًا ويطابق شكله القانوني", (id) => {
    const checked = SETTINGS[id].validate(SITE_SETTING_DEFAULTS[id], context);
    expect(checked.ok ? [] : checked.error).toEqual([]);
    expect(checked.ok && checked.value).toEqual(SITE_SETTING_DEFAULTS[id]);
  });

  it("لا بند «بانتظار تأكيد المالك» ظاهر في الافتراضي", () => {
    for (const id of SETTING_IDS) {
      const flat = toForm(SETTINGS[id].shape, SITE_SETTING_DEFAULTS[id]);
      const pending = Object.keys(flat).filter(
        (field) => field.endsWith(".pending") && flat[field] === "1",
      );
      for (const field of pending) {
        expect(flat[field.replace(/pending$/, "visible")], `${id} ${field}`).toBe("");
      }
    }
  });

  it("ما لم يؤكده المالك لا يُنشر افتراضيًا", () => {
    const d = SITE_SETTING_DEFAULTS;
    expect(d["club.contact"].email).toBe("");
    expect(d["club.rating"].show).toBe(false);
    expect(d["club.facts"]).toMatchObject({
      machinesOver: "",
      commercialRegistration: "",
      showCommercialRegistration: false,
      showVatNumber: false,
    });
    expect(d["club.paymentMarks"]).toMatchObject({ stcPay: false, tabby: false, tamara: false });
    expect(d["legal.contract"]).toEqual(d["legal.yallaContract"]);
    expect(d["legal.contract"]).toMatchObject({ published: false, reviewed: false, sections: [] });
    expect(d["legal.terms"].published || d["legal.returns"].published).toBe(false);
    // نص التقسيط المعتمد مسودة: لا يُفتح قبل أن ينشره المالك (القرار 220)
    expect(d["legal.installments"]).toMatchObject({ published: false, reviewed: false });
    const sections = d["home.sections"].items.map((item) => item.id);
    expect(sections.indexOf("offers")).toBe(sections.indexOf("plans") - 1);
    expect(d["home.testimonials"].items.every((item) => !item.visible && item.author === "")).toBe(
      true,
    );
    expect(d["home.faq"].items.every((item) => !item.visible && item.pending)).toBe(true);
    expect(d["club.hours"].specials).toEqual([]);
    expect(d["site.announcement"].enabled).toBe(false);
    expect(d["yalla.trial"]).toEqual({ enabled: false, days: "3", meals: false });
  });

  it("لا سؤال افتراضيًا يكرر الأوقات نصًّا: مصدرها `club.hours` وحده", () => {
    const faq = SITE_SETTING_DEFAULTS["home.faq"].items;
    expect(faq).toHaveLength(4);
    for (const item of faq) {
      const text = `${item.question.ar} ${item.answer.ar} ${item.question.en} ${item.answer.en}`;
      expect(text).not.toMatch(/\d{1,2}:\d{2}|صباحًا|مساءً|\b[AP]M\b/);
    }
  });

  it("تقييم Google بلا افتراضي ظاهر (القرار 165): السطر والشارة مطفآن ولا رقم في الكود", () => {
    expect(SITE_SETTING_DEFAULTS["club.rating"]).toEqual({
      showLine: false,
      value: "",
      count: "",
      show: false,
      asOf: "",
    });
  });

  it("العنوان المؤكد من ملف Google: الدائري الغربي", () => {
    const contact = SITE_SETTING_DEFAULTS["club.contact"];
    expect(contact.street.ar).toContain("الطريق الدائري الغربي");
    expect(contact.street.en).toContain("Western Ring Road");
    expect(contact.mapUrl).toBe("https://maps.app.goo.gl/YBbFEXF2StKmbn137");
    expect(contact.plusCode).toBe("CW53+4G");
    expect([contact.latitude, contact.longitude]).toEqual(["26.4077931", "43.9038318"]);
  });

  it("لا سعر ولا مبلغ في أي نص افتراضي خارج الصفحتين القانونيتين", () => {
    const ids = SETTING_IDS.filter((id) => !id.startsWith("legal."));
    for (const id of ids) {
      const texts = Object.values(toForm(SETTINGS[id].shape, SITE_SETTING_DEFAULTS[id])).join(" ");
      expect(texts, id).not.toMatch(/ريال|ر\.س|\bSAR\b|riyal/i);
    }
  });
});
