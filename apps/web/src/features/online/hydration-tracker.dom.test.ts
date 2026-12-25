// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alertText, button, cleanUp, deferred, press, show, uncaught } from "@/test/dom-kit";

/** EA-064: العدّاد لا يعرض تحت «حفظ تلقائي» رقمًا لم يُحفظ. */
const adjust = vi.fn();
vi.mock("@/server/online/engagement-actions", () => ({ adjustHydrationAction: adjust }));
const { HydrationTracker } = await import("./hydration-tracker");

const goals = { waterGoal: 8, proteinGoal: 100 };
const open = () =>
  show(createElement(HydrationTracker, { initialWater: 2, initialProtein: 50, ...goals }));
const ADD = "+1 كوب ماء";

beforeEach(() => {
  adjust.mockReset();
});
afterEach(cleanUp);

it.each([
  ["رفض", () => adjust.mockResolvedValueOnce({ ok: false, waterCups: 0, proteinGrams: 0 })],
  ["انقطاع", () => adjust.mockRejectedValueOnce(new TypeError("Failed to fetch"))],
])("%s: يرجع إلى آخر رقم محفوظ مع تنبيه، ثم تنجح المحاولة التالية", async (_, fail) => {
  fail();
  const box = await open();
  await press(button(box, ADD));
  expect(box.textContent).toContain("2 / 8");
  expect(alertText(box)).toContain("تعذّر حفظ آخر تعديل");
  expect(uncaught).toEqual([]);
  adjust.mockResolvedValueOnce({ ok: true, waterCups: 3, proteinGrams: 50 });
  await press(button(box, ADD));
  expect(box.textContent).toContain("3 / 8");
  expect(alertText(box)).toBeNull();
});

it("يعرض التعديل فورًا، ثم رقم الخادم", async () => {
  const reply = deferred<{ ok: boolean; waterCups: number; proteinGrams: number }>();
  adjust.mockReturnValueOnce(reply.promise);
  const box = await open();
  await press(button(box, ADD));
  expect(box.textContent).toContain("3 / 8");
  expect(box.textContent).toContain("جارٍ الحفظ");
  await reply.resolve({ ok: true, waterCups: 5, proteinGrams: 75 });
  expect(box.textContent).toContain("5 / 8");
  expect(box.textContent).toContain("75 / 100");
});
