import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ButtonLink } from "./button-link";
import styles from "./button.module.css";

const html = (href: string) =>
  renderToStaticMarkup(createElement(ButtonLink, { href, external: true, children: "راسلنا" }));

describe("زر واتساب (القرار 194)", () => {
  it("كل رابط محادثة أخضر بشعاره، وغيره على لونه", () => {
    const chat = html("https://wa.me/966500000000?text=x");
    expect(chat).toContain(String(styles.whatsapp));
    expect(chat).toContain("<svg");
    const map = html("https://maps.example.test/");
    expect(map).not.toContain(String(styles.whatsapp));
    expect(map).not.toContain("<svg");
  });
});
