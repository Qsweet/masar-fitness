import { describe, expect, it } from "vitest";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import {
  addressLine,
  directionsUrl,
  localizedText,
  phoneDisplay,
  phoneHref,
  textLocale,
  whatsappUrl,
} from "./club-links";

describe("روابط النادي من إعداد التواصل", () => {
  it("العنوان المؤكد سطرًا واحدًا باللغتين", () => {
    expect(addressLine(CONTACT_DEFAULT, "ar")).toBe(
      "4870 الطريق الدائري الغربي، 8177، حي الرحاب، بريدة 52581",
    );
    expect(addressLine(CONTACT_DEFAULT, "en")).toBe(
      "4870 Western Ring Road, 8177, Ar Rihab, Buraidah 52581",
    );
  });

  it("واتساب بالرقم بلا علامة + وبرسالة مرمّزة", () => {
    expect(whatsappUrl(CONTACT_DEFAULT, "مرحبًا")).toBe(
      `https://wa.me/966553240111?text=${encodeURIComponent("مرحبًا")}`,
    );
    const changed = { ...CONTACT_DEFAULT, whatsapp: "+966500000001" };
    expect(whatsappUrl(changed, "x")).toBe("https://wa.me/966500000001?text=x");
  });

  it("الاتجاهات: رابط المالك إن وُجد، وإلا بالإحداثيات", () => {
    expect(directionsUrl(CONTACT_DEFAULT)).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=26.4077931%2C43.9038318",
    );
    const custom = { ...CONTACT_DEFAULT, directionsUrl: "https://maps.app.goo.gl/abc" };
    expect(directionsUrl(custom)).toBe("https://maps.app.goo.gl/abc");
  });

  it("الهاتف رابطًا وعرضًا", () => {
    expect(phoneHref(CONTACT_DEFAULT)).toBe("tel:+966163240111");
    expect(phoneDisplay(CONTACT_DEFAULT)).toBe("016 324 0111");
  });

  it("النص بلغة الزائر، والعربي حين لا ترجمة", () => {
    expect(localizedText({ ar: "ساونا", en: "Sauna" }, "en")).toBe("Sauna");
    expect(localizedText({ ar: "ساونا", en: "" }, "en")).toBe("ساونا");
    expect(textLocale({ ar: "ساونا", en: "" }, "en")).toBe("ar");
    expect(textLocale({ ar: "ساونا", en: "Sauna" }, "en")).toBe("en");
  });
});
