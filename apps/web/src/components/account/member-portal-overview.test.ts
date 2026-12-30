import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import type { MemberSnapshot } from "@/server/account/lookup";
import { OverviewPanel } from "./member-portal-overview";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

/** `ends_on` حدّ غير مشمول (القرار 36): المعروض للعميل آخر يوم يدخل فيه، في السطر وفي بطاقة QR. */
const membership = {
  planName: "السنوية",
  status: "active",
  startsOn: "2026-06-16",
  lastDay: "2026-10-15",
  daysRemaining: 3,
  hasPending: false,
};
const wallet = {
  balanceMinor: 0,
  bonusBalanceMinor: 0,
  totalFormatted: "",
  bonusFormatted: "",
  topupOpen: false,
  entries: [],
};

function render(locale: "ar" | "en", hasPending = false): string {
  const member: MemberSnapshot = {
    customerName: "محمد",
    maskedPhone: "",
    membership: { ...membership, hasPending },
    club: null,
    orders: [],
    wallet,
  };
  const copy = defaultDictionary(locale).memberPortal;
  const props = { copy, member, featuredPlanName: "", onSelectTab: () => undefined };
  return renderToStaticMarkup(createElement(OverviewPanel, props));
}

describe("OverviewPanel: تواريخ الاشتراك", () => {
  it.each([
    ["ar", "آخر يوم: "],
    ["en", "Last day: "],
  ] as const)("%s: «آخر يوم» في سطر التواريخ وفي بطاقة QR", (locale, label) => {
    expect(render(locale).split(`${label}\u20662026-10-15\u2069`)).toHaveLength(3);
  });

  it.each(["ar", "en"] as const)("%s: سطر الاشتراك الذي لم يبدأ لصاحبه وحده", (locale) => {
    const text = defaultDictionary(locale).memberPortal.pendingMembership;
    expect(render(locale, true)).toContain(text);
    expect(render(locale)).not.toContain(text);
  });
});
