// @vitest-environment jsdom
import { act, createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { online } from "@/i18n/dictionaries/online-ar";
import { onlineLegal as t } from "@/i18n/dictionaries/online-legal-ar";
import type { OnlineCheckoutState } from "@/server/online/checkout-state";
import { alertText, button, cleanUp, press, show, uncaught } from "@/test/dom-kit";

/** روابط صفحتي يلا ستارت في الدفع والتذييل بحالتيهما، وبقاء ما كتبه المشتري (القرار 177). */
const buyOnline =
  vi.fn<(previous: OnlineCheckoutState, form: FormData) => Promise<OnlineCheckoutState>>();
vi.mock("@/server/online/purchase-actions", () => ({ buyOnline }));

const { CheckoutForm } = await import("./checkout-form");
const { checkoutLabels } = await import("./checkout-labels");
const { OnlineFrame } = await import("./frame");
const { LegalDocument } = await import("./legal-document");

const VERSIONS = { termsVersion: "a".repeat(64), returnsVersion: "b".repeat(64) };
const EMPTY = { name: "", email: "", mobile: "", coupon: "", adult: false, signature: "" };
const state = (over: Partial<OnlineCheckoutState> = {}): OnlineCheckoutState => ({
  values: EMPTY,
  versions: null,
  problem: null,
  contractErrors: {},
  ...over,
});
const checkout = (initial: OnlineCheckoutState) =>
  h(CheckoutForm, {
    initial,
    contract: null,
    labels: checkoutLabels,
    preview: false,
    footer: null,
    children: null,
  });
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/gu)].map((match) => match[1]);

afterEach(cleanUp);

describe("مربع الموافقة", () => {
  it("غير منشورتين: لا رابط إليهما ولا ذكر لهما، ولا رابط إلى صفحتي النادي", () => {
    const html = renderToStaticMarkup(checkout(state()));
    expect(hrefs(html)).toEqual(["/ar/privacy"]);
    expect(html).not.toContain(t.terms.title);
    expect(html).not.toContain(t.returns.title);
    expect(html).not.toContain('name="legalTerms"');
  });

  it("منشورتان: رابطاهما في تبويب جديد ونسختاهما في النموذج", () => {
    const html = renderToStaticMarkup(checkout(state({ versions: VERSIONS })));
    expect(hrefs(html)).toEqual(["/online/terms", "/online/returns", "/ar/privacy"]);
    expect(html).toContain(`name="legalTerms" value="${VERSIONS.termsVersion}"`);
    expect(html).toContain(`name="legalReturns" value="${VERSIONS.returnsVersion}"`);
  });

  it("لا تُحدَّد مسبقًا في أي حالة", async () => {
    for (const problem of [null, "required", "changed"] as const) {
      const box = await show(checkout(state({ versions: VERSIONS, problem })));
      expect(box.querySelector<HTMLInputElement>('[name="agreement"]')?.checked).toBe(false);
      cleanUp();
    }
  });
});

it("تغيّر النص والنموذج مفتوح: يُسأل من جديد وما كُتب باقٍ والعلامة مرفوعة", async () => {
  const typed = { ...EMPTY, name: "خالد", email: "k@example.test", mobile: "0512345678" };
  buyOnline.mockResolvedValue(
    state({ values: { ...typed, adult: true }, versions: VERSIONS, problem: "changed" }),
  );
  const box = await show(checkout(state()));
  const input = (name: string) => {
    const found = box.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (!found) throw new Error(name);
    return found;
  };
  for (const name of ["name", "email", "mobile"] as const) input(name).value = typed[name];
  input("adult").checked = true;
  input("agreement").checked = true;
  await press(button(box, online.buy));
  await act(async () => {
    await Promise.resolve();
  });
  expect(alertText(box)).toBe(t.changed);
  for (const name of ["name", "email", "mobile"] as const) {
    expect(input(name).value).toBe(typed[name]);
  }
  expect(input("adult").checked).toBe(true);
  expect(input("agreement").checked).toBe(false);
  expect(document.activeElement).toBe(input("agreement"));
  expect(input("legalTerms").value).toBe(VERSIONS.termsVersion);
  expect(uncaught).toEqual([]);
});

describe("التذييل والصفحة", () => {
  const footer = (legalPages: readonly ("terms" | "returns")[]) =>
    hrefs(
      renderToStaticMarkup(
        h(OnlineFrame, {
          ...{ preview: false, screen: "store", member: false, legalPages },
          children: null,
        }),
      ),
    );

  it("لا رابط إلى صفحة غير منشورة، ولا إلى صفحتي النادي", () => {
    expect(footer([]).filter((href) => /terms|returns/u.test(href ?? ""))).toEqual([]);
    expect(footer(["terms"])).toContain("/online/terms");
    expect(footer(["terms"])).not.toContain("/online/returns");
    expect(footer(["terms", "returns"])).toContain("/online/returns");
    expect(footer(["terms", "returns"])).not.toContain("/ar/terms");
  });

  it("النص من الإعداد وحده: كل سطر فقرة وبلا HTML", () => {
    const setting = {
      ...{ published: true, reviewed: true, updatedOn: "2026-12-26" },
      intro: { ar: "", en: "" },
      sections: [
        { heading: { ar: "عنوان", en: "" }, body: { ar: "سطر أول\n<b>سطر</b> ثانٍ", en: "" } },
      ],
    };
    const html = renderToStaticMarkup(h(LegalDocument, { page: "terms", setting }));
    expect(html).toContain("<p>سطر أول</p><p>&lt;b&gt;سطر&lt;/b&gt; ثانٍ</p>");
    expect(html).toContain("26 ديسمبر 2026");
  });
});
