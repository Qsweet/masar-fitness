// @vitest-environment jsdom
import { createElement, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertText, button, cleanUp, deferred, press, show, uncaught } from "@/test/dom-kit";

/** EA-064: لا جولة تختفي بصمت، ولا تظهر محفوظة وهي لم تُحفظ. */
const save = vi.fn();
const rest = vi.fn();
vi.mock("@/server/online/twin-actions", () => ({ logWorkoutSetInstantAction: save }));
const { SetLogger } = await import("./workout-tools");

const OK = { ok: true, set: null };
const REFUSED = { ok: false, set: null };
const RETRY = "أعد المحاولة";
const UNSAVED = "لم تُحفظ";
const FAILURES: Readonly<Record<string, () => void>> = {
  "رفض الخادم": () => save.mockResolvedValueOnce(REFUSED),
  "انقطاع الشبكة": () => save.mockRejectedValueOnce(new TypeError("Failed to fetch")),
};

function open(props: Partial<ComponentProps<typeof SetLogger>> = {}) {
  return show(
    createElement(SetLogger, { activityKey: "day-1", loggedSets: [], onSetSaved: rest, ...props }),
  );
}
const row = (box: HTMLElement, set: number) =>
  [...box.querySelectorAll("li")].find((item) =>
    item.textContent.startsWith(`جولة ${String(set)}`),
  );

beforeEach(() => save.mockReset());
afterEach(cleanUp);

describe.each(Object.entries(FAILURES))("إخفاق الحفظ: %s", (_, fail) => {
  it("الجولة باقية بعلامة «لم تُحفظ» مع تنبيه وإعادة، ولا يبدأ مؤقّت الراحة", async () => {
    fail();
    const box = await open();
    await press(button(box, "حفظ الجولة 1"));
    expect(row(box, 1)?.textContent).toContain("12 reps");
    expect(row(box, 1)?.textContent).toContain(UNSAVED);
    expect(alertText(box)).toContain("تعذّر");
    expect(button(box, RETRY)).toBeDefined();
    expect(rest).not.toHaveBeenCalled();
    expect(uncaught).toEqual([]);
  });

  it("الإعادة ترسل الجولة نفسها مرة واحدة، وتزيل العلامة وتعيد التركيز وتبدأ الراحة", async () => {
    fail();
    const box = await open();
    await press(button(box, "حفظ الجولة 1"));
    const reply = deferred<typeof OK>();
    save.mockReturnValueOnce(reply.promise);
    const retry = button(box, RETRY);
    await press(retry);
    await press(retry);
    expect(document.activeElement).toBe(retry);
    expect(alertText(box)).toBeNull();
    await reply.resolve(OK);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
    expect(row(box, 1)?.textContent).not.toContain(UNSAVED);
    expect(box.querySelectorAll("li")).toHaveLength(1);
    expect(alertText(box)).toBeNull();
    expect(rest).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button(box, "حفظ الجولة 2"));
  });

  it("إعادة أخفقت: التنبيه يظهر من جديد والجولة باقية", async () => {
    fail();
    const box = await open();
    await press(button(box, "حفظ الجولة 1"));
    const first = box.querySelector('[role="alert"]');
    fail();
    await press(button(box, RETRY));
    expect(row(box, 1)?.textContent).toContain(UNSAVED);
    expect(box.querySelector('[role="alert"]')).not.toBeNull();
    expect(box.querySelector('[role="alert"]')).not.toBe(first);
    expect(uncaught).toEqual([]);
  });
});

it("أثناء الحفظ: الجولة «جارٍ الحفظ» لا محفوظة، والمؤقّت ينتظر التأكيد", async () => {
  const reply = deferred<typeof OK>();
  save.mockReturnValueOnce(reply.promise);
  const box = await open();
  await press(button(box, "حفظ الجولة 1"));
  expect(row(box, 1)?.textContent).toContain("جارٍ الحفظ");
  expect(rest).not.toHaveBeenCalled();
  await reply.resolve(OK);
  expect(row(box, 1)?.textContent).not.toContain("جارٍ الحفظ");
  expect(rest).toHaveBeenCalledTimes(1);
});

it("إعادة جولة قديمة بعد حفظ التالية لا تعيد بدء مؤقّت الراحة", async () => {
  save.mockResolvedValueOnce(REFUSED).mockResolvedValue(OK);
  const box = await open();
  await press(button(box, "حفظ الجولة 1"));
  await press(button(box, "حفظ الجولة 2"));
  expect(rest).toHaveBeenCalledTimes(1);
  expect(row(box, 1)?.textContent).toContain(UNSAVED);
  await press(button(box, RETRY));
  expect(row(box, 1)?.textContent).not.toContain(UNSAVED);
  expect(rest).toHaveBeenCalledTimes(1);
});

it("فجوة في الجولات المحفوظة لا تُكتب فوقها جولة محفوظة", async () => {
  save.mockResolvedValue(OK);
  const saved = { blockIndex: 0, setNumber: 2, reps: 8, weightTenths: 400, rpe: 8 };
  const box = await open({ loggedSets: [saved] });
  await press(button(box, "حفظ الجولة 3"));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ setNumber: 3, weightKg: 40 }));
});

it("تنبيه قبل مغادرة الصفحة ما دامت جولة لم تُحفظ، ويزول بعد حفظها", async () => {
  const leaving = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  save.mockResolvedValueOnce(REFUSED).mockResolvedValue(OK);
  const box = await open();
  expect(leaving()).toBe(false);
  await press(button(box, "حفظ الجولة 1"));
  expect(leaving()).toBe(true);
  await press(button(box, RETRY));
  expect(leaving()).toBe(false);
});
