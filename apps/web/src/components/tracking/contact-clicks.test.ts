import { describe, expect, it } from "vitest";
import { directionsUrl } from "@/content/site/club-links";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { contactEvent, pageInterest } from "./contact-clicks";

describe("روابط التواصل", () => {
  it.each([
    ["https://wa.me/966500000000", "whatsapp_click"],
    ["https://wa.me/966500000000?text=%D9%85", "whatsapp_click"],
    ["tel:+966163240111", "phone_click"],
    ["https://maps.app.goo.gl/abc", "directions_click"],
    ["https://www.google.com/maps/dir/?api=1&destination=1", "directions_click"],
  ])("%s ← %s", (href, event) => {
    expect(contactEvent(href)).toBe(event);
  });

  it("رابطا الخريطة والاتجاهات في إعدادات الموقع الافتراضية يُقاسان", () => {
    const contact = SITE_SETTING_DEFAULTS["club.contact"];
    expect(contactEvent(contact.mapUrl)).toBe("directions_click");
    expect(contactEvent(directionsUrl(contact))).toBe("directions_click");
  });

  it.each([
    "https://wa.me/?text=%D9%86%D8%AA%D9%8A%D8%AC%D8%AA%D9%8A",
    "https://example.com/?next=https://wa.me/966500000000",
    "https://www.google.com/search?q=maps",
  ])("%s ليس تواصلًا", (href) => {
    expect(contactEvent(href)).toBeNull();
  });
});

describe("خدمة الصفحة", () => {
  it.each([
    ["/programs/personal-training", "personalTraining"],
    ["/en/programs/adult-swimming", "swimming"],
    ["/checkout/personal-training-start", "personalTraining"],
    ["/memberships/one-year", "membership"],
    ["/", undefined],
    ["/programs/rehab", undefined],
  ])("%s ← %s", (path, interest) => {
    expect(pageInterest(path)).toBe(interest);
  });
});
