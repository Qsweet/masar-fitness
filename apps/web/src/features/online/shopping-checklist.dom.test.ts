// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alertText, button, cleanUp, deferred, press, show, uncaught } from "@/test/dom-kit";

const sync = vi.fn();
vi.mock("@/server/online/after-sales-actions", () => ({ syncShoppingCheckedAction: sync }));
vi.mock("@/server/online/engagement-actions", () => ({ submitCoachQuestionAction: vi.fn() }));
const { ShoppingAndCoachPanel } = await import("./shopping-and-coach");

const items = [
  { item: "شوفان", count: 1 },
  { item: "رز", count: 2 },
];
const concierge = { trainingCleared: true, foodCleared: true } as never;
const open = (initialChecked: readonly string[] = []) =>
  show(
    createElement(ShoppingAndCoachPanel, {
      shoppingItems: items,
      cases: [],
      initialChecked,
      concierge,
      withheldText: {} as never,
      showShopping: true,
    }),
  );
const pressed = (box: HTMLElement, item: string) =>
  button(box, item).getAttribute("aria-pressed") === "true";

beforeEach(() => {
  sync.mockReset();
});
afterEach(cleanUp);

it.each([
  ["رفض", () => sync.mockResolvedValueOnce({ saved: false })],
  ["انقطاع", () => sync.mockRejectedValueOnce(new TypeError("Failed to fetch"))],
])("%s مزامنة القائمة: تنبيه، والإعادة ترسل القائمة نفسها", async (_, fail) => {
  fail();
  const box = await open();
  await press(button(box, "شوفان"));
  expect(pressed(box, "شوفان")).toBe(true);
  expect(alertText(box)).toContain("لم تُحفظ قائمة التسوق");
  sync.mockResolvedValueOnce({ saved: true });
  await press(button(box, "أعد المحاولة"));
  expect(sync).toHaveBeenCalledTimes(2);
  expect(sync.mock.calls[1]).toEqual([["شوفان"]]);
  expect(alertText(box)).toBeNull();
  expect(uncaught).toEqual([]);
});

it("إخفاق طلب أقدم لا ينبه بعد نجاح الأحدث", async () => {
  const slow = deferred<{ saved: boolean }>();
  sync.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ saved: true });
  const box = await open();
  await press(button(box, "شوفان"));
  await press(button(box, "رز"));
  await slow.resolve({ saved: false });
  expect(alertText(box)).toBeNull();
});

it("«مسح المحدد» يمسح المحفوظ في الحساب أيضًا ولا يعود", async () => {
  sync.mockResolvedValue({ saved: true });
  const box = await open(["رز"]);
  expect(pressed(box, "رز")).toBe(true);
  await press(button(box, "مسح المحدد"));
  expect(pressed(box, "رز")).toBe(false);
  expect(sync).toHaveBeenCalledWith([]);
});
