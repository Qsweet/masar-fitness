import { describe, expect, it } from "vitest";
import { createIndexNowQueue } from "./queue";

function harness() {
  const timers: (() => void)[] = [];
  const flushed: string[][] = [];
  const queue = createIndexNowQueue({
    windowMs: 10_000,
    schedule: (run) => {
      timers.push(run);
    },
    flush: (urls) => {
      flushed.push([...urls]);
    },
  });
  return { queue, timers, flushed, fire: () => timers.shift()?.() };
}

describe("createIndexNowQueue", () => {
  it("إضافات متتابعة داخل النافذة ⇒ مؤقت واحد وطلب واحد بلا تكرار", () => {
    const { queue, timers, flushed, fire } = harness();
    queue.add(["https://example.com/", "https://example.com/memberships"]);
    queue.add(["https://example.com/memberships", "https://example.com/memberships/a"]);
    expect(timers).toHaveLength(1);
    expect(flushed).toEqual([]);
    fire();
    expect(flushed).toEqual([
      [
        "https://example.com/",
        "https://example.com/memberships",
        "https://example.com/memberships/a",
      ],
    ]);
  });

  it("بعد الإرسال تبدأ نافذة جديدة، وإضافة فارغة لا تجدول شيئًا", () => {
    const { queue, timers, flushed, fire } = harness();
    queue.add([]);
    expect(timers).toHaveLength(0);
    queue.add(["https://example.com/a"]);
    fire();
    queue.add(["https://example.com/b"]);
    expect(timers).toHaveLength(1);
    fire();
    expect(flushed).toEqual([["https://example.com/a"], ["https://example.com/b"]]);
  });
});
