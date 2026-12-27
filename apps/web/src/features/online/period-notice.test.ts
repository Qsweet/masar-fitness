import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { OrderPeriodNotice, PeriodNotice } from "./period-notice";

vi.mock("server-only", () => ({}));

const endsAt = new Date("2027-03-01T09:00:00Z");

it("المدة مع كلمتها قبل الطلب وبعده: لا رقم وحده", () => {
  const order = (accessDays: number) =>
    renderToStaticMarkup(createElement(OrderPeriodNotice, { accessDays, endsAt }));
  expect(order(30)).toContain("تُضاف 30 يومًا إلى اشتراكك");
  expect(order(7)).toContain("تُضاف 7 أيام إلى اشتراكك");
  const pending = createElement(OrderPeriodNotice, { accessDays: 7, endsAt: null });
  expect(renderToStaticMarkup(pending)).toContain("مدة اشتراكك 7 أيام،");
  const renewal = { kind: "renews", email: "a@example.test", endsAt } as const;
  const offer = createElement(PeriodNotice, { accessDays: 365, renewal });
  expect(renderToStaticMarkup(offer)).toContain("تُضاف 365 يومًا إلى اشتراكك");
});
