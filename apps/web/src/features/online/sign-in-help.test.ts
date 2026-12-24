import { createElement } from "react";
import { prerender } from "react-dom/static";
import { afterEach, expect, it, vi } from "vitest";
import { online as t } from "@/i18n/dictionaries/online-ar";

/** من سجّل بريدًا خاطئًا عند الشراء لا يصله رابط الدخول: شاشة الدخول تدله على الدعم (ENG-068). */
vi.mock("@/server/online/auth-actions", () => ({ sendSignIn: "/send" }));
vi.mock("@/server/online/cms", () => ({ readYallaCms: vi.fn() }));
vi.mock("@/server/online/config", () => ({ onlineSalesOpen: () => true }));
vi.mock("@/server/online/offers", () => ({ onlineOffer: vi.fn(), onlineOffers: vi.fn() }));
vi.mock("@/server/online/gender", () => ({
  resolveCheckoutPreset: vi.fn(),
  resolveVisitorGender: vi.fn(),
}));
vi.mock("./store-payment", () => ({ Payment: () => null }));
vi.mock("./store-checkout", () => ({ OfferCheckoutForm: () => null, PresetRecap: () => null }));
vi.mock("./landing", () => ({ ProgramLanding: () => null }));

const { SignIn } = await import("./store");

afterEach(() => {
  vi.unstubAllEnvs();
});

it("شاشة الدخول فيها رابط الدعم", async () => {
  vi.stubEnv("ONLINE_SUPPORT_EMAIL", "help@example.test");
  const { prelude } = await prerender(createElement(SignIn, { preview: false }));
  const html = await new Response(prelude).text();
  expect(html).toContain('href="mailto:help@example.test"');
  expect(html).toContain(t.help);
});
