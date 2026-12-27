import { describe, expect, it } from "vitest";
import { isWhatsappChat } from "./whatsapp-clicks";

describe("رابط محادثة النادي على واتساب", () => {
  it.each(["https://wa.me/966500000000", "https://wa.me/966500000000?text=%D9%85"])(
    "%s تواصل",
    (href) => {
      expect(isWhatsappChat(href)).toBe(true);
    },
  );

  it.each([
    "https://wa.me/?text=%D9%86%D8%AA%D9%8A%D8%AC%D8%AA%D9%8A",
    "https://example.com/?next=https://wa.me/966500000000",
    "tel:+966500000000",
  ])("%s ليس تواصلًا", (href) => {
    expect(isWhatsappChat(href)).toBe(false);
  });
});
