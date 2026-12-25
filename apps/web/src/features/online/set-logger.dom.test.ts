// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertText, button, cleanUp, deferred, press, show, uncaught } from "@/test/dom-kit";

/** EA-064: لا جولة تختفي بصمت، ولا تظهر محفوظة وهي لم تُحفظ. */
const save = vi.fn();
const rest = vi.fn();
vi.mock("@/server/online/twin-actions", () => ({ logWorkoutSetInstantAction: save }));
const { SetLogger } = await import("./workout-tools");
const { FinishWorkoutForm, UnsavedSetsProvider } = await import("./unsaved-sets");
const { MAX_SETS } = await import("./workout-limits");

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
    createElement(SetLogger, { activityKey: "day-1", loggedSets: [], onSetLogged: rest, ...props }),
  );
}
const row = (box: HTMLElement, set: number) =>
  [...box.querySelectorAll("li")].find((item) =>
    item.textContent.startsWith(`جولة ${String(set)}`),
  );

beforeEach(() => {
  save.mockReset();
});
afterEach(cleanUp);

describe.each(Object.entries(FAILURES))("إخفاق الحفظ: %s", (_, fail) => {
  it("الجولة باقية بعلامة «لم تُحفظ» مع تنبيه وإعادة، والراحة بدأت مع الضغط", async () => {
    fail();
    const box = await open();
    await press(button(box, "حفظ الجولة 1"));
    expect(row(box, 1)?.textContent).toContain("12 reps");
    expect(row(box, 1)?.textContent).toContain(UNSAVED);
    expect(alertText(box)).toContain("تعذّر");
    expect(button(box, RETRY)).toBeDefined();
    expect(rest).toHaveBeenCalledTimes(1);
    expect(uncaught).toEqual([]);
  });

  it("الإعادة ترسل الجولة نفسها مرة واحدة، وتزيل العلامة وتعيد التركيز ولا تقطع الراحة", async () => {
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

it("الراحة تبدأ لحظة الضغط، والجولة «جارٍ الحفظ» لا محفوظة حتى يؤكدها الخادم", async () => {
  const reply = deferred<typeof OK>();
  save.mockReturnValueOnce(reply.promise);
  const box = await open();
  await press(button(box, "حفظ الجولة 1"));
  expect(rest).toHaveBeenCalledTimes(1);
  expect(row(box, 1)?.textContent).toContain("جارٍ الحفظ");
  await press(button(box, "جارٍ الحفظ"));
  expect(rest).toHaveBeenCalledTimes(1);
  await reply.resolve(OK);
  expect(row(box, 1)?.textContent).not.toContain("جارٍ الحفظ");
  expect(save).toHaveBeenCalledTimes(1);
});

it("فجوة في الجولات المحفوظة لا تُكتب فوقها جولة محفوظة", async () => {
  save.mockResolvedValue(OK);
  const saved = { blockIndex: 0, setNumber: 2, reps: 8, weightTenths: 400, rpe: 8 };
  const box = await open({ loggedSets: [saved] });
  await press(button(box, "حفظ الجولة 3"));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ setNumber: 3, weightKg: 40 }));
});

function warnsOnLeave(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

it("تنبيه قبل مغادرة الصفحة أثناء الحفظ وبعد إخفاقه، ويزول بعد نجاحه", async () => {
  const reply = deferred<typeof REFUSED>();
  save.mockReturnValueOnce(reply.promise).mockResolvedValue(OK);
  const box = await open();
  expect(warnsOnLeave()).toBe(false);
  await press(button(box, "حفظ الجولة 1"));
  expect(warnsOnLeave()).toBe(true);
  await reply.resolve(REFUSED);
  expect(warnsOnLeave()).toBe(true);
  await press(button(box, RETRY));
  expect(warnsOnLeave()).toBe(false);
});

describe("طلب معلّق بلا رد", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("بعد 15 ثانية: تنبيه وزر الحفظ يعود، والتالية «لم تُحفظ» فورًا، والكل يُحفظ متى أُفرج عنه", async () => {
    const reply = deferred<typeof OK>();
    save.mockReturnValueOnce(reply.promise).mockReturnValueOnce(reply.promise);
    const box = await open();
    await press(button(box, "حفظ الجولة 1"));
    await wait(14_900);
    expect(alertText(box)).toBeNull();
    await wait(200);
    expect(row(box, 1)?.textContent).toContain(UNSAVED);
    expect(alertText(box)).toContain("الجولة 1");
    await press(button(box, "حفظ الجولة 2"));
    expect(row(box, 2)?.textContent).toContain(UNSAVED);
    expect(alertText(box)).toContain("الجولة 2");
    expect(rest).toHaveBeenCalledTimes(2);
    expect(button(box, "حفظ الجولة 3").getAttribute("aria-disabled")).toBe("false");
    await reply.resolve(OK);
    expect(box.textContent).not.toContain(UNSAVED);
    expect(alertText(box)).toBeNull();
  });

  it("الإعادة والطلب الأول ما زال معلّقًا: لا يُرسل ثانية، وتنتهي بالمهلة لا بعدها", async () => {
    save.mockReturnValue(new Promise(() => undefined));
    const box = await open();
    await press(button(box, "حفظ الجولة 1"));
    await wait(15_100);
    await press(button(box, RETRY));
    expect(row(box, 1)?.textContent).toContain("جارٍ الحفظ");
    await wait(15_100);
    expect(row(box, 1)?.textContent).toContain(UNSAVED);
    expect(alertText(box)).toContain("تعذّر");
    expect(save).toHaveBeenCalledTimes(1);
  });
});

const savedSet = (setNumber: number) => ({
  blockIndex: 0,
  setNumber,
  reps: 8,
  weightTenths: 400,
  rpe: 8,
});

it("بعد آخر جولة يقبلها الخادم: لا حفظ ولا راحة، ومعه سبب", async () => {
  const box = await open({ loggedSets: [savedSet(MAX_SETS)] });
  const button20 = button(box, `حفظ الجولة ${String(MAX_SETS)}`);
  expect(button20.getAttribute("aria-disabled")).toBe("true");
  expect(box.textContent).toContain("وصلت الحد الأعلى لهذا التمرين: 20 جولة.");
  expect(box.textContent).not.toContain("21");
  await press(button20);
  expect(save).not.toHaveBeenCalled();
  expect(rest).not.toHaveBeenCalled();
});

it("جولة لن تُقبل أبدًا تُحذف: يزول سطرها وتنبيهها ويعود التركيز", async () => {
  save.mockResolvedValue(REFUSED);
  const box = await open({ loggedSets: [savedSet(1)] });
  await press(button(box, "حفظ الجولة 2"));
  expect([...box.querySelectorAll("li button")]).toHaveLength(1);
  await press(button(box, "أزلها من هنا"));
  expect(row(box, 2)).toBeUndefined();
  expect(row(box, 1)).toBeDefined();
  expect(alertText(box)).toBeNull();
  expect(document.activeElement).toBe(button(box, "حفظ الجولة 2"));
  expect(warnsOnLeave()).toBe(false);
});

it("بعد الانتقال إلى تمرين آخر يسمّي التنبيه التمرين الذي فيه الجولة", async () => {
  save.mockResolvedValue(REFUSED);
  const box = await open({ blockTitles: ["التهيئة", "الأساسي"] });
  await press(button(box, "حفظ الجولة 1"));
  await press(button(box, "2. الأساسي"));
  expect(row(box, 1)).toBeUndefined();
  expect(alertText(box)).toContain("الجولة 1 من «التهيئة»");
});

describe("إنهاء التمرين وفيه جولة لم تُحفظ", () => {
  const finish = vi.fn(() => Promise.resolve());
  const FINISH = "أنهيت التمرين";
  beforeEach(() => {
    finish.mockClear();
  });

  function openWithFinish() {
    const children = [
      createElement(SetLogger, { key: "log", activityKey: "day-1", loggedSets: [] }),
      createElement(FinishWorkoutForm, {
        key: "finish",
        action: finish,
        activityKey: "day-1",
        label: FINISH,
      }),
    ];
    return show(createElement(UnsavedSetsProvider, { children }));
  }

  it("بلا جولات معلّقة: ينتهي من أول ضغطة", async () => {
    await press(button(await openWithFinish(), FINISH));
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it("لم تُحفظ: يتوقف ويقول السبب، وبعد حفظها ينتهي", async () => {
    save.mockResolvedValueOnce(REFUSED).mockResolvedValue(OK);
    const box = await openWithFinish();
    await press(button(box, "حفظ الجولة 1"));
    await press(button(box, FINISH));
    expect(finish).not.toHaveBeenCalled();
    expect(box.textContent).toContain("جولات لم يكتمل حفظها");
    await press(button(box, RETRY));
    expect(box.textContent).not.toContain("جولات لم يكتمل حفظها");
    await press(button(box, FINISH));
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it("الحفظ جارٍ: يتوقف أيضًا، والإنهاء بدونها باختيار صريح", async () => {
    save.mockReturnValue(new Promise(() => undefined));
    const box = await openWithFinish();
    await press(button(box, "حفظ الجولة 1"));
    await press(button(box, FINISH));
    expect(finish).not.toHaveBeenCalled();
    await press(button(box, "أنهِ التمرين بدونها"));
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it("رد الإنهاء تأخر: يُقال إنه لم يكتمل، وتُقبل إعادة الإرسال", async () => {
    vi.useFakeTimers();
    finish.mockReturnValueOnce(new Promise(() => undefined));
    const box = await openWithFinish();
    await press(button(box, FINISH));
    expect(box.querySelector('[role="status"]')?.textContent).toContain("جارٍ الحفظ");
    await press(button(box, FINISH));
    expect(finish).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(15_100));
    expect(alertText(box)).toContain("تعذّر إكمال الخطوة");
    await press(button(box, FINISH));
    expect(finish).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
