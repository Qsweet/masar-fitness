import { describe, expect, it, vi } from "vitest";
import { createCountdownClock } from "./countdown-clock";

function harness(clientNow = 1_000_000) {
  let now = clientNow;
  let hidden = false;
  const ticks = new Map<number, () => void>();
  let nextId = 1;
  const handlers = new Set<() => void>();
  const deps = {
    now: () => now,
    setInterval: vi.fn((tick: () => void) => {
      const id = nextId++;
      ticks.set(id, tick);
      return id;
    }),
    clearInterval: vi.fn((id: number) => {
      ticks.delete(id);
    }),
    document: {
      get hidden() {
        return hidden;
      },
      addEventListener: (_type: string, handler: () => void) => {
        handlers.add(handler);
      },
      removeEventListener: (_type: string, handler: () => void) => {
        handlers.delete(handler);
      },
    } as unknown as Pick<Document, "hidden" | "addEventListener" | "removeEventListener">,
  };
  return {
    clock: createCountdownClock(deps),
    deps,
    advance(ms: number) {
      now += ms;
      ticks.forEach((tick) => {
        tick();
      });
    },
    setHidden(value: boolean) {
      hidden = value;
      handlers.forEach((handler) => {
        handler();
      });
    },
    running: () => ticks.size,
  };
}

describe("مؤقت العدّادات الواحد", () => {
  it("مؤقت واحد لكل العدّادات، وكلها تقرأ اللحظة نفسها", () => {
    const h = harness();
    const a = vi.fn();
    const b = vi.fn();
    h.clock.subscribe(a, 1_000_000);
    h.clock.subscribe(b, 1_000_000);
    expect(h.deps.setInterval).toHaveBeenCalledTimes(1);
    h.advance(1_000);
    expect(a).toHaveBeenLastCalledWith(1_001_000);
    expect(b).toHaveBeenLastCalledWith(1_001_000);
  });

  it("يتوقف والتبويب مخفي، ويعود بقراءة فورية عند الرجوع", () => {
    const h = harness();
    const listener = vi.fn();
    h.clock.subscribe(listener, 1_000_000);
    h.setHidden(true);
    expect(h.running()).toBe(0);
    listener.mockClear();
    h.setHidden(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(h.running()).toBe(1);
  });

  it("ساعة المتصفح المتأخرة كثيرًا تُقدَّم بلحظة الخادم", () => {
    const h = harness(1_000_000);
    const listener = vi.fn();
    h.clock.subscribe(listener, 1_000_000 + 7_200_000);
    expect(listener).toHaveBeenLastCalledWith(8_200_000);
  });

  it("لحظة خادم قديمة (الرجوع أو حمولة مخزَّنة): «الآن» ساعة المتصفح، لا يعود العدّاد إلى الوراء", () => {
    const h = harness(10_000_000);
    const listener = vi.fn();
    h.clock.subscribe(listener, 10_000_000 - 7_200_000);
    expect(listener).toHaveBeenLastCalledWith(10_000_000);
    h.advance(1_000);
    expect(listener).toHaveBeenLastCalledWith(10_001_000);
  });

  it("آخر إلغاء يوقف المؤقت", () => {
    const h = harness();
    const stop = h.clock.subscribe(vi.fn(), 1_000_000);
    stop();
    expect(h.running()).toBe(0);
  });
});
